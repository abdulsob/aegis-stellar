// Verified protocol discovery/read adapters (23 Dec 2026, keyless RPC simulation).
// Operating environment Testnet. IDs from official deployment files/docs:
// Blend blend-utils/testnet.contracts.json; Soroswap soroswap/core
// public/testnet.contracts.json; Aquarius docs.aqua.network addresses.
// Phoenix: no published testnet deployment found — labelled absent, not claimed.
import { rpc, Contract, TransactionBuilder, Networks, Account, scValToNative, nativeToScVal, Address, xdr } from '@stellar/stellar-sdk';
import { PoolV2 } from '@blend-capital/blend-sdk';
import { blendDeployHistory, lpConcentration, aquariusShareToken } from './indexer';
import { enrichHunt } from './bughunt';
import { readContractAdmin } from './contract';
import { ammInvestigation } from './investigation';
import { ADAPTER_VERSIONS } from './adapters';

export const TESTNET = {
  blend: { poolFactoryV2:'CDV6RX4CGPCOKGTBFS52V3LMWQGZN3LCQTXF5RVPOOCG4XVMHXQ4NTF6',
    backstopV2:'CBDVWXT433PRVTUNM56C3JREF3HIZHRBA64NB2C3B2UNCKIS65ZYCLZA',
    referencePool:'CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF' },
  soroswap: { factory:'CDP3HMUH6SMS3S7NPGNDJLULCOXXEPSHY4JKUKMBNQMATHDHWXRRJTBY',
    router:'CCJUD55AG6W5HAI5LRVNKAE5WDP5XGZBUDS5WNTIVDU7O264UZZE7BRD' },
  aquarius: { router:'CBCFTQSPDBAIZ6R6PJQKSQWKNKWH2QIV3I4J72SHWBIK3ADRRAM5A6GD' },
  phoenix: null as null,
};
// Mainnet v1/v2/v2.1 factories+backstops (Blend docs mainnet-deployments,
// blend-utils/mainnet.contracts.json). No factory list method or official
// pool-list API exists; enumeration = reward zones + deploy events.
export const MAINNET_BLEND = [
  {version:'v1',poolFactoryV2:'CCZD6ESMOGMPWH2KRO4O7RGTAPGTUPFWFQBELQSS7ZUK63V3TZWETGAG',backstopV2:'CAO3AGAMZVRMHITL36EJ2VZQWKYRPWMQAPDQD5YEOF3GIF7T44U4JAL3'},
  {version:'v2',poolFactoryV2:'CDSYOAVXFY7SM5S64IZPPPYB4GVGGLMQVFREPSQQEZVIWXX5R23G4QSU',backstopV2:'CAQQR5SWBXKIGZKPBZDH3KM5GQ5GUTPKB7JAFCINLZBC5WXPJKRG3IM7'},
  {version:'v2.1',poolFactoryV2:'CACUXRNBUFV7BFPKUDLVJFQI6H7EHHNSJPOFJSCWJCYUUYMORM6C63AL',backstopV2:'CCS4AZ5ORM6VLLPJTJUFRNXWBMHOO3L5WHHRPL2ZMILE35ZDMQFHOQMJ'}];

const RPC_T = process.env.STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org';
async function sim(id:string, fn:string, args:any[]=[], url=RPC_T, pass=Networks.TESTNET){
  const srv=new rpc.Server(url);
  const src=new Account('GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF','0');
  const tx=new TransactionBuilder(src,{fee:'100',networkPassphrase:pass})
    .addOperation(new Contract(id).call(fn,...args)).setTimeout(30).build();
  let r:any;
  for(let attempt=0;;attempt++){
    r=await srv.simulateTransaction(tx);
    if(r.result?.retval) break;
    if(attempt>=2 || !/preflight|queue|rate|429/i.test(r.error||'')) break;
    await new Promise(res=>setTimeout(res,800*(attempt+1)));
  }
  if(!r.result?.retval) throw new Error(`${fn} on ${id.slice(0,8)}… failed: ${(r.error||'no result').slice(0,160)}`);
  return scValToNative(r.result.retval);
}
const str=(v:any)=>typeof v==='bigint'?v.toString():v;

