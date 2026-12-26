// Shared investigation contract (handover 26 Dec 2026).
// Every target — lending, AMM, issuer, DEX, unknown — flows through the same
// pipeline: Target → Network → Discovery → Identification → Adapter →
// Observations → Findings → EconomicModel → Recommendations →
// SafeguardTests → Evidence → Verification. Support levels are explicit and
// cumulative; a level is claimed only when its stage actually ran. Workspace
// sections adapt per kind: an AMM or issuer investigation never carries
// Blend/lending fields. Pure and deterministic: adapters supply observations.
import { createHash } from 'crypto';

export const INVESTIGATION_SCHEMA = 'vigil-investigation/1';
export const METHODOLOGY_VERSION = 'vigil-methodology/2 (shared contract, 26 Dec 2026)';
export const SUPPORT_LEVELS = ['discovered', 'identified', 'classified', 'supported',
  'investigated', 'economically evaluated', 'safeguard tested', 'independently verifiable'] as const;
export type SupportLevel = typeof SUPPORT_LEVELS[number];
export type TargetKind = 'lending' | 'amm' | 'issuer' | 'dex' | 'unknown' | 'protocol';
export interface NetworkIdentity { id: 'testnet' | 'mainnet'; label: string; historical: boolean;
  note: string }
export const TESTNET: NetworkIdentity = { id: 'testnet', label: 'Stellar Testnet', historical: false,
  note: 'Operating network. All live investigation data is read from Stellar Testnet.' };
export const MAINNET_HISTORICAL: NetworkIdentity = { id: 'mainnet', label: 'Stellar Mainnet (historical specimen)',
  historical: true,
  note: 'Historical regression specimen only. Never substituted for Testnet data and never presented as live Testnet evidence.' };

// Fail closed: data read on one network must never be served as another.
export function assertNetwork(expected: NetworkIdentity, actualId: string, what: string) {
  if (actualId !== expected.id)
    throw new Error(`Network mismatch for ${what}: expected ${expected.id}, data is ${actualId}. Refusing to substitute.`);
  return true;
}

export interface Finding { id: string; severity: 'critical'|'high'|'medium'|'low'|'info';
  status: 'triggered'|'clear'|'unknown'; title: string; evidence: string;
  invalidation: string; recommendation: string }
export interface SafeguardTest { name: string; change: string; scenario: string;
  assumptionsPreserved: string[]; before: Record<string, any>; after: Record<string, any>;
  verdictBefore: string; verdictAfter: string; rerun: string;
  state: { proposed: boolean; simulated: boolean; observedOnChain: boolean;
    sameScenarioRerun: boolean; independentlyVerified: boolean; meaning: string } }

const round = (n: number, dp = 6) => isFinite(n) ? +n.toFixed(dp) : null;

// ---------- Economic models (kind-specific, no borrowed fields) ----------

