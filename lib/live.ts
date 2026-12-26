// MAINNET REGRESSION SPECIMEN (labelled): Blend Orbit/YieldBlox historical
// finding. Operating environment is Testnet (lib/network.ts); this path is
// never presented as testnet data. Server-side only, read-only, no keys.
// Blend SDK has no pool enumeration, so Aegis starts from a curated registry of
// known Blend pool contracts and verifies each one live via SDK/RPC on every
// assessment. Registry source labelled; pools that fail to load are reported.
import { PoolV2 } from '@blend-capital/blend-sdk';
import { assess, recommend, type Market, type Config } from './engine';
import { enrichHunt, issuerFlags } from './bughunt';
import { readOracleConfig, maxDevForAsset } from './contract';
export const REGISTRY=[
 {name:'YieldBlox',id:'CCCCIQSDILITHMM7PBSLVDT5MISSY7R26MNZXCX4H7J5JQ5FPIYOGYFS'},
 {name:'Fixed',id:'CAJJZSGMMM3PD7N33TAPHGBUGTB43OC73HVIK2L2G6BNGGGYOSSYBXBD'},
 {name:'Fixed v2.1',id:'CBAKAZUEJBAFA2DCGBRS2WKJT3FNIMJBHTFL76AY7XMAVEINQNNIQWAO'},
 {name:'Orbit',id:'CAE7QVOMBLZ53CDRGK3UNRRHG5EZ5NQA7HHTFASEMYBWHG6MDFZTYHXC'}];
export const ASSETS:Record<string,string>={'CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA':'XLM',
 'CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75':'USDC',
 'CBLV4ATSIWU67CFSQU2NVRKINQIKUZ2ODSZBUJTJ43VJVRSBTZYOPNUR':'USTRY',
 'CBZPEXQLJCGUYTAQRQ4FGCXUV5O4TZER5WSOMCGNDNIIO4EJ4FU5GQNZ':'oUSD'};