// Blend enumeration: backstop reward_zone() + pool-factory deploy events
// (topic ["deploy"], value pool address) within RPC retention. Neither is a
// complete historical registry: reward_zone is the emissions subset, events
// only cover the retention window. Curated mainnet registry therefore remains,
// auto-verified live on every assessment (lib/live.ts discoverPools).
export async function blendDiscovery(network:'testnet'|'mainnet'='testnet'){
  const deployments = network==='testnet'?[{version:'v2',...TESTNET.blend}]:MAINNET_BLEND;
  const url = network==='testnet'?RPC_T:'https://mainnet.sorobanrpc.com';
  const pass = network==='testnet'?Networks.TESTNET:Networks.PUBLIC;
  let rewardZone:string[]=[]; let rewardError:string|null=null;
  for(const d of deployments){
    try{ rewardZone.push(...await sim(d.backstopV2,'reward_zone',[],url,pass)); }
    catch(e:any){ rewardError=e.message; }
  }
  let deployEvents:string[]=[]; let window:any=null;
  try{
    const srv=new rpc.Server(url); const h=await srv.getHealth();
    const ev=await srv.getEvents({startLedger:h.oldestLedger,
      filters:[{type:'contract',contractIds:deployments.map(d=>d.poolFactoryV2)}],limit:100});
    deployEvents=ev.events.map((e:any)=>String(scValToNative(e.value)));
    window={oldestLedger:h.oldestLedger,latestLedger:h.latestLedger,retentionLedgers:h.latestLedger-h.oldestLedger};
  }catch(e:any){ window={error:e.message}; }
  // Testnet complete history: stellar.expert deploy events (keyless).
  // Mainnet same API is paid (HTTP 402); no bounded complete keyless mainnet
  // route exists (RPC 7d retention, Horizon ~1y/no contract filter, Hubble/
  // Mercury/Goldsky/SubQuery account-or-paid, data-lake scan ~2.2TB unbounded).
  let history:any=null;
  if(network==='testnet'){ try{ history=await blendDeployHistory(deployments[0].poolFactoryV2); }catch(e:any){ history={error:e.message,complete:false}; } }
  const pools=[...new Set([...rewardZone,...deployEvents,...(history?.pools||[])])];
  return { protocol:'Blend', network, deployments,
    rewardZone, rewardError, deployEventsInRetention:deployEvents, eventWindow:window, pools, history,
    enumeration: network==='testnet'
      ? 'Complete testnet deploy history via stellar.expert contract events (keyless) + backstop reward_zone() + RPC deploy events in retention'
      : 'backstop reward_zone() + pool-factory deploy events within RPC retention (keyless)',
    completeness: network==='testnet'
      ? (history?.completenessLabel||'History unavailable; reward_zone + retention events only')
      : 'Partial by construction: reward_zone is the emissions subset; deploy events only cover RPC retention. Complete mainnet history has no bounded keyless route (stellar.expert mainnet HTTP 402 paid; Hubble/Mercury/Goldsky/SubQuery account-or-paid; AWS data-lake scan ~14.6M ledgers/2.2TB unbounded). Curated registry remains and is auto-verified live per assessment.' };
}

export async function blendTestnetPools(){
  const d=await blendDiscovery('testnet');
  const out:any[]=[];
  for(const id of [...new Set([...d.rewardZone,...d.deployEventsInRetention])]){
    try{
      const p:any=await PoolV2.load({passphrase:Networks.TESTNET,rpc:RPC_T} as any,id);
      out.push({id,name:p.metadata.name,status:p.metadata.status,oracle:p.metadata.oracle,
        reserves:[...p.reserves.entries()].map(([assetId,r]:any)=>({assetId,
          cFactor:Number(r.config.c_factor)/1e7,lFactor:Number(r.config.l_factor)/1e7,
          supplyCap:Number(BigInt(r.config.supply_cap))/10**r.config.decimals})),
        verifiedLive:true});
    }catch(e:any){ out.push({id,verifiedLive:false,error:e.message}); }
  }
  return {...d,poolDetails:out};
}