// Lending: oracle-inflation capacity model. Exit liquidity is an explicit
// input; when unknown it is reported unknown, never assumed deep or zero.
export function lendingEconomicModel(input: {
  collateralAsset: string; supplyCap: number; collateralFactor: number;
  liquidationFactor: number; oraclePrice: number | null; borrowableUsd: number | null;
  poolStatusLabel?: string; oracleMaxDeviationPct?: number | null;
  exitDepthUsd?: number | null; targetMultiple?: number }) {
  const T = input.targetMultiple ?? 10;
  const P = input.oraclePrice;
  const assumptions = [
    `Oracle price inflated ${T}x in the scenario; collateral supplied only as needed, then defaulted and surrendered at market value.`,
    'Gross extraction capped by borrowable liquidity where read; borrowed-asset exit costs are unverified and excluded.',
    input.exitDepthUsd == null
      ? 'Executable exit depth for the collateral was not read on this network; liquidation coverage is unknown, not assumed.'
      : 'Executable exit depth read live; bids/reserves can be withdrawn.',
    'Manipulation cost is not modelled without a read oracle mechanism/window; capacity exposure is reported, not attacker profit.'];
  if (P == null || !(P > 0) || !(input.supplyCap > 0))
    return { kind: 'lending' as const, evaluated: false, assumptions,
      reason: 'Oracle price or supply cap unread; economic evaluation not fabricated.',
      metrics: {} as Record<string, any> };
  const rawHonestCapacityUsd = input.supplyCap * P * input.collateralFactor * input.liquidationFactor;
  const effectivelyUncapped = input.supplyCap > 1e12
    || (input.borrowableUsd != null && rawHonestCapacityUsd > input.borrowableUsd * 100);
  // Honest borrowing is also bounded by borrowable liquidity; an uncapped
  // supply cap must not produce astronomical capacity figures.
  const honestCapacityUsd = input.borrowableUsd == null ? rawHonestCapacityUsd
    : Math.min(rawHonestCapacityUsd, input.borrowableUsd);
  const inflatedCapacityUsd = rawHonestCapacityUsd * T;
  const grossExtractionUsd = input.borrowableUsd == null ? inflatedCapacityUsd
    : Math.min(inflatedCapacityUsd, input.borrowableUsd);
  const collateralUnitsNeeded = Math.min(input.supplyCap,
    grossExtractionUsd / (P * T * input.collateralFactor * input.liquidationFactor || Infinity));
  const surrenderedUsd = collateralUnitsNeeded * P;
  const potentialNetExtractionUsd = grossExtractionUsd - surrenderedUsd;
  const coverage = input.exitDepthUsd != null && honestCapacityUsd > 0
    ? input.exitDepthUsd / honestCapacityUsd : null;
  const guardWindows = input.oracleMaxDeviationPct != null && input.oracleMaxDeviationPct > 0
    && input.oracleMaxDeviationPct < 100
    ? Math.ceil(Math.log(T) / Math.log(1 + input.oracleMaxDeviationPct / 100)) : null;
  return { kind: 'lending' as const, evaluated: true, assumptions,
    scenario: `Oracle price for ${input.collateralAsset} inflated ${T}x against the current configuration`,
    metrics: { collateralAsset: input.collateralAsset, oraclePrice: P, supplyCap: input.supplyCap,
      collateralFactor: input.collateralFactor, liquidationFactor: input.liquidationFactor,
      supplyCapEffectivelyUncapped: effectivelyUncapped,
      honestCapacityUsd: round(honestCapacityUsd, 2),
      inflatedCapacityUsd: effectivelyUncapped ? null : round(inflatedCapacityUsd, 2),
      inflatedCapacityLabel: effectivelyUncapped
        ? 'Supply cap is effectively uncapped; inflated capacity is bounded only by borrowable liquidity' : null,
      borrowableUsd: input.borrowableUsd, grossExtractionUsd: round(grossExtractionUsd, 2),
      collateralUnitsNeeded: round(collateralUnitsNeeded, 4),
      surrenderedCollateralUsd: round(surrenderedUsd, 2),
      potentialNetExtractionUsd: round(potentialNetExtractionUsd, 2),
      potentialNetLabel: 'Potential net extraction after surrendered collateral, before unverified exit costs',
      exitDepthUsd: input.exitDepthUsd ?? null, liquidationCoverage: coverage == null ? null : round(coverage, 3),
      oracleMaxDeviationPct: input.oracleMaxDeviationPct ?? null,
      guardWindowsToTarget: guardWindows, poolStatusLabel: input.poolStatusLabel ?? null } };
}

