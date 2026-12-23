import { classicLpConcentration } from './indexer';
import { enrichHunt } from './bughunt';
// Stellar classic AMM adapter (Horizon liquidity pools, keyless, live).
// Soroswap/Aquarius Soroban pools: no verified keyless pools API confirmed
// (Soroswap aggregator requires API key) — not claimed. Classic AMM pools
// are discovered and investigated with pool-appropriate analysis: reserves,
// fee, shares, trustlines. No lending/oracle/liquidation assumptions.
export async function discoverAmmPools(reservesParam?: string) {
  const q = reservesParam ? `?reserves=${encodeURIComponent(reservesParam)}&limit=10` : '?limit=10&order=desc';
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
  return enrichHunt({ kind: 'amm-pool', concentration, adapter: 'stellar-amm', classification: 'Stellar classic AMM liquidity pool',
    supportLevel: 'fully investigated (AMM-appropriate analysis)', pool,
    findings: [
      `Reserves observed live: ${pool.reserves.map((x: any) => `${x.amount.toLocaleString('en-GB')} ${x.asset}`).join(' / ')}.`,
      `Fee ${pool.feeBp}bp, ${pool.totalTrustlines} trustlines, total shares ${pool.totalShares}.`,
      ratio ? `Reserve ratio ${ratio.toFixed(6)} (first/second asset) — price impact grows as trade size approaches reserve depth; large withdrawals change executable price.` : 'Reserve ratio unavailable.',
      'AMM risks assessed: reserve depth, fee, share/trustline concentration proxy. No oracle, collateral or liquidation model is applied to an AMM pool.',
      `LP holder concentration: ${(concentration as any).completenessLabel}${(concentration as any).top1Pct!=null?`; top holder ${(concentration as any).top1Pct}%, top 3 ${(concentration as any).top3Pct}%`:''}.`],
    evidence: { source: pool.source, fetchedAt: new Date().toISOString(), poolId: pool.id } });
}