export async function soroswapDiscovery(sample?:number){
  const f=TESTNET.soroswap.factory;
  const total=Number(await sim(f,'all_pairs_length'));
  const pairs:any[]=[];
  const limit=sample==null?Math.min(total,100):Math.min(sample,total);
  for(let i=0;i<limit;i++){
    const id=String(await sim(f,'all_pairs',[nativeToScVal(i,{type:'u32'})]));
    pairs.push(await soroswapPair(id).catch((e:any)=>({id,error:e.message})));
  }
  return { protocol:'Soroswap', network:'testnet', factory:f, router:TESTNET.soroswap.router,
    totalPairs:total, sampledPairs:pairs,
    enumeration:`factory all_pairs_length() + all_pairs(i), keyless RPC simulation; ${limit===total?'all pairs enumerated':'partial sample '+limit+' of '+total+' pairs'}`, complete:limit===total, nextIndex:limit<total?limit:null };
}
export async function soroswapPair(id:string){
  const [t0,t1,reserves,supply,name]=await Promise.all([
    sim(id,'token_0'),sim(id,'token_1'),sim(id,'get_reserves'),sim(id,'total_supply'),sim(id,'name')]);
  const concentration=await lpConcentration(id,str(supply),'Soroswap LP token').catch((e:any)=>({error:e.message,complete:false,completenessLabel:'Holder concentration unavailable: '+e.message}));
  const contractAdmin=await readContractAdmin(id,{rpcUrl:RPC_T,passphrase:Networks.TESTNET}).catch(()=>null);
  const investigation = ammInvestigation({ query:id, id, label:`${String(name)} (Soroswap pair)`,
    adapterId:'soroswap', adapterVersion:ADAPTER_VERSIONS.soroswap,
    discoveryMethod:'Soroswap factory all_pairs enumeration / direct pair address',
    coverage:(concentration as any).completenessLabel||'LP concentration coverage unknown',
    complete:(concentration as any).complete ?? null,
    classification:'Soroswap AMM pair (Stellar Testnet)',
    assetA:String(t0), assetB:String(t1),
    reserveA:Number((reserves as any[])[0]), reserveB:Number((reserves as any[])[1]),
    feeBp:null, lpTop1Pct:(concentration as any).top1Pct ?? null,
    lpTop3Pct:(concentration as any).top3Pct ?? null,
    concentrationLabel:(concentration as any).completenessLabel,
    observations:{ token0:String(t0), token1:String(t1), reserves:(reserves as any[]).map(str),
      lpTotalSupply:str(supply), concentration, contractAdmin },
    sources:['Soroban Testnet RPC simulation: token_0/token_1/get_reserves/total_supply/name',
      'stellar.expert testnet LP holders, sum verified against on-chain supply'],
    limits:['Pair fee not read; 30bp assumed and labelled','Reserve decimals not read; impact is unitless'] });
  return enrichHunt({ kind:'soroswap-pair', adapter:'soroswap', id, name:String(name), concentration, contractAdmin, investigation,
    network:'Stellar Testnet', supportLevel:investigation.support.level,
    token0:String(t0), token1:String(t1),
    reserves:(reserves as any[]).map(str), lpTotalSupply:str(supply),
    findings:[`Reserves observed live via pair get_reserves(): ${(reserves as any[]).map(str).join(' / ')} (token_0/token_1 base units).`,
      `LP token is the pair contract; total supply ${str(supply)}. Per-holder share = balance(holder)/total_supply, readable keyless for a named holder.`,
      `LP holder concentration: ${(concentration as any).completenessLabel||'unavailable'}${(concentration as any).top1Pct!=null?`; top holder ${(concentration as any).top1Pct}%, top 3 ${(concentration as any).top3Pct}%, top 10 ${(concentration as any).top10Pct}%`:''}. Source: stellar.expert testnet holders, sum verified against on-chain supply.`],
    evidence:{source:'Soroban RPC simulation, Soroswap testnet factory/pair, keyless',fetchedAt:new Date().toISOString()} });
}