// AMM: constant-product model in reserve units (decimals cancel for impact).
export function ammEconomicModel(input: { reserveA: number; reserveB: number;
  assetA: string; assetB: string; feeBp?: number | null;
  lpTop1Pct?: number | null; lpTop3Pct?: number | null; poolType?: string }) {
  const { reserveA: x, reserveB: y } = input;
  const fee = (input.feeBp ?? 30) / 10000;
  const assumptions = [
    `Constant-product model with fee ${input.feeBp ?? 30}bp${input.feeBp == null ? ' (assumed; fee not read for this pool type)' : ' (read live)'}.`,
    'Trade sizes are fractions of reserve A; price impact is unitless and does not need reserve decimals or USD prices.',
    (input.poolType||'').includes('concentrat')
      ? 'Concentrated-liquidity pool: constant-product figures are an approximation at current reserves only; tick/range depth is not read, so impact beyond the active range is unknown and labelled, with 50%/25% effective-depth stress below.'
      : 'Constant-product pool type: model matches pool mathematics at current reserves (fee as labelled).',
    'LP withdrawal stress removes the top holder share of both reserves pro-rata.'];
  if (!(x > 0) || !(y > 0))
    return { kind: 'amm' as const, evaluated: false, assumptions,
      reason: 'A reserve side is zero or unread; the pool cannot quote a two-sided price.',
      metrics: { reserveA: x, reserveB: y } as Record<string, any> };
  const spot = y / x; // B per A, reserve units
  const impact = (frac: number) => {
    const dx = x * frac, eff = dx * (1 - fee);
    const out = y * eff / (x + eff);
    const execPrice = out / dx;
    return { tradeFractionOfReserveA: frac, inputA: round(dx, 4), outputB: round(out, 4),
      executionPriceBperA: round(execPrice, 8), priceImpactPct: round((1 - execPrice / spot) * 100, 3) };
  };
  // Input of A needed to move spot price 2x (ignoring fee): x*(sqrt2-1) each side symmetry.
  const drainToDoublePriceA = x * (Math.SQRT2 - 1);
  const top1 = input.lpTop1Pct ?? null;
  const afterTopWithdrawal = top1 == null ? null : {
    reserveA: round(x * (1 - top1 / 100), 4), reserveB: round(y * (1 - top1 / 100), 4),
    impactAt1PctOfOriginalReserve: (() => { const xr = x * (1 - top1 / 100), yr = y * (1 - top1 / 100);
      if (!(xr > 0)) return null; const dx = x * 0.01, eff = dx * (1 - fee);
      const out = yr * eff / (xr + eff); return round((1 - (out / dx) / spot) * 100, 3); })() };
  return { kind: 'amm' as const, evaluated: true, assumptions,
    scenario: `Sell fractions of reserve A (${input.assetA}) into the pool at current reserves`,
    metrics: { assetA: input.assetA, assetB: input.assetB, reserveA: x, reserveB: y,
      spotPriceBperA: round(spot, 8), feeBp: input.feeBp ?? 30, feeRead: input.feeBp != null,
      poolType: input.poolType ?? 'constant-product',
      trades: [0.001, 0.01, 0.05, 0.1].map(impact),
      inputToDoubleSpotPriceA: round(drainToDoublePriceA, 4),
      inputToDoubleSpotPricePctOfReserveA: round((Math.SQRT2 - 1) * 100, 2),
      lpTop1Pct: top1, lpTop3Pct: input.lpTop3Pct ?? null, afterTopLpWithdrawal: afterTopWithdrawal,
      modelApplicability: (input.poolType||'').includes('concentrat')
        ? 'approximation — concentrated liquidity, active-range depth unknown'
        : 'constant-product mathematics applies',
      effectiveDepthStress: [0.5,0.25].map(f=>{ const xr=x*f, yr=y*f, dx=x*0.01, eff=dx*(1-fee);
        const out=yr*eff/(xr+eff); return { effectiveDepthFraction:f,
          impactAt1PctOfFullReserveA: round((1-(out/dx)/spot)*100,3) }; }) } };
}

