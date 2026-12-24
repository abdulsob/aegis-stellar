import { createHash } from 'crypto';
// Canonical JSON (sorted keys) so hash verification is reproducible anywhere.
export function canonical(v:any):string{
  if(v===null||typeof v!=='object')return JSON.stringify(v);
  if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
  return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
}
export const reportHash=(report:unknown)=>createHash('sha256').update(canonical(report)).digest('hex');
export function verifyReport(report:unknown,expected:string){
  const actual=reportHash(report);
  return {valid:actual===expected,actual,expected,
    meaning:actual===expected?'Report matches its recorded SHA-256 hash.':'Report does NOT match its recorded hash — it was altered or corrupted after recording.'};
}
export const SDF_SOURCE='SDF, Stellar DeFi Security Standards and Best Practices (stellar.org, Jul 2026). Mapping shows what Vigil verifies against each expectation; it is not SDF certification or endorsement.';
export const SDF_MAP=[
 {standard:'Stress testing and scenario modelling',check:'10x oracle-inflation and liquidation-exit simulations under thin liquidity'},
 {standard:'Concentration limits',check:'Supply cap vs executable bid depth; top-3 bid share of depth'},
 {standard:'Liquidation simulations under realistic liquidity',check:'Executable sell walks live Horizon bids; shortfall quantified'},
 {standard:'Oracle manipulation modelling: cost vs gain',check:'VWAP capture cost vs borrowable extraction (headline pair)'},
 {standard:'Parameter-change review process',check:'Proposed configuration assessed before approval; safeguards reverified before/after'}];
export const EVIDENCE_REGISTRY={
  network:'Soroban testnet',
  contractId:process.env.NEXT_PUBLIC_EVIDENCE_CONTRACT_ID||'CCNSA73PPIKJL4NTMLPZYAZIP2NRYQSXASOIWIFHMTHKSX7VEMNIELT2',
  recordTx:process.env.NEXT_PUBLIC_EVIDENCE_RECORD_TX||'428b51836bc3a5e2c770c027681cf2863f144f9a525b5eedb777f4473aa6c1df',
  recordedReportHash:'826e13174c0629f024ac22a448b43cecd2ece6dfcdcf1a3cb6f073f108aa4f1a',
  explorerBase:'https://stellar.expert/explorer/testnet',
  note:'Registry records report hash, verdict code and methodology version. It records evidence; it does not secure Blend and is not enforcement.'};
