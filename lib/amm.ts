import { classicLpConcentration } from './indexer';
import { enrichHunt } from './bughunt';
import { ammInvestigation } from './investigation';
import { ADAPTER_VERSIONS } from './adapters';
// Stellar classic AMM adapter (Horizon liquidity pools, keyless, live).
// Soroswap/Aquarius Soroban pools: no verified keyless pools API confirmed
// (Soroswap aggregator requires API key) — not claimed. Classic AMM pools
// are discovered and investigated with pool-appropriate analysis: reserves,
// fee, shares, trustlines. No lending/oracle/liquidation assumptions.
export async function discoverAmmPools(reservesParam?: string) {
  const q = reservesParam ? `?reserves=${encodeURIComponent(reservesParam)}&limit=200` : '?limit=200&order=desc';
  const r = await fetch(`https://horizon-testnet.stellar.org/liquidity_pools${q}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`Horizon liquidity pool discovery failed (${r.status}).`);
  const j = await r.json();
  return (j._embedded?.records || []).map(mapPool);
}
function mapPool(p: any) {
  return { id: p.id, type: p.type, feeBp: p.fee_bp, totalTrustlines: p.total_trustlines,
    totalShares: p.total_shares,
    reserves: (p.reserves || []).map((x: any) => ({ asset: x.asset, amount: parseFloat(x.amount) })),
    lastModifiedLedger: p.last_modified_ledger, source: 'Horizon /liquidity_pools, keyless, live' };
}
export async function investigateAmmPool(id: string) {
  if (!/^[a-f0-9]{64}$/i.test(id || '')) throw new Error('AMM pool ID must be a 64-character hex liquidity pool ID.');
  const r = await fetch(`https://horizon-testnet.stellar.org/liquidity_pools/${id}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`AMM pool not found on Horizon (${r.status}).`);
  const pool = mapPool(await r.json());
  const [a, b] = pool.reserves;
  const ratio = a && b && b.amount > 0 ? a.amount / b.amount : null;
  const concentration = await classicLpConcentration(id, pool.totalShares).catch((e:any)=>({error:e.message,complete:false,completenessLabel:'Holder concentration unavailable: '+e.message}));
  const investigation = ammInvestigation({ query:id, id, label:'Stellar classic AMM pool',
    adapterId:'stellar-amm', adapterVersion:ADAPTER_VERSIONS['stellar-amm'],
    discoveryMethod:'Horizon Testnet /liquidity_pools (page of 200; coverage labelled, not total-network enumeration)',
    coverage:(concentration as any).completenessLabel||'LP concentration coverage unknown',
    complete:(concentration as any).complete ?? null,
    classification:'Stellar classic AMM liquidity pool (Stellar Testnet)',
    assetA:a?.asset||'reserve A', assetB:b?.asset||'reserve B',
    reserveA:a?.amount??0, reserveB:b?.amount??0, feeBp:pool.feeBp,
    lpTop1Pct:(concentration as any).top1Pct ?? null, lpTop3Pct:(concentration as any).top3Pct ?? null,
    concentrationLabel:(concentration as any).completenessLabel,
    observations:{ pool, concentration },
    sources:['Horizon Testnet /liquidity_pools/:id','Horizon Testnet accounts?liquidity_pool= LP holders, sum verified against total_shares'],
    limits:['Discovery page is the current Horizon page, not total-network enumeration'] });
  return enrichHunt({ kind: 'amm-pool', concentration, adapter: 'stellar-amm', classification: 'Stellar classic AMM liquidity pool',
    network:'Stellar Testnet', supportLevel:investigation.support.level, investigation, pool,
    findings: [
      `Reserves observed live: ${pool.reserves.map((x: any) => `${x.amount.toLocaleString('en-GB')} ${x.asset}`).join(' / ')}.`,
      `Fee ${pool.feeBp}bp, ${pool.totalTrustlines} trustlines, total shares ${pool.totalShares}.`,
      ratio ? `Reserve ratio ${ratio.toFixed(6)} (first/second asset) — price impact grows as trade size approaches reserve depth; large withdrawals change executable price.` : 'Reserve ratio unavailable.',
      'AMM risks assessed: reserve depth, fee, share/trustline concentration proxy. No oracle, collateral or liquidation model is applied to an AMM pool.',
      `LP holder concentration: ${(concentration as any).completenessLabel}${(concentration as any).top1Pct!=null?`; top holder ${(concentration as any).top1Pct}%, top 3 ${(concentration as any).top3Pct}%`:''}.`],
    evidence: { source: pool.source, fetchedAt: new Date().toISOString(), poolId: pool.id } });
}