export async function aquariusDiscovery(){
  const r=TESTNET.aquarius.router;
  const name=String(await sim(r,'contract_name'));
  // XLM + AqUSDC testnet tokens, sorted ascending by encoded bytes (router rule)
  const tokens=['CAZRY5GSFBFXD7H6GAFBA5YGYQTDXU4QKWKMYFWBAZFUCURN3WKX6LF5',
                'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC'];
  let pools:any=null, poolError:string|null=null;
  try{
    const m=await sim(r,'get_pools',[xdr.ScVal.scvVec(tokens.map(t=>new Address(t).toScVal()))]);
    pools=Object.values(m||{}).map(String);
  }catch(e:any){ poolError=e.message; }
  return { protocol:'Aquarius', network:'testnet', router:r, contractName:name,
    samplePair:{tokens,pools,poolError},
    enumeration:'router get_pools(sorted tokens) -> pool addresses, keyless RPC simulation; no factory, router is registry' };
}
export async function aquariusPool(id:string){
  const [tokens,reserves,shares]=await Promise.all([
    sim(id,'get_tokens'),sim(id,'get_reserves'),sim(id,'get_total_shares')]);
  let concentration:any=null;
  try{ const st=await aquariusShareToken(id);
    concentration = st.poolType==='concentrated' || st.shareToken===id
      ? {complete:false,poolType:st.poolType,completenessLabel:'Concentrated-liquidity pool: positions are not fungible LP tokens; holder concentration not enumerable complete keyless, not claimed.'}
      : {...await lpConcentration(st.shareToken,str(shares),'Aquarius pool share token'),poolType:st.poolType,shareToken:st.shareToken};
  }catch(e:any){ concentration={error:e.message,complete:false,completenessLabel:'Holder concentration unavailable: '+e.message}; }
  const contractAdmin=await readContractAdmin(id,{rpcUrl:RPC_T,passphrase:Networks.TESTNET}).catch(()=>null);
  const investigation = ammInvestigation({ query:id, id, label:'Aquarius pool',
    adapterId:'aquarius', adapterVersion:ADAPTER_VERSIONS.aquarius,
    discoveryMethod:'Aquarius router get_pools(sorted tokens) / direct pool address',
    coverage:concentration.completenessLabel||'LP concentration coverage unknown',
    complete:concentration.complete ?? null,
    classification:'Aquarius AMM pool (Stellar Testnet)',
    assetA:String((tokens as any[])[0]||'token0'), assetB:String((tokens as any[])[1]||'token1'),
    reserveA:Number((reserves as any[])[0]), reserveB:Number((reserves as any[])[1]),
    feeBp:null, lpTop1Pct:concentration.top1Pct ?? null, lpTop3Pct:concentration.top3Pct ?? null,
    concentrationLabel:concentration.completenessLabel,
    poolType:concentration.poolType||'constant-product',
    observations:{ tokens:(tokens as any[]).map(String), reserves:(reserves as any[]).map(str),
      totalShares:str(shares), concentration, contractAdmin },
    sources:['Soroban Testnet RPC simulation: get_tokens/get_reserves/get_total_shares',
      'Aquarius share-token holders where fungible, sum verified against total shares'],
    limits:['Pool fee not read; 30bp assumed and labelled',
      'Concentrated-liquidity pools approximated as constant-product at current reserves'] });
  return enrichHunt({ kind:'aquarius-pool', adapter:'aquarius', id, concentration, contractAdmin, investigation,
    network:'Stellar Testnet', supportLevel:investigation.support.level,
    tokens:(tokens as any[]).map(String), reserves:(reserves as any[]).map(str),
    totalShares:str(shares),
    findings:[`Reserves observed live via pool get_reserves(): ${(reserves as any[]).map(str).join(' / ')}.`,
      `Total LP shares ${str(shares)}. Per-holder share readable for a named holder via share token balance.`,
      `LP holder concentration: ${concentration.completenessLabel}${concentration.top1Pct!=null?`; top holder ${concentration.top1Pct}%, top 3 ${concentration.top3Pct}%, top 10 ${concentration.top10Pct}%`:''}.`],
    evidence:{source:'Soroban RPC simulation, Aquarius testnet router/pool, keyless',fetchedAt:new Date().toISOString()} });
}

export async function protocolPresence(){
  const [blend,soroswap,aquarius]=await Promise.all([
    blendTestnetPools().catch((e:any)=>({protocol:'Blend',error:e.message})),
    soroswapDiscovery(3) /* bounded detail reads; enumeration coverage labelled in result */.catch((e:any)=>({protocol:'Soroswap',error:e.message})),
    aquariusDiscovery().catch((e:any)=>({protocol:'Aquarius',error:e.message}))]);
  return { network:'Stellar Testnet', fetchedAt:new Date().toISOString(), blend, soroswap, aquarius,
    phoenix:{protocol:'Phoenix',present:false,
      evidence:'No official testnet deployment addresses published (phoenix-contracts README lists none; integrator docs state no published testnet deployment). Labelled absent/unverified; no adapter claimed.'} };
}