// Issuer: control exposure — how much issued supply the issuer can still
// freeze/claw back/mint, and who can sign. No lending/AMM fields.
export function issuerEconomicModel(input: { flags: { authRequired?: boolean;
    authRevocable?: boolean; authImmutable?: boolean; authClawbackEnabled?: boolean };
  assets: { code: string; amount: number; accounts: number }[];
  signerCount: number; thresholds?: Record<string, number> | null; dependencies?: Record<string, any> }) {
  const f = input.flags;
  const totalSupply = input.assets.reduce((s, a) => s + (a.amount || 0), 0);
  const freezable = f.authRevocable && !f.authImmutable ? totalSupply : 0;
  const clawbackable = f.authClawbackEnabled && !f.authImmutable ? totalSupply : 0;
  const assumptions = [
    'Freeze exposure counts all issued supply while auth_revocable is set and auth_immutable is not; per-holder balances are not enumerated here.',
    'Clawback exposure counts all issued supply while clawback is enabled and not immutable.',
    'Minting remains possible unless auth_immutable is set; supply figures are Horizon asset aggregates at read time.'];
  return { kind: 'issuer' as const, evaluated: true, assumptions,
    scenario: 'Issuer exercises retained controls (freeze / clawback / further mint) over issued supply',
    metrics: { issuedAssets: input.assets, totalIssuedSupply: round(totalSupply, 7),
      supplySubjectToFreeze: round(freezable, 7),
      supplySubjectToFreezePct: totalSupply > 0 ? round(freezable / totalSupply * 100, 2) : null,
      supplySubjectToClawback: round(clawbackable, 7),
      supplySubjectToClawbackPct: totalSupply > 0 ? round(clawbackable / totalSupply * 100, 2) : null,
      canMintMore: !f.authImmutable, authRequired: !!f.authRequired,
      authRevocable: !!f.authRevocable, authImmutable: !!f.authImmutable,
      authClawbackEnabled: !!f.authClawbackEnabled,
      signerCount: input.signerCount, thresholds: input.thresholds ?? null, dependencies: input.dependencies ?? null } };
}

// DEX order book: executable depth model.
export function dexEconomicModel(input: { bids: { price: number; amount: number }[];
  asks: { price: number; amount: number }[]; referencePrice: number | null }) {
  const depth = (levels: { price: number; amount: number }[]) =>
    levels.reduce((s, l) => s + l.price * l.amount, 0);
  const bidDepthUsd = depth(input.bids), askDepthUsd = depth(input.asks);
  const top3 = [...input.bids].sort((a, b) => b.price * b.amount - a.price * a.amount)
    .slice(0, 3).reduce((s, l) => s + l.price * l.amount, 0);
  return { kind: 'dex' as const, evaluated: true,
    assumptions: ['Depth walks observed order-book levels only; levels can be withdrawn.',
      'AMM depth is assessed separately and not merged into order-book depth.'],
    scenario: 'Sell into observed bids / buy through observed asks at current book',
    metrics: { bidLevels: input.bids.length, askLevels: input.asks.length,
      bestBid: input.bids[0]?.price ?? null, bestAsk: input.asks[0]?.price ?? null,
      bidDepthUsd: round(bidDepthUsd, 2), askDepthUsd: round(askDepthUsd, 2),
      top3BidSharePct: bidDepthUsd > 0 ? round(top3 / bidDepthUsd * 100, 2) : null,
      referencePrice: input.referencePrice } };
}

// ---------- Safeguard rerun: same scenario, preserved assumptions ----------
export function safeguardRerun<T extends Record<string, any>>(input: {
  name: string; change: string; scenario: string; assumptions: string[];
  before: T; after: T; verdict: (m: T) => string }): SafeguardTest {
  // Assumptions are frozen copies shared by both runs; only the safeguard
  // change differs. The hash lets a verifier confirm preservation.
  const preserved = [...input.assumptions];
  return { name: input.name, change: input.change, scenario: input.scenario,
    assumptionsPreserved: preserved,
    before: input.before, after: input.after,
    verdictBefore: input.verdict(input.before), verdictAfter: input.verdict(input.after),
    state: { proposed: true, simulated: true, observedOnChain: false,
      sameScenarioRerun: true, independentlyVerified: false,
      meaning: 'Proposed and simulated in a same-scenario model rerun. Not observed on-chain and not independently verified; a report hash proves integrity, not that the safeguard was applied.' },
    rerun: `Same scenario and assumptions rerun with only this change: ${input.change}. ` +
      `Assumptions hash ${createHash('sha256').update(preserved.join('\n')).digest('hex').slice(0, 16)}.` };
}

