// Live read-only retrieval: Blend pool + oracle (SDK), Horizon DEX book/trades.
// Mainnet reads only; no keys, no writes. Snapshot saved for reproducibility.
import { PoolV2 as Pool } from '@blend-capital/blend-sdk';
import { blendFactor, blendAmount } from './sim.mjs';

export const POOL = 'CCCCIQSDILITHMM7PBSLVDT5MISSY7R26MNZXCX4H7J5JQ5FPIYOGYFS'; // YieldBlox
export const USTRY = { code: 'USTRY', issuer: 'GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC', sac: 'CBLV4ATSIWU67CFSQU2NVRKINQIKUZ2ODSZBUJTJ43VJVRSBTZYOPNUR' };
export const USDC = { code: 'USDC', issuer: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN', sac: 'CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75' };
const network = { passphrase: 'Public Global Stellar Network ; September 2015', rpc: 'https://mainnet.sorobanrpc.com' };
const ser = (k, v) => typeof v === 'bigint' ? v.toString() : v instanceof Map ? Object.fromEntries(v) : v;

export async function fetchSnapshot() {
  const snap = { kind: 'live', fetchedAt: new Date().toISOString(), pool: POOL, sources: [] };
  const pool = await Pool.load(network, POOL);
  snap.sources.push('Blend SDK PoolV2.load via mainnet.sorobanrpc.com');
  snap.poolMeta = { name: pool.metadata.name, status: pool.metadata.status, oracle: pool.metadata.oracle, latestLedger: pool.metadata.latestLedger };
  snap.reserves = [...pool.reserves.entries()].map(([id, r]) => ({ assetId: id,
    cFactor: blendFactor(r.config.c_factor), lFactor: blendFactor(r.config.l_factor),
    supplyCap: blendAmount(BigInt(r.config.supply_cap), r.config.decimals), decimals: r.config.decimals }));
  const oracle = await pool.loadOracle();
  snap.sources.push('Blend pool.loadOracle (SEP-40)');
  snap.oraclePrices = JSON.parse(JSON.stringify(oracle.prices, ser));
  snap.oracleDecimals = oracle.decimals;
  const priceOf = sac => { const p = snap.oraclePrices?.[sac]; return p ? Number(p.price ?? p) / 10 ** (snap.oracleDecimals ?? 7) : null; };
  snap.oraclePriceUstry = priceOf(USTRY.sac);

  const q = `selling_asset_type=credit_alphanum12&selling_asset_code=USTRY&selling_asset_issuer=${USTRY.issuer}&buying_asset_type=credit_alphanum4&buying_asset_code=USDC&buying_asset_issuer=${USDC.issuer}&limit=200`;
  const ob = await (await fetch(`https://horizon.stellar.org/order_book?${q}`)).json();
  snap.sources.push('Horizon /order_book USTRY/USDC');
  snap.bids = (ob.bids || []).map(b => ({ price: parseFloat(b.price), amount: parseFloat(b.amount) }));
  snap.asks = (ob.asks || []).map(a => ({ price: parseFloat(a.price), amount: parseFloat(a.amount) }));

  const tr = await (await fetch(`https://horizon.stellar.org/trades?base_asset_type=credit_alphanum12&base_asset_code=USTRY&base_asset_issuer=${USTRY.issuer}&counter_asset_type=credit_alphanum4&counter_asset_code=USDC&counter_asset_issuer=${USDC.issuer}&limit=200&order=desc`)).json();
  snap.sources.push('Horizon /trades USTRY/USDC (latest 200)');
  const recs = tr._embedded?.records || [];
  snap.trades = recs.map(r => ({ ts: r.ledger_close_time, base: parseFloat(r.base_amount), counter: parseFloat(r.counter_amount) }));
  // VWAP window: last 300s of trades relative to latest trade (Reflector resolution 300s, reported)
  const latest = snap.trades[0] ? Date.parse(snap.trades[0].ts) : Date.now();
  const win = snap.trades.filter(t => latest - Date.parse(t.ts) <= 300_000);
  snap.window = { seconds: 300, trades: win.length, volume: win.reduce((s, t) => s + t.base, 0),
    note: 'Honest volume in latest 300s window ending at latest trade; if latest trade is old, window is stale — check fetchedAt vs trade ts.' };
  snap.latestTradeTs = snap.trades[0]?.ts ?? null;
  return snap;
}

// Shape a snapshot into assess() input. Reference price = best bid (independent
// executable price) when no multi-source feed is wired; labelled as such.
export function toMarket(snap) {
  return { oraclePrice: snap.oraclePriceUstry ?? snap.bids[0]?.price,
    referencePrice: snap.bids[0]?.price ?? null, referenceLabel: 'best executable bid (Horizon)',
    bids: snap.bids, windowVolume: snap.window.volume, windowTrades: snap.window.trades,
    poolBorrowableUsd: 11_000_000, poolBorrowableNote: 'Assumption for scenario sizing, labelled; not live pool liquidity.' };
}
