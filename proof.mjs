import { PoolV2 as Pool } from '@blend-capital/blend-sdk';
import fs from 'fs';
const network={passphrase:'Public Global Stellar Network ; September 2015',rpc:'https://mainnet.sorobanrpc.com'};
const POOL='CCCCIQSDILITHMM7PBSLVDT5MISSY7R26MNZXCX4H7J5JQ5FPIYOGYFS'; // YieldBlox, Blockaid
const USTRY={code:'USTRY',issuer:'GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC'};
const USDC={code:'USDC',issuer:'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN'};
const ser=(k,v)=>typeof v==='bigint'?v.toString():v instanceof Map?Object.fromEntries(v):v;
let out={ts:new Date().toISOString(),pool:POOL};
try{
 const pool=await Pool.load(network,POOL);
 out.poolKeys=Object.keys(pool);
 out.metadata=pool.metadata; out.config=pool.config;
 out.reserves=[...pool.reserves.entries()].map(([id,r])=>({assetId:id,config:r.config,data:r.data,scalar:r.scalar}));
 const oracle=await pool.loadOracle();
 out.oracle={id:oracle.oracleId||oracle.id||pool.metadata?.oracle,keys:Object.keys(oracle),prices:oracle.prices,decimals:oracle.decimals};
}catch(e){out.blendError=String(e.stack||e)}
// Horizon DEX USTRY/USDC
const q=`selling_asset_type=credit_alphanum12&selling_asset_code=${USTRY.code}&selling_asset_issuer=${USTRY.issuer}&buying_asset_type=credit_alphanum4&buying_asset_code=${USDC.code}&buying_asset_issuer=${USDC.issuer}&limit=200`;
const ob=await (await fetch(`https://horizon.stellar.org/order_book?${q}`)).json();
out.orderBook={bids:ob.bids?.slice(0,20),asks:ob.asks?.slice(0,20),bidCount:ob.bids?.length,askCount:ob.asks?.length};
// executable sell into bids (bids price = USDC per USTRY? Horizon: bids are offers to buy selling asset)
function executable(amount){let rem=amount,got=0;for(const b of ob.bids||[]){const p=parseFloat(b.price),a=parseFloat(b.amount);const take=Math.min(rem,a);got+=take*p;rem-=take;if(rem<=0)break}return{amount,filled:amount-rem,unfilled:rem,usdc:got,avgPrice:amount-rem>0?got/(amount-rem):null}}
out.executable=[100,1000,10000,100000].map(executable);
const bidDepthUSDC=(ob.bids||[]).reduce((s,b)=>s+parseFloat(b.price)*parseFloat(b.amount),0);
const bidDepthUSTRY=(ob.bids||[]).reduce((s,b)=>s+parseFloat(b.amount),0);
out.depth={bidDepthUSDC,bidDepthUSTRY,bestBid:ob.bids?.[0],bestAsk:ob.asks?.[0]};
// trades 24h
const tr=await (await fetch(`https://horizon.stellar.org/trades?base_asset_type=credit_alphanum12&base_asset_code=USTRY&base_asset_issuer=${USTRY.issuer}&counter_asset_type=credit_alphanum4&counter_asset_code=USDC&counter_asset_issuer=${USDC.issuer}&limit=200&order=desc`)).json();
const recs=tr._embedded?.records||[];
out.trades={countReturned:recs.length,latest:recs.slice(0,5).map(r=>({ts:r.ledger_close_time,base:r.base_amount,counter:r.counter_amount,price:r.price}))};
// exposure calc: use oracle USTRY price if found else best bid; proposed cap scenarios
let oraclePrice=null;
try{ for(const [id,p] of Object.entries(out.oracle?.prices||{})){ /* print */ } }catch{}
out.calcNote='see report: borrowCapacity=cap*price*c_factor*l_factor(USDC); liquidityCoverage=bidDepthUSDC/borrowCapacity; liquidationShortfall=oracleValue-executableUSDC';
fs.writeFileSync('proof-output.json',JSON.stringify(out,ser,2));
console.log(JSON.stringify(out,ser,2).slice(0,12000));