// ---------- Workspace sections per kind (protocol-neutral) ----------
export function workspaceSections(kind: TargetKind): string[] {
  switch (kind) {
    case 'lending': return ['Pool configuration', 'Reserves and factors', 'Oracle and deviation guard',
      'Borrowable liquidity', 'Oracle-inflation capacity', 'Safeguard rerun', 'Evidence'];
    case 'amm': return ['Reserves', 'Spot price and price impact', 'LP concentration',
      'Withdrawal stress', 'Safeguard rerun', 'Evidence'];
    case 'issuer': return ['Issuer controls', 'Issued assets and supply', 'Freeze/clawback exposure',
      'Signers and thresholds', 'Safeguard rerun', 'Evidence'];
    case 'dex': return ['Order book depth', 'Concentration', 'Executable exit', 'Evidence'];
    case 'protocol': return ['Discovery coverage', 'Pools found', 'Adapter coverage', 'Evidence'];
    default: return ['Contract identity', 'Classification', 'What cannot be read', 'Evidence'];
  }
}

// ---------- Build the shared contract ----------
export interface InvestigationInput {
  target: { query: string; id: string; label: string; kind: TargetKind };
  network: NetworkIdentity;
  discovery: { method: string; coverage: string; complete: boolean | null };
  identification: { classification: string; basis: string };
  adapter: { id: string; version: string; reads: string[]; limits: string[] };
  observations: Record<string, any>;
  findings: Finding[];
  economicModel: { kind: string; evaluated: boolean; assumptions: string[];
    scenario?: string; reason?: string; metrics: Record<string, any> } | null;
  recommendations: string[];
  safeguardTests: SafeguardTest[];
  sources: string[];
  reproduction: { endpoint: string; request: any; steps: string[] };
  supportReached: SupportLevel; // highest honestly reached
  fetchedAt?: string;
}
export function buildInvestigation(i: InvestigationInput) {
  const idx = SUPPORT_LEVELS.indexOf(i.supportReached);
  const achieved = SUPPORT_LEVELS.slice(0, idx + 1);
  const notAchieved = SUPPORT_LEVELS.slice(idx + 1);
  const fetchedAt = i.fetchedAt || new Date().toISOString();
  const body = {
    schema: INVESTIGATION_SCHEMA,
    target: i.target,
    network: i.network,
    discovery: i.discovery,
    identification: i.identification,
    adapter: i.adapter,
    observations: i.observations,
    findings: i.findings,
    economicModel: i.economicModel,
    recommendations: i.recommendations,
    safeguardTests: i.safeguardTests,
    workspace: { kind: i.target.kind, sections: workspaceSections(i.target.kind) },
    support: { level: i.supportReached, achieved, notAchieved,
      meaning: `Support reached "${i.supportReached}". Levels not reached are listed, never implied: ${notAchieved.join(', ') || 'none'}.` },
    evidence: { fetchedAt, sources: i.sources, methodology: METHODOLOGY_VERSION,
      adapterVersion: i.adapter.version, network: i.network.label },
    verification: { reproduction: i.reproduction,
      integrityClaim: 'The SHA-256 report hash proves this report was not altered after recording. It does not prove the findings are true, complete, or that the target is safe.',
      findingsClaim: 'Findings rest on the listed sources and assumptions at the stated timestamp; re-running the reproduction steps on fresh data may change them.' },
  };
  return body;
}

// Report envelope: uniform provenance on every report.
export function reportEnvelope(investigation: any, hash: string) {
  return { network: investigation.network, adapter: investigation.adapter.id,
    adapterVersion: investigation.adapter.version, timestamp: investigation.evidence.fetchedAt,
    sources: investigation.evidence.sources, assumptions: investigation.economicModel?.assumptions || [],
    methodology: investigation.evidence.methodology,
    reproduction: investigation.verification.reproduction,
    reportHashSha256: hash,
    integrityClaim: investigation.verification.integrityClaim };
}

// ---------- Monitoring: material change → re-investigation ----------
export interface MaterialChange { material: boolean; triggers: string[];
  explanation: string; reInvestigationRequired: boolean }
