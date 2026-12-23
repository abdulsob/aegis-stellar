// Keyless indexer routes (23 Dec 2026, $0, no account):
// - Blend testnet complete deploy history: stellar.expert testnet contract
//   events (free/keyless on testnet; mainnet same API is HTTP 402 paid).
// - LP holder concentration (Soroswap pair / Aquarius share token):
//   stellar.expert testnet asset holders, self-verified: sum(holders) must
//   equal on-chain supply/shares or the result is labelled partial.
// - Classic AMM LP concentration: Horizon accounts?liquidity_pool= current
//   state, sum must equal total_shares.
// RPC getEvents alone cannot do either: 120,960-ledger (~7d) retention.
import { xdr, scValToNative } from '@stellar/stellar-sdk';

const UA = { 'user-agent': 'Aegis/1.0 (+https://github.com/abdulsob/aegis-stellar)' };
async function getJson(url: string) {
  const r = await fetch(url, { headers: UA, cache: 'no-store' });
  if (!r.ok) throw new Error(`Indexer ${new URL(url).host} HTTP ${r.status}`);
  return r.json();
}
const EXPERT = 'https://api.stellar.expert/explorer/testnet';

export function concentrationFromHolders(holders: { address: string; balance: string }[], denominator: string) {
  const denom = BigInt(denominator);
  const sorted = [...holders].filter(h => BigInt(h.balance) > 0n)
    .sort((a, b) => (BigInt(b.balance) > BigInt(a.balance) ? 1 : -1));
  const sum = sorted.reduce((s, h) => s + BigInt(h.balance), 0n);
  const pct = (n: number) => denom === 0n ? 0 :
    Number(sorted.slice(0, n).reduce((s, h) => s + BigInt(h.balance), 0n) * 1000000n / denom) / 10000;
  return {
    holdersObserved: sorted.length,
    sumObserved: sum.toString(), denominator: denom.toString(),
    coveragePct: denom === 0n ? 0 : Number(sum * 1000000n / denom) / 10000,
    complete: sum === denom,
    top1Pct: pct(1), top3Pct: pct(3), top10Pct: pct(10),
    topHolders: sorted.slice(0, 10),
  };
}

// Complete Blend testnet deploy history via stellar.expert events.
// Bounded: 50 pages max; completeness requires reaching the final page.
export async function blendDeployHistory(factory: string) {
  let url: string | null = `${EXPERT}/contract/${factory}/events?limit=200&order=asc`;
  const pools: string[] = []; let events = 0, pages = 0, truncated = false;
  while (url) {
    if (++pages > 50) { truncated = true; break; }
    const j: any = await getJson(url);
    for (const rec of j._embedded?.records || []) {
      events++;
      if ((rec.topics || []).includes('deploy') && rec.bodyXdr) {
        try { pools.push(String(scValToNative(xdr.ScVal.fromXDR(rec.bodyXdr, 'base64')))); } catch {}
      }
    }
    const next = j._links?.next?.href;
    url = next && (j._embedded?.records || []).length ? `https://api.stellar.expert${next}` : null;
    // stellar.expert returns a next link even at the end with empty records;
    // stop when a page adds no records.
    if (!(j._embedded?.records || []).length) url = null;
  }
  const unique = [...new Set(pools)];
  return {
    source: 'stellar.expert testnet contract events (keyless; mainnet API is paid HTTP 402)',
    factory, eventsScanned: events, pages, poolsDeployed: unique.length, pools: unique,
    complete: !truncated, completenessLabel: truncated
      ? `Partial: page cap reached after ${events} events`
      : `Complete testnet deploy history: ${events} events scanned, ${unique.length} pools deployed`,
    fetchedAt: new Date().toISOString(),
  };
}

export async function lpConcentration(token: string, denominator: string, label: string) {
  let url: string | null = `${EXPERT}/asset/${token}/holders?limit=200&order=desc`;
  const holders: any[] = []; let pages = 0, truncated = false;
  while (url) {
    if (++pages > 25) { truncated = true; break; }
    const j: any = await getJson(url);
    const recs = j._embedded?.records || [];
    holders.push(...recs.map((r: any) => ({ address: r.address, balance: String(r.balance) })));
    const next = j._links?.next?.href;
    url = next && recs.length ? `https://api.stellar.expert${next}` : null;
  }
  const c = concentrationFromHolders(holders, denominator);
  return {
    label, token, ...c, pages, truncated,
    complete: c.complete && !truncated,
    source: 'stellar.expert testnet asset holders (keyless), verified sum(holders) == on-chain supply',
    completenessLabel: c.complete && !truncated
      ? `Complete: ${c.holdersObserved} holders sum to on-chain supply`
      : `Partial: holders sum to ${c.coveragePct}% of on-chain supply; top-holder claim limited to observed holders`,
    fetchedAt: new Date().toISOString(),
  };
}

export async function classicLpConcentration(poolId: string, totalShares: string) {
  let url: string | null = `https://horizon-testnet.stellar.org/accounts?liquidity_pool=${poolId}&limit=200&order=asc`;
  const holders: any[] = []; let pages = 0, truncated = false;
  while (url) {
    if (++pages > 50) { truncated = true; break; }
    const j: any = await getJson(url);
    const recs = j._embedded?.records || [];
    for (const a of recs) {
      const b = (a.balances || []).find((x: any) => x.asset_type === 'liquidity_pool_shares' && x.liquidity_pool_id === poolId);
      if (b) holders.push({ address: a.id, balance: String(Math.round(parseFloat(b.balance) * 1e7)) });
    }
    const next = j._links?.next?.href;
    url = next && recs.length ? next : null;
  }
  const denom = String(Math.round(parseFloat(totalShares) * 1e7));
  const c = concentrationFromHolders(holders, denom);
  return {
    label: 'Stellar classic AMM LP shares', token: poolId, ...c, pages, truncated,
    complete: c.complete && !truncated,
    source: 'Horizon testnet accounts?liquidity_pool= current state (keyless), verified sum == total_shares',
    completenessLabel: c.complete && !truncated
      ? `Complete: ${c.holdersObserved} holders sum to total shares`
      : `Partial: holders sum to ${c.coveragePct}% of total shares`,
    fetchedAt: new Date().toISOString(),
  };
}

export async function aquariusShareToken(pool: string) {
  const j: any = await getJson(`https://amm-api-testnet.aqua.network/pools/${pool}/`);
  return { shareToken: j.share_token_address as string, poolType: j.pool_type as string };
}
