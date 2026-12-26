// Generic Stellar configuration assessment: any protocol, pool operator or
// asset issuer can check a proposed collateral configuration now.
// Live market data (order book + trailing trades) is read from Horizon for the
// user-supplied classic asset pair; configuration values are user-supplied and
// labelled as such. No protocol integration is fabricated: protocols without
// a live Vigil adapter are assessed as user-supplied configurations against
// live Stellar DEX liquidity.
import { assess, recommend, type Config, type Market } from './engine';
import { enrichHunt, issuerFlags } from './bughunt';
import { buildInvestigation, dexEconomicModel, safeguardRerun, TESTNET } from './investigation';
import { ADAPTER_VERSIONS } from './adapters';

export interface GenericInput {
  protocol: string; pool: string; assetCode: string; assetIssuer: string;
  quoteCode?: string; quoteIssuer?: string;
  cap: number; cFactor: number; lFactor: number;
  oracleType: Config['oracleType']; guardType: Config['guardType'];
  oraclePrice?: number; poolBorrowableUsd?: number;
}
const USDC = { code: 'USDC', issuer: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN' };
const assetParams = (prefix: string, code: string, issuer: string) => {
  if (code === 'XLM' && !issuer) return `${prefix}_asset_type=native`;
  const type = code.length <= 4 ? 'credit_alphanum4' : 'credit_alphanum12';
  return `${prefix}_asset_type=${type}&${prefix}_asset_code=${encodeURIComponent(code)}&${prefix}_asset_issuer=${encodeURIComponent(issuer)}`;
};
export function validateGeneric(i: any): string {
  if (!i?.protocol?.trim()) return 'Protocol name is required.';
  if (!i?.pool?.trim()) return 'Pool or market name is required.';
  if (!/^[A-Za-z0-9]{1,12}$/.test(i.assetCode || '')) return 'Collateral asset code must be 1-12 alphanumeric characters.';
  if (!(i.assetCode === 'XLM' && !i.assetIssuer) && !/^G[A-Z2-7]{55}$/.test(i.assetIssuer || ''))
    return 'Collateral asset issuer must be a valid Stellar account (G...). Leave issuer empty only for XLM.';
  if (i.quoteCode && i.quoteCode !== 'USDC' && !/^G[A-Z2-7]{55}$/.test(i.quoteIssuer || ''))
    return 'Quote asset issuer must be a valid Stellar account (G...), or use USDC.';
  if (!Number.isFinite(i.cap) || i.cap <= 0 || i.cap > 1e9) return 'Supply cap must be a positive number of units.';
  if (!Number.isFinite(i.cFactor) || i.cFactor < 0 || i.cFactor > 1) return 'Collateral factor must be between 0 and 1.';
  if (!Number.isFinite(i.lFactor) || i.lFactor <= 0 || i.lFactor > 1) return 'Liquidation / borrow factor must be between 0 and 1.';
  if (!['dex-vwap', 'multi-source'].includes(i.oracleType)) return 'Oracle type is not recognised.';
  if (!['previous-window', 'reference', 'none'].includes(i.guardType)) return 'Deviation guard is not recognised.';
  if (i.oraclePrice != null && (!Number.isFinite(i.oraclePrice) || i.oraclePrice <= 0)) return 'Oracle price must be positive when supplied.';
  if (i.poolBorrowableUsd != null && (!Number.isFinite(i.poolBorrowableUsd) || i.poolBorrowableUsd < 0)) return 'Borrowable liquidity must be zero or positive when supplied.';
  return '';
}
export async function genericAssessment(input: GenericInput) {
  const err = validateGeneric(input);
  if (err) throw new Error(err);
  const quote = { code: input.quoteCode || USDC.code, issuer: input.quoteIssuer || (input.quoteCode ? '' : USDC.issuer) };
  const sell = assetParams('selling', input.assetCode, input.assetIssuer || '');
  const buy = assetParams('buying', quote.code, quote.issuer);
  const obRes = await fetch(`https://horizon-testnet.stellar.org/order_book?${sell}&${buy}&limit=200`, { cache: 'no-store' });
  if (!obRes.ok) throw new Error(`Horizon order book read failed (${obRes.status}). Check the asset code and issuer.`);
  const ob = await obRes.json();
  const bids = (ob.bids || []).map((b: any) => ({ price: parseFloat(b.price), amount: parseFloat(b.amount) }));
  const asks = (ob.asks || []).map((b: any) => ({ price: parseFloat(b.price), amount: parseFloat(b.amount) }));
  const base = assetParams('base', input.assetCode, input.assetIssuer || '');
  const counter = assetParams('counter', quote.code, quote.issuer);
  const trRes = await fetch(`https://horizon-testnet.stellar.org/trades?${base}&${counter}&limit=200&order=desc`, { cache: 'no-store' });
  const tr = trRes.ok ? await trRes.json() : { _embedded: { records: [] } };
  const recs = tr._embedded?.records || [];
  const now = Date.now();
  const win = recs.filter((r: any) => now - Date.parse(r.ledger_close_time) <= 300_000);
  const windowVolume = win.reduce((s: number, r: any) => s + parseFloat(r.base_amount), 0);
  const oraclePrice = input.oraclePrice ?? bids[0]?.price ?? asks[0]?.price;
  if (!oraclePrice) throw new Error(`No live ${input.assetCode}/${quote.code} order book on Horizon and no oracle price supplied. Supply an oracle price to assess with user-supplied liquidity assumptions, or check the asset issuer.`);
  const market: Market = { oraclePrice, referencePrice: bids[0]?.price ?? null, bids, asks,
    windowVolume, windowTrades: win.length, poolBorrowableUsd: input.poolBorrowableUsd };
  const config: Config = { cap: input.cap, cFactor: input.cFactor, lFactor: input.lFactor,
    oracleType: input.oracleType, guardType: input.guardType };
  const before = assess(market, config);
  const rec = recommend(market, config, before);
  const after = assess(market, rec.revised);
  const dexModel = dexEconomicModel({ bids, asks, referencePrice: bids[0]?.price ?? null });
  const investigation = buildInvestigation({
    target:{ query:`${input.protocol} ${input.pool}`, id:`${input.assetCode}:${input.assetIssuer||'native'}`,
      label:`${input.protocol} — ${input.pool} (user-supplied configuration)`, kind:'lending' },
    network:TESTNET,
    discovery:{ method:'User-supplied configuration; live Horizon Testnet order book/trades for the asset pair',
      coverage:`${bids.length} bid / ${asks.length} ask levels observed`, complete:null },
    identification:{ classification:'Generic lending configuration (user-supplied, labelled)',
      basis:'Configuration values supplied by the user; market liquidity observed live on Testnet.' },
    adapter:{ id:'generic', version:ADAPTER_VERSIONS.generic,
      reads:['Horizon Testnet order book','Trailing 300s trades','Issuer flags'],
      limits:['Configuration user-supplied','AMM liquidity excluded','No protocol contract state read'] },
    observations:{ config, observed:{ bestBid:bids[0]??null, bestAsk:asks[0]??null,
      bidLevels:bids.length, askLevels:asks.length, windowTrades:win.length, windowVolume },
      dexDepth:dexModel.metrics },
    findings:before.findings.map((f:any)=>({ id:f.id, severity:f.severity,
      status:'triggered' as const, title:f.id, evidence:f.text,
      invalidation:'Safeguards applied and reverified on fresh liquidity clears this.',
      recommendation:rec.actions.join(' ') })),
    economicModel:{ kind:'lending', evaluated:true, assumptions:before.confidence.assumptions,
      scenario:`Oracle inflated ${before.scenario.targetMultiple}x against the supplied configuration`,
      metrics:{ honestBorrowUsd:before.metrics.honestBorrow, grossExtractionUsd:before.metrics.effectiveBorrow,
        potentialNetExtractionUsd:before.metrics.netExtractionUsd,
        potentialNetLabel:'Potential net extraction after surrendered collateral, before unverified exit costs',
        coverage:before.metrics.coverage, dexBidDepthUsd:dexModel.metrics.bidDepthUsd } },
    recommendations:rec.actions,
    safeguardTests:[safeguardRerun({ name:'Recommended safeguards, same market',
      change:rec.actions.join(' '), scenario:`Oracle inflated ${before.scenario.targetMultiple}x, same observed market`,
      assumptions:before.confidence.assumptions,
      before:{ verdict:before.verdict, grossExtractionUsd:before.metrics.effectiveBorrow,
        potentialNetExtractionUsd:before.metrics.netExtractionUsd, coverage:before.metrics.coverage },
      after:{ verdict:after.verdict, grossExtractionUsd:after.metrics.effectiveBorrow,
        potentialNetExtractionUsd:after.metrics.netExtractionUsd, coverage:after.metrics.coverage },
      verdict:(v:any)=>v.verdict })],
    sources:['Horizon Testnet /order_book','Horizon Testnet /trades','User-supplied configuration (labelled)'],
    reproduction:{ endpoint:'POST /api/generic', request:input,
      steps:['POST the same configuration to /api/generic.','Compare order book/trades with Horizon Testnet.'] },
    supportReached:'independently verifiable' });
  return enrichHunt({ kind: 'generic', investigation, marketSnapshot: market, issuerFlags: input.assetIssuer ? await issuerFlags(input.assetIssuer,'testnet').catch(()=>null) : null, mode: 'generic', fetchedAt: new Date().toISOString(),
    network: 'Stellar Testnet', protocol: input.protocol.trim(), pool: input.pool.trim(),
    asset: { code: input.assetCode, issuer: input.assetIssuer || null },
    quoteAsset: quote,
    sourceLabel: `User-supplied configuration assessed against live Horizon ${input.assetCode}/${quote.code} order book and trailing 300s trades. ${input.protocol.trim()} has no live Vigil adapter yet; configuration values are as supplied by the user, market liquidity is observed live. AMM liquidity excluded.`,
    observed: { bestBid: bids[0] ?? null, bestAsk: asks[0] ?? null, bidLevels: bids.length, askLevels: asks.length,
      latestTradeTs: recs[0]?.ledger_close_time ?? null, windowTrades: win.length, windowVolume,
      oraclePriceSource: input.oraclePrice ? 'user-supplied oracle price' : 'best executable bid (Horizon) used as oracle price proxy, labelled',
      sources: ['Horizon /order_book', 'Horizon /trades'] },
    config, before, recommendations: rec.actions, after,
    focus: { pool: input.pool.trim(), poolId: null, statusLabel: 'User-supplied configuration', cFactor: input.cFactor, supplyCap: input.cap, oraclePrice },
    headline: { costToMoveOracleUsd: before.metrics.sustainingCost, borrowableAtInflatedPriceUsd: before.metrics.effectiveBorrow,
      netExtractionUsd: before.metrics.netExtractionUsd, askClearingCostUsd: before.metrics.askClearing.costUsd,
      availableBorrowingLiquidityUsd: input.poolBorrowableUsd ?? null, honestBorrowUsd: before.metrics.honestBorrow,
      attackerProfitUsd: before.metrics.attackerProfit,
      reading: 'Simulated consequence under stated assumptions. Potential net extraction is after surrendered collateral, before unverified exit costs. Configuration user-supplied; liquidity observed live on Horizon.' } });
}