const USTRY={code:'USTRY',issuer:'GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC',sac:'CBLV4ATSIWU67CFSQU2NVRKINQIKUZ2ODSZBUJTJ43VJVRSBTZYOPNUR'};
const USDC={code:'USDC',issuer:'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN'};
const network={passphrase:'Public Global Stellar Network ; September 2015',rpc:process.env.STELLAR_MAINNET_RPC_URL||'https://mainnet.sorobanrpc.com'}; // historical specimen only; STELLAR_RPC_URL is the Testnet RPC and must not be reused here
const STATUS:Record<number,string>={0:'Admin Active',1:'Active',2:'Admin On Ice',3:'On Ice',4:'Admin Frozen',5:'Frozen',6:'Setup'};
export async function discoverPools(){
  const pools:any[]=[];
  for(const entry of REGISTRY){
    try{
      const pool:any=await PoolV2.load(network as any,entry.id);
      const oracle:any=await pool.loadOracle().catch(()=>null);
      const reserves=[...pool.reserves.entries()].map(([assetId,r]:any)=>{
        const p=oracle?.prices?.get?oracle.prices.get(assetId):oracle?.prices?.[assetId];
        return {assetId,asset:ASSETS[assetId]||assetId.slice(0,8)+'…',
          cFactor:Number(r.config.c_factor)/1e7,lFactor:Number(r.config.l_factor)/1e7,
          supplyCap:Number(BigInt(r.config.supply_cap))/10**r.config.decimals,decimals:r.config.decimals,
          oraclePrice:p?Number(p.price??p)/10**(oracle.decimals??7):null,
          ...(()=>{const price=p?Number(p.price??p)/10**(oracle.decimals??7):0;
            const supplied=Number(BigInt(r.data.bSupply)*BigInt(r.data.bRate)/1000000000000n)/10**r.config.decimals;
            const borrowed=Number(BigInt(r.data.dSupply)*BigInt(r.data.dRate)/1000000000000n)/10**r.config.decimals;
            const maxUtil=Number(r.config.max_util)/1e7;
            const cashUsd=Math.max(0,(supplied-borrowed)*price);
            const utilCapUsd=Math.max(0,(maxUtil*supplied-borrowed)*price);
            return {supplied,borrowed,maxUtil,cashUsd,utilCapUsd,
              availableBorrowUsd:Math.min(cashUsd,utilCapUsd)};})()};});
      const oracleConfig=pool.metadata.oracle?await readOracleConfig(pool.metadata.oracle,
        {bridgeAssetIds:reserves.map((r:any)=>r.assetId)}).catch(()=>null):null;
      pools.push({name:pool.metadata.name,registryName:entry.name,id:entry.id,
        admin:pool.metadata.admin,wasmHash:pool.metadata.wasmHash,backstop:pool.metadata.backstop,
        status:pool.metadata.status,statusLabel:STATUS[pool.metadata.status]||String(pool.metadata.status),
        oracle:pool.metadata.oracle,oracleConfig,latestLedger:pool.metadata.latestLedger,reserves,verifiedLive:true});
    }catch(e:any){pools.push({name:entry.name,id:entry.id,verifiedLive:false,error:e.message});}
  }
  return pools;
}
export async function ustryMarket():Promise<{market:Market;observed:any}>{
  const q=`selling_asset_type=credit_alphanum12&selling_asset_code=USTRY&selling_asset_issuer=${USTRY.issuer}&buying_asset_type=credit_alphanum4&buying_asset_code=USDC&buying_asset_issuer=${USDC.issuer}&limit=200`;
  const ob=await (await fetch(`https://horizon.stellar.org/order_book?${q}`,{cache:'no-store'})).json();
  const bids=(ob.bids||[]).map((b:any)=>({price:parseFloat(b.price),amount:parseFloat(b.amount)}));
  const asks=(ob.asks||[]).map((b:any)=>({price:parseFloat(b.price),amount:parseFloat(b.amount)}));
  const tr=await (await fetch(`https://horizon.stellar.org/trades?base_asset_type=credit_alphanum12&base_asset_code=USTRY&base_asset_issuer=${USTRY.issuer}&counter_asset_type=credit_alphanum4&counter_asset_code=USDC&counter_asset_issuer=${USDC.issuer}&limit=200&order=desc`,{cache:'no-store'})).json();
  const recs=tr._embedded?.records||[];
  const trades=recs.map((r:any)=>({ts:r.ledger_close_time,base:parseFloat(r.base_amount)}));
  const now=Date.now();
  const win=trades.filter((t:any)=>now-Date.parse(t.ts)<=300_000);
  return {market:{oraclePrice:0,referencePrice:bids[0]?.price??null,bids,asks,
      windowVolume:win.reduce((s:number,t:any)=>s+t.base,0),windowTrades:win.length},
    observed:{bestBid:bids[0]??null,bestAsk:asks[0]??null,bidLevels:bids.length,askLevels:asks.length,latestTradeTs:trades[0]?.ts??null,latestTradeAgeSec:trades[0]?Math.round((now-Date.parse(trades[0].ts))/1000):null,windowAnchor:'now (trailing 300s), not latest trade',
      windowTrades:win.length,windowVolume:win.reduce((s:number,t:any)=>s+t.base,0),
      referenceLabel:'best executable bid (Horizon USTRY/USDC)',sources:['Horizon /order_book','Horizon /trades']}};
}
export async function liveAssessment(){
  const fetchedAt=new Date().toISOString();
  const pools=await discoverPools();
  const {market,observed}=await ustryMarket();
  // Conditions worth examining, ranked by defined exposure: collateral enabled
  // (cFactor>0) for USTRY, then cap x oracle value at risk.
  const conditions:any[]=[];
  for(const pool of pools.filter((p:any)=>p.verifiedLive)){
    for(const r of pool.reserves){
      if(r.asset==='USTRY')conditions.push({pool:pool.name,poolId:pool.id,statusLabel:pool.statusLabel,
        asset:r.asset,cFactor:r.cFactor,lFactor:r.lFactor,supplyCap:r.supplyCap,oraclePrice:r.oraclePrice,
        collateralEnabled:r.cFactor>0,capValueUsd:r.oraclePrice?r.supplyCap*r.oraclePrice:null,
        note:r.cFactor>0?`USTRY counts as collateral in this pool (status: ${pool.statusLabel}; pool status may limit borrowing today — assessment tests the configuration if borrowing is enabled/resumed).`:'USTRY collateral factor is 0 today — assessment tests a proposed re-enable / configuration.'});
    }
  }
  conditions.sort((a,b)=>(b.collateralEnabled-a.collateralEnabled)||((b.capValueUsd||0)-(a.capValueUsd||0)));
  const focus=conditions[0];
  const oraclePrice=focus?.oraclePrice||observed.bestBid?.price||1.05;
  market.oraclePrice=oraclePrice;
  const focusPool=pools.find((p:any)=>p.id===focus?.poolId);
  const borrowReserves=focusPool?focusPool.reserves.filter((r:any)=>r.lFactor>0):[];
  const primaryBorrow=[...borrowReserves].sort((a:any,b:any)=>(b.availableBorrowUsd||0)-(a.availableBorrowUsd||0))[0];
  market.poolBorrowableUsd=primaryBorrow?primaryBorrow.availableBorrowUsd:undefined;
  const config:Config={cap:focus?.supplyCap||250000,cFactor:focus?.collateralEnabled?focus.cFactor:0.8,
    lFactor:primaryBorrow?primaryBorrow.lFactor:0.95,oracleType:'dex-vwap',guardType:'previous-window'};
  const before=assess(market,config);
  const rec=recommend(market,config,before);
  const after=assess(market,rec.revised);
  const focusOracleConfig=focusPool?.oracleConfig||null;
  const ustryMaxDev=maxDevForAsset(focusOracleConfig,USTRY.sac);
  const oracleGuard=focusOracleConfig?{oracle:focusPool.oracle,layout:focusOracleConfig.layout,
    admin:focusOracleConfig.admin,maxDevStatus:focusOracleConfig.maxDevStatus,asset:'USTRY',
    maxDevPct:ustryMaxDev?.maxDevPct??null,guardDisabled:ustryMaxDev?.guardDisabled??null,
    oracleIndex:ustryMaxDev?.oracleIndex??null,evidence:focusOracleConfig.evidence}:null;
  return enrichHunt({kind:'live',fetchedAt,marketSnapshot:market,issuerFlags:await issuerFlags(USTRY.issuer,'mainnet').catch(()=>null),network:'Stellar Mainnet',protocol:'Blend',
    admin:focusPool?.admin||null,wasmHash:focusPool?.wasmHash||null,oracleGuard,
    oracleMechanism:focusOracleConfig
      ?`Focus pool oracle ${focusPool.oracle} read live this request (${focusOracleConfig.layout}): ${focusOracleConfig.evidence} Reflector Stellar DEX VWAP window 300s where the feed is the Stellar oracle. Previous-window guard in the engine remains a labelled modelling assumption unless a live max_dev above states otherwise.`
      :'Orbit aggregator CAD2MCFUXSNE4NU3G3YQUIWRZYPAUIPN45NHQCEBGJXRGFXU62JQOTUU instance storage read live 22 Dec 2026: StellarOracle=CALI2BYU2JE6WVRUFYTS6MSBNEHGJ35P4AVCZYF3B6QOE3QKOB2PLE6M (Reflector Stellar DEX VWAP, 300s). Oracle config read failed this request; previous-window 10% guard is a labelled modelling assumption from YieldBlox reporting, not an observed Orbit setting.',
    registrySource:'Curated Blend pool registry, each pool verified live via Blend SDK + Soroban RPC on this request. Blend SDK exposes no pool enumeration.',
    pools,conditions,focus,observed,config,before,recommendations:rec.actions,after,
    currentExploitability:focusPool&&focusPool.status>=4?'Not currently exploitable in this pool: Admin Frozen/Frozen blocks supplying and borrowing (repay/withdraw/liquidate remain). FAIL is a configuration verdict if borrowing is enabled/resumed, not a claim of a live exploit path today. Deep ask book also blocks printing a manipulated price unless asks are withdrawn.':'Assess pool status and ask book before claiming a live exploit path.',
    borrowAsset:primaryBorrow?{asset:primaryBorrow.asset,lFactor:primaryBorrow.lFactor,maxUtil:primaryBorrow.maxUtil,cashUsd:primaryBorrow.cashUsd,utilCapUsd:primaryBorrow.utilCapUsd,note:'Gross extraction is in this asset at oracle price; realising cash depends on its own market liquidity (oUSD has no Horizon USDC bids observed).'}:null,
    headline:{costToMoveOracleUsd:before.metrics.sustainingCost,borrowableAtInflatedPriceUsd:before.metrics.extractableUsd,netExtractionUsd:before.metrics.netExtractionUsd,askClearingCostUsd:before.metrics.askClearing.costUsd,availableBorrowingLiquidityUsd:market.poolBorrowableUsd??null,
      honestBorrowUsd:before.metrics.honestBorrow,attackerProfitUsd:before.metrics.attackerProfit,
      reading:'Estimated sustaining cost (self-trade VWAP capture repeated per window, labelled 0.5% cost rate) versus gross extractable value capped by cash, max-utilisation, supply cap and collateral/liquidation factors. It excludes ask-book clearing capital and collateral acquisition; potential net extraction after surrendered collateral, before unverified exit costs, is reported separately. Conditional on thin/withdrawn ask liquidity and borrowing being enabled. This pair alone does not decide the verdict.'}});
}