export function materialChange(prev: Record<string, any> | null,
  next: Record<string, any>, watched: { field: string; label: string;
    relThreshold?: number; absThreshold?: number }[]): MaterialChange {
  if (!prev) return { material: false, triggers: [],
    explanation: 'Baseline established; no previous snapshot to compare. Monitoring starts from here.',
    reInvestigationRequired: false };
  const triggers: string[] = [];
  for (const w of watched) {
    const a = prev[w.field], b = next[w.field];
    if (a == null || b == null || a === b) continue;
    if (typeof a === 'number' && typeof b === 'number') {
      const rel = a !== 0 ? Math.abs(b - a) / Math.abs(a) : Infinity;
      if ((w.relThreshold != null && rel >= w.relThreshold)
        || (w.absThreshold != null && Math.abs(b - a) >= w.absThreshold))
        triggers.push(`${w.label}: ${a} → ${b}`);
    } else triggers.push(`${w.label}: ${a} → ${b}`);
  }
  return { material: triggers.length > 0, triggers,
    explanation: triggers.length
      ? `Material change (${triggers.join('; ')}). The previous investigation no longer describes this target, so Vigil re-investigates from fresh data before clearance or flagging.`
      : 'No material change beyond thresholds; previous investigation still describes this target.',
    reInvestigationRequired: triggers.length > 0 };
}
export const WATCHED_FIELDS: Record<string, { field: string; label: string;
  relThreshold?: number; absThreshold?: number }[]> = {
  lending: [{ field: 'statusLabel', label: 'Pool status' }, { field: 'cap', label: 'Supply cap', relThreshold: 0.1 },
    { field: 'cFactor', label: 'Collateral factor', absThreshold: 0.05 },
    { field: 'oraclePrice', label: 'Oracle price', relThreshold: 0.1 },
    { field: 'admin', label: 'Admin' }, { field: 'wasmHash', label: 'Wasm hash' },
    { field: 'maxDevPct', label: 'Oracle max_dev' }, { field: 'verdict', label: 'Verdict' }],
  amm: [{ field: 'lpTop1Pct', label: 'Top LP share %', absThreshold: 10 },
    { field: 'totalShares', label: 'Total LP shares' }, { field: 'admin', label: 'Admin' },
    { field: 'wasmHash', label: 'Wasm hash' }],
  issuer: [{ field: 'statusLabel', label: 'Issuer flags' }, { field: 'admin', label: 'Issuer account' }],
  protocol: [{ field: 'poolCount', label: 'Pool count' }],
  unknown: [{ field: 'admin', label: 'Admin' }, { field: 'wasmHash', label: 'Wasm hash' },
    { field: 'statusLabel', label: 'Classification' }],
};

