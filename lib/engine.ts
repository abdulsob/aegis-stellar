// Aegis deterministic engine (TypeScript port of src/sim.mjs, methodology v1).
// Server-side only. PASS = implemented tests under stated assumptions, never "safe".
export const METHOD_VERSION = 1;
export interface Bid { price: number; amount: number }
export interface Market { oraclePrice: number; referencePrice?: number|null; bids: Bid[]; asks?: Bid[]; windowVolume: number; windowTrades?: number; poolBorrowableUsd?: number }
export interface Config { cap: number; cFactor: number; lFactor: number; oracleType: 'dex-vwap'|'multi-source'; guardType: 'previous-window'|'reference'|'none' }
export const blendFactor = (raw: number|string) => Number(raw) / 1e7;
export const borrowCapacity = (cap:number, price:number, c:number, l:number) => cap * price * c * l;
export function vwapCapture(windowVolume:number, price:number, targetMultiple:number, tradeMultiple=targetMultiple*2, costRate=0.005){
  if (tradeMultiple<=targetMultiple) throw new Error('tradeMultiple must exceed targetMultiple');
  const a = Math.max(0.05,windowVolume*(targetMultiple-1)/(tradeMultiple-targetMultiple)); // 0.05-unit floor print (YieldBlox trade size) so empty window cost is not $0
  const notional=a*tradeMultiple*price;
  return {attackerVolume:a, tradePrice:tradeMultiple*price, capitalCycled:notional, estCost:notional*costRate, costRate};
}
export function guardAnalysis(targetMultiple:number, guard=0.10, windowSeconds=300){
  const windows=Math.ceil(Math.log(targetMultiple)/Math.log(1+guard));
  return {guard,windowSeconds,windowsToTarget:windows,secondsToTarget:windows*windowSeconds,referenceGuardBlocks:targetMultiple>1+guard};
}
export function executableSell(bids:Bid[], amount:number){
  let rem=amount, proceeds=0;
  for(const b of bids){ if(rem<=0)break; const take=Math.min(rem,b.amount); proceeds+=take*b.price; rem-=take; }
  const filled=amount-rem; return {amount,filled,unfilled:rem,proceeds,avgPrice:filled>0?proceeds/filled:null};
}
export function depthStats(bids:Bid[], oraclePrice:number){
  const totalUsd=bids.reduce((s,b)=>s+b.price*b.amount,0);
  const within=(pct:number)=>bids.filter(b=>b.price>=oraclePrice*(1-pct)).reduce((s,b)=>s+b.price*b.amount,0);
  const top3=[...bids].sort((x,y)=>y.price*y.amount-x.price*x.amount).slice(0,3).reduce((s,b)=>s+b.price*b.amount,0);
  return {totalUsd,within5pctUsd:within(0.05),within20pctUsd:within(0.20),top3Share:totalUsd>0?top3/totalUsd:null,levels:bids.length};
}
export function assess(market:Market, config:Config, scenario:{targetMultiple?:number;costRate?:number}={}){
  const T=scenario.targetMultiple??10, costRate=scenario.costRate??0.005, P=market.oraclePrice;
  const depth=depthStats(market.bids,P);
  const honestBorrow=borrowCapacity(config.cap,P,config.cFactor,config.lFactor);
  const guard=guardAnalysis(T);
  const effectiveMultiple=config.guardType==='reference'?Math.min(T,1+guard.guard):T;
  const effectiveBorrow=Math.min(market.poolBorrowableUsd??Infinity,borrowCapacity(config.cap,P*effectiveMultiple,config.cFactor,config.lFactor));
  const capture=config.oracleType==='dex-vwap'?vwapCapture(market.windowVolume,P,T,undefined,costRate):null;
  const manipulationCost=capture?capture.estCost:null;
  // Sustaining a manipulated VWAP through a previous-window guard requires
  // repeating the capture each window until target is reached.
  const sustainingCost=manipulationCost===null?null:manipulationCost*(config.guardType==='previous-window'?guard.windowsToTarget:1);
  // Rational attacker supplies only the collateral needed for the extraction,
  // then defaults: net = borrowed - market value of collateral surrendered.
  const collateralUnitsNeeded=effectiveMultiple>0?Math.min(config.cap,effectiveBorrow/(P*effectiveMultiple*config.cFactor*config.lFactor)):config.cap;
  const collateralMarketValueUsd=collateralUnitsNeeded*P;
  const netExtractionUsd=effectiveBorrow-collateralMarketValueUsd;
  const attackerProfit=netExtractionUsd-(sustainingCost??0);
  // Printing a trade above the ask book requires clearing every cheaper ask
  // first (Stellar DEX matching); a self-trade cannot skip the book.
  const asksBelowTarget=(market.asks??[]).filter(a=>a.price<P*T);
  const askClearing={levels:asksBelowTarget.length,units:asksBelowTarget.reduce((x,a)=>x+a.amount,0),
    costUsd:asksBelowTarget.reduce((x,a)=>x+a.price*a.amount,0),
    highestAskBelowTarget:asksBelowTarget.length?Math.max(...asksBelowTarget.map(a=>a.price)):null};
  const liquidation=executableSell(market.bids,config.cap);
  const liquidationShortfall=Math.max(0,honestBorrow-liquidation.proceeds);
  const coverage=honestBorrow>0?depth.within20pctUsd/honestBorrow:Infinity;
  const divergence=market.referencePrice?Math.abs(P/market.referencePrice-1):null;
  const findings:{id:string;severity:string;text:string}[]=[];
  if(config.oracleType==='dex-vwap'&&market.windowVolume*P<1000)findings.push({id:'thin-vwap-window',severity:'critical',text:`DEX VWAP window volume is $${(market.windowVolume*P).toFixed(2)}; a negligible self-trade can set the oracle price.`});
  if(attackerProfit>0&&config.oracleType==='dex-vwap')findings.push({id:'profitable-manipulation',severity:'critical',text:`Inflating the oracle ${T}x extracts $${Math.round(effectiveBorrow).toLocaleString()} vs honest $${Math.round(honestBorrow).toLocaleString()}; estimated sustaining cost $${(sustainingCost??0).toFixed(4)}; potential net extraction after surrendered collateral, before unverified exit costs, $${Math.round(netExtractionUsd).toLocaleString()}.`});
  if(config.guardType==='previous-window')findings.push({id:'guard-bypassable',severity:'high',text:`Previous-window 10% guard only delays a ${T}x move by ~${guard.windowsToTarget} windows (${Math.round(guard.secondsToTarget/60)} min); a reference-anchored guard blocks it.`});
  if(coverage<1)findings.push({id:'liquidation-shortfall',severity:'critical',text:`Bid depth within 20% of oracle covers ${(coverage*100).toFixed(0)}% of honest borrow capacity; liquidation shortfall $${Math.round(liquidationShortfall).toLocaleString()}.`});
  else if(coverage<2)findings.push({id:'thin-coverage',severity:'medium',text:`Liquidity coverage ${coverage.toFixed(2)}x is below the 2x preventive threshold.`});
  if((depth.top3Share??0)>0.8)findings.push({id:'depth-concentration',severity:'medium',text:`Top 3 bids are ${((depth.top3Share??0)*100).toFixed(2)}% of depth; withdrawal of a few makers removes the exit.`});
  if(divergence!==null&&divergence>0.05)findings.push({id:'oracle-divergence',severity:'high',text:`Oracle diverges ${(divergence*100).toFixed(1)}% from independent reference.`});
  const verdict=findings.some(f=>f.severity==='critical')?'FAIL':findings.length?'WARN':'PASS';
  const policyVerdict=verdict==='FAIL'?'Do not accept this configuration as proposed. Apply the safeguards and reverify before it is safe enough to proceed.'
    :verdict==='WARN'?'Accept only with safeguards. What needs to change is listed; reverify after applying them.'
    :'No exposure found under the implemented tests and stated assumptions. This is not a claim of universal safety.';
  const confidence={level:market.windowTrades!==undefined?'Defined simulation on observed market data':'Defined simulation on supplied market data',
    assumptions:['Oracle mechanism modelled as stated (DEX VWAP capture or multi-source not-cheap).',
      'Sustaining cost repeats capture each 300s window under a previous-window guard.',
      'Extractable value capped by available borrowing liquidity (cash and max-utilisation) where supplied, supply cap, collateral and liquidation factors; borrowed asset may itself be illiquid, so gross extraction is not cash realised.',
      'Attacker is rational: supplies only collateral needed, defaults, surrenders it at market value. Capital to acquire collateral and to clear the ask book is required and partly recoverable; fees are immaterial at Stellar base fee but execution/market impact are not modelled beyond the cost rate.',
      'Printing the target price requires clearing cheaper asks first, or those asks being withdrawn (the YieldBlox condition); ask-clearing cost is reported separately from sustaining cost.',
      'Liquidation execution walks observed bids only; AMM depth excluded, bids can be withdrawn.',
      `Manipulation cost rate ${costRate*100}% of cycled notional is a labelled assumption.`]};
  return {methodVersion:METHOD_VERSION,verdict,policyVerdict,confidence,config,scenario:{targetMultiple:T,costRate},
    metrics:{oraclePrice:P,honestBorrow,effectiveBorrow,extractableUsd:effectiveBorrow,effectiveMultiple,capture,manipulationCost,sustainingCost,poolBorrowableUsd:market.poolBorrowableUsd??null,collateralUnitsNeeded,collateralMarketValueUsd,netExtractionUsd,askClearing,attackerProfit,liquidation,liquidationShortfall,coverage,depth,divergence,guard},
    findings,verdictMeaning:'PASS/WARN/FAIL describe only the implemented tests under the stated assumptions; PASS does not mean universally safe.'};
}
export function recommend(market:Market, config:Config, result:ReturnType<typeof assess>){
  const depth20=result.metrics.depth.within20pctUsd;
  const safeCap=Math.floor((depth20/2)/(market.oraclePrice*config.cFactor*config.lFactor));
  const revised:Config={...config,cap:Math.min(config.cap,Math.max(safeCap,0)),oracleType:'multi-source',guardType:'reference'};
  return {revised,actions:[`Cap supply at ${revised.cap.toLocaleString()} units so borrow capacity keeps ≥2× coverage of bid depth within 20% of oracle.`,
    'Use a multi-source oracle (not single-DEX VWAP) so a self-trade cannot set the price.',
    'Anchor the deviation guard to an independent reference price, not the previous window.',
    'Pause collateral onboarding if the VWAP window has near-zero honest volume.']};
}