// AMM investigation assembled from adapter observations (Soroswap, Aquarius,
// classic). Safeguard: deepen reserves 2x (or cap top-LP withdrawal share),
// rerun the identical 1%-of-reserve trade.
export function ammInvestigation(input: { query: string; id: string; label: string;
  adapterId: string; adapterVersion: string; discoveryMethod: string; coverage: string;
  complete: boolean | null; classification: string; assetA: string; assetB: string;
  reserveA: number; reserveB: number; feeBp?: number | null; lpTop1Pct?: number | null;
  lpTop3Pct?: number | null; concentrationLabel?: string; poolType?: string;
  observations: Record<string, any>; sources: string[]; limits: string[] }) {
  const model = ammEconomicModel(input);
  const m: any = model.metrics;
  const impact1 = model.evaluated ? m.trades[1].priceImpactPct : null;
  const findings: Finding[] = [
    { id: 'amm-price-impact', severity: impact1 == null ? 'medium' : impact1 > 5 ? 'high' : impact1 > 1 ? 'medium' : 'low',
      status: impact1 == null ? 'unknown' : impact1 > 1 ? 'triggered' : 'clear',
      title: 'Price impact at 1% of reserve A',
      evidence: impact1 == null ? (model.reason || 'Reserves unread.')
        : `Selling 1% of reserve A moves execution price ${impact1}% from spot; 10% moves ${m.trades[3].priceImpactPct}%. Input to double spot price: ${m.inputToDoubleSpotPriceA} units A (${m.inputToDoubleSpotPricePctOfReserveA}% of reserve A).`,
      invalidation: 'Deeper reserves sustained at the same trade size clear this.',
      recommendation: 'Size trades/withdrawals to reserve depth; deepen both reserves before relying on pool price.' },
    { id: 'amm-lp-concentration', severity: 'high',
      status: input.lpTop1Pct == null ? 'unknown' : input.lpTop1Pct > 50 ? 'triggered' : 'clear',
      title: 'LP concentration / withdrawal power',
      evidence: input.lpTop1Pct == null
        ? `Holder concentration not complete: ${input.concentrationLabel || 'unavailable'}. Unknown, not clear.`
        : `Top LP holder ${input.lpTop1Pct}%, top 3 ${input.lpTop3Pct ?? '—'}%. ${input.concentrationLabel || ''} Top-holder withdrawal leaves reserves ${m.afterTopLpWithdrawal?.reserveA} / ${m.afterTopLpWithdrawal?.reserveB} and 1%-trade impact ${m.afterTopLpWithdrawal?.impactAt1PctOfOriginalReserve}%.`,
      invalidation: 'Verified holder spread (sum == supply) with no dominant holder clears this.',
      recommendation: 'Stress depth excluding the top LP before accepting this pool as exit liquidity.' },
    { id: 'amm-reserve-balance', severity: 'medium',
      status: model.evaluated ? 'clear' : 'triggered', title: 'Two-sided reserves',
      evidence: model.evaluated ? `Reserves ${input.reserveA} ${input.assetA} / ${input.reserveB} ${input.assetB} (reserve units).`
        : (model.reason || 'Reserve side empty.'),
      invalidation: 'Both reserves funded and sustained clears this.',
      recommendation: 'Do not quote or route through a one-sided pool.' }];
  const safeguardTests: SafeguardTest[] = model.evaluated ? [safeguardRerun({
    name: 'Deepen reserves 2x, same trade',
    change: 'Both reserves doubled (new LP depth), fee and trade size unchanged',
    scenario: model.scenario!, assumptions: model.assumptions,
    before: { reserveA: input.reserveA, reserveB: input.reserveB,
      impactAt1PctTrade: m.trades[1].priceImpactPct, impactAt10PctTrade: m.trades[3].priceImpactPct },
    after: (() => { const d: any = ammEconomicModel({ ...input,
        reserveA: input.reserveA * 2, reserveB: input.reserveB * 2 }).metrics;
      // Same absolute trade = 0.5% of doubled reserve A.
      const half: any = ammEconomicModel({ ...input, reserveA: input.reserveA * 2, reserveB: input.reserveB * 2 });
      return { reserveA: input.reserveA * 2, reserveB: input.reserveB * 2,
        impactAtSameAbsoluteTrade: half.metrics.trades[0].priceImpactPct != null
          ? +((() => { const x = input.reserveA * 2, y = input.reserveB * 2;
              const fee = (input.feeBp ?? 30) / 10000, dx = input.reserveA * 0.01, eff = dx * (1 - fee);
              const out = y * eff / (x + eff); return (1 - (out / dx) / (y / x)) * 100; })()).toFixed(3) : null,
        impactAt10PctTrade: d.trades[3].priceImpactPct }; })(),
    verdict: (v: any) => (v.impactAtSameAbsoluteTrade ?? v.impactAt1PctTrade) > 1
      ? 'FLAGGED: impact above 1% at the tested trade size' : 'CLEAR at the tested trade size (not a safety claim)',
  })] : [];
  return buildInvestigation({
    target: { query: input.query, id: input.id, label: input.label, kind: 'amm' },
    network: TESTNET,
    discovery: { method: input.discoveryMethod, coverage: input.coverage, complete: input.complete },
    identification: { classification: input.classification,
      basis: 'Adapter-specific on-chain reads on Stellar Testnet (see sources).' },
    adapter: { id: input.adapterId, version: input.adapterVersion,
      reads: ['Reserves', 'LP supply/shares', 'LP holder concentration where enumerable'],
      limits: input.limits },
    observations: input.observations, findings, economicModel: model,
    recommendations: findings.filter(f => f.status !== 'clear').map(f => f.recommendation),
    safeguardTests, sources: input.sources,
    reproduction: { endpoint: 'POST /api/investigate', request: { query: input.id },
      steps: ['POST the pool/pair address to /api/investigate on Stellar Testnet.',
        'Compare reserves, LP concentration and price-impact table with the sources listed.',
        'Rerun the safeguard test: same trade, doubled reserves.'] },
    supportReached: model.evaluated ? 'independently verifiable' : 'investigated' });
}
