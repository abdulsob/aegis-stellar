// Blend lending investigation on Stellar Testnet (PR#2 reconciliation:
// testnet reads incl. oracle price + max_dev, no Mainnet substitution —
// plus the economic model and safeguard rerun PR#2 left read-only).
import { PoolV2 } from '@blend-capital/blend-sdk';
import { Networks } from '@stellar/stellar-sdk';
import { readOracleConfig, maxDevForAsset, TESTNET_RPC } from './contract';
import { buildInvestigation, lendingEconomicModel, safeguardRerun, TESTNET,
  assertNetwork, type Finding } from './investigation';
import { ADAPTER_VERSIONS } from './adapters';
import { enrichHunt } from './bughunt';
import { TESTNET as DEPLOYMENTS } from './protocols';

const STATUS: Record<number, string> = { 0: 'Admin Active', 1: 'Active', 2: 'Admin On Ice',
  3: 'On Ice', 4: 'Admin Frozen', 5: 'Frozen', 6: 'Setup' };
export const BLEND_TESTNET_REFERENCE = DEPLOYMENTS.blend.referencePool;

export async function readBlendTestnetPool(id: string) {
  assertNetwork(TESTNET, 'testnet', 'Blend pool read');
  const p: any = await PoolV2.load({ passphrase: Networks.TESTNET, rpc: TESTNET_RPC } as any, id);
  const oracle = p.metadata.oracle ? await p.loadOracle().catch(() => null) : null;
  const oracleConfig = p.metadata.oracle
    ? await readOracleConfig(p.metadata.oracle, { rpcUrl: TESTNET_RPC,
        bridgeAssetIds: [...p.reserves.keys()] }).catch(() => null) : null;
  const reserves = [...p.reserves.entries()].map(([assetId, r]: any) => {
    const px = oracle?.prices?.get ? oracle.prices.get(assetId) : oracle?.prices?.[assetId];
    const maxDev = maxDevForAsset(oracleConfig, assetId);
    const price = px == null ? null : Number(px.price ?? px) / 10 ** (oracle?.decimals ?? 7);
    const supplied = Number(BigInt(r.data.bSupply) * BigInt(r.data.bRate) / 1000000000000n) / 10 ** r.config.decimals;
    const borrowed = Number(BigInt(r.data.dSupply) * BigInt(r.data.dRate) / 1000000000000n) / 10 ** r.config.decimals;
    const maxUtil = Number(r.config.max_util) / 1e7;
    const cashUsd = price == null ? null : Math.max(0, (supplied - borrowed) * price);
    const utilCapUsd = price == null ? null : Math.max(0, (maxUtil * supplied - borrowed) * price);
    return { assetId, decimals: r.config.decimals,
      supplyCap: Number(BigInt(r.config.supply_cap)) / 10 ** r.config.decimals,
      collateralFactor: Number(r.config.c_factor) / 1e7,
      liquidationFactor: Number(r.config.l_factor) / 1e7,
      maxUtilisation: maxUtil, oraclePrice: price,
      oracleMaxDeviationPct: maxDev?.maxDevPct ?? null,
      oracleGuardDisabled: maxDev?.guardDisabled ?? null,
      supplied, borrowed, cashUsd, utilCapUsd,
      availableBorrowUsd: cashUsd == null || utilCapUsd == null ? null : Math.min(cashUsd, utilCapUsd) };
  });
  return { id, network: 'Stellar Testnet', protocol: 'Blend', name: p.metadata.name,
    status: p.metadata.status, statusLabel: STATUS[p.metadata.status] || String(p.metadata.status),
    oracle: p.metadata.oracle, oracleConfig, admin: p.metadata.admin,
    backstop: p.metadata.backstop, wasmHash: p.metadata.wasmHash, reserves,
    evidence: { source: 'Blend SDK PoolV2.load + loadOracle and oracle instance storage via Soroban Testnet RPC',
      fetchedAt: new Date().toISOString() } };
}

export async function investigateBlendTestnetPool(id: string, query = id) {
  const pool = await readBlendTestnetPool(id);
  // Focus: collateral-enabled reserve with the largest cap value; borrowable
  // from the deepest borrowable reserve. All read live, none hardcoded.
  const collateral = [...pool.reserves].filter(r => r.collateralFactor > 0 && r.oraclePrice)
    .sort((a, b) => (b.supplied * (b.oraclePrice || 0)) - (a.supplied * (a.oraclePrice || 0)))[0]
    || [...pool.reserves].sort((a, b) => b.supplyCap - a.supplyCap)[0];
  const borrowableUsd = pool.reserves.reduce((s, r) => s + (r.availableBorrowUsd || 0), 0) || null;
  const model = collateral ? lendingEconomicModel({
    collateralAsset: collateral.assetId, supplyCap: collateral.supplyCap,
    collateralFactor: collateral.collateralFactor || 0.8,
    liquidationFactor: collateral.liquidationFactor || 0.95,
    oraclePrice: collateral.oraclePrice, borrowableUsd,
    poolStatusLabel: pool.statusLabel,
    oracleMaxDeviationPct: collateral.oracleMaxDeviationPct,
    exitDepthUsd: null }) : null;
  const m: any = model?.metrics || {};
  const frozen = pool.status >= 4;
  const findings: Finding[] = [
    { id: 'blend-oracle-capacity', severity: 'high',
      status: !model?.evaluated ? 'unknown'
        : (m.potentialNetExtractionUsd > 0 && (m.supplyCapEffectivelyUncapped
          || m.grossExtractionUsd > m.honestCapacityUsd * 2)) ? 'triggered' : 'clear',
      title: 'Oracle-inflation borrowing capacity',
      evidence: !model?.evaluated ? (model?.reason || 'No collateral reserve read.')
        : `Honest capacity $${Number(m.honestCapacityUsd).toLocaleString('en-GB')}${m.supplyCapEffectivelyUncapped ? ' (supply cap effectively uncapped; capacity bounded only by borrowable liquidity)' : ''}; at 10x oracle price gross extraction $${Number(m.grossExtractionUsd).toLocaleString('en-GB')} (borrowable ${m.borrowableUsd == null ? 'unread' : '$' + Number(m.borrowableUsd).toLocaleString('en-GB')}), potential net extraction $${Number(m.potentialNetExtractionUsd).toLocaleString('en-GB')} after surrendered collateral, before unverified exit costs. Pool status: ${pool.statusLabel}${frozen ? ' — borrowing unavailable today; this is a conditional configuration exposure if borrowing resumes, not an active exploit claim' : ''}.`,
      invalidation: 'Reference-anchored oracle guard plus cap sized to verified exit depth clears this.',
      recommendation: 'Anchor deviation guard to an independent reference; size supply cap to verified executable exit depth before enabling/resuming borrowing.' },
    { id: 'blend-oracle-guard', severity: 'high',
      status: collateral?.oracleGuardDisabled ? 'triggered'
        : collateral?.oracleMaxDeviationPct == null ? 'unknown' : 'triggered',
      title: 'Deviation guard can be walked up window by window',
      evidence: collateral?.oracleMaxDeviationPct == null
        ? 'Per-asset max_dev not read for the focus reserve; guard behaviour unknown, not assumed.'
        : `Live max_dev ${collateral.oracleMaxDeviationPct}%${collateral.oracleGuardDisabled ? ' (guard DISABLED)' : ''}; a previous-round guard delays a 10x move by ~${m.guardWindowsToTarget ?? '—'} windows, it does not block it.`,
      invalidation: 'Reference-anchored guard with live max_dev read clears this.',
      recommendation: 'Publish per-asset max_dev; anchor to independent reference price.' },
    { id: 'blend-exit-depth', severity: 'medium', status: 'unknown',
      title: 'Executable exit depth on Testnet unknown',
      evidence: 'Collateral exit depth (DEX/AMM) was not read for this Testnet pool; liquidation coverage is unknown, never assumed deep or zero.',
      invalidation: 'Reading executable exit depth for the collateral asset clears this.',
      recommendation: 'Verify exit depth before treating capacity as safely liquidatable.' },
    { id: 'blend-admin', severity: 'medium', status: pool.admin ? 'triggered' : 'unknown',
      title: 'Pool admin authority',
      evidence: `Admin ${pool.admin || 'unread'}, status ${pool.statusLabel}, wasm ${String(pool.wasmHash || 'unread').slice(0, 16)}…. Admin can change configuration/status under the same address.`,
      invalidation: 'Governed/multisig admin with monitored wasm and status clears this.',
      recommendation: 'Monitor admin, wasm hash and status; re-investigate on any change.' }];
  const safeguardTests = model?.evaluated && collateral ? [safeguardRerun({
    name: 'Size supply cap to borrowable + reference guard, same scenario',
    change: 'Supply cap sized so honest capacity is half of borrowable liquidity (halved if already smaller) and deviation guard anchored to reference (10x walk blocked at +max_dev); oracle price, factors, borrowable and scenario unchanged',
    scenario: model.scenario!, assumptions: model.assumptions,
    before: { supplyCap: m.supplyCap, honestCapacityUsd: m.honestCapacityUsd,
      grossExtractionUsd: m.grossExtractionUsd, potentialNetExtractionUsd: m.potentialNetExtractionUsd },
    after: (() => { const sizedCap = borrowableUsd && collateral.oraclePrice
        ? (borrowableUsd * 0.5) / (collateral.oraclePrice * m.collateralFactor * m.liquidationFactor)
        : collateral.supplyCap / 2;
      const cap2 = Math.min(collateral.supplyCap / 2, sizedCap);
      const honest2 = cap2 * (collateral.oraclePrice || 0) * m.collateralFactor * m.liquidationFactor;
      const guardCap = collateral.oracleMaxDeviationPct
        ? honest2 * (1 + collateral.oracleMaxDeviationPct / 100) : honest2 * 1.1;
      const gross2 = Math.min(guardCap, borrowableUsd ?? Infinity);
      const units = Math.min(cap2, gross2 / ((collateral.oraclePrice || 1) * 1.1
        * m.collateralFactor * m.liquidationFactor || Infinity));
      return { supplyCap: cap2, honestCapacityUsd: +honest2.toFixed(2),
        grossExtractionUsd: +gross2.toFixed(2),
        potentialNetExtractionUsd: +(gross2 - units * (collateral.oraclePrice || 0)).toFixed(2) }; })(),
    verdict: (v: any) => v.potentialNetExtractionUsd > 0
      ? 'FLAGGED: potential net extraction is positive under this scenario'
      : 'CLEAR under this scenario (not a safety claim)',
  })] : [];
  const investigation = buildInvestigation({
    target: { query, id, label: `${pool.name} (Blend lending pool)`, kind: 'lending' },
    network: TESTNET,
    discovery: { method: 'Blend Testnet deploy history (stellar.expert events) + backstop reward_zone; direct pool address',
      coverage: 'Pool read live; enumeration completeness labelled in protocol discovery', complete: null },
    identification: { classification: 'Blend lending pool (Stellar Testnet)',
      basis: 'Blend SDK PoolV2.load on Testnet RPC; reserves/oracle/admin read live.' },
    adapter: { id: 'blend', version: ADAPTER_VERSIONS.blend,
      reads: ['Reserves, caps, factors, max utilisation', 'Pool status/admin/wasm', 'Oracle prices + per-asset max_dev', 'Borrowable liquidity'],
      limits: ['Executable exit depth unknown unless read', 'Manipulation cost not modelled without read oracle window',
        'Mainnet specimens are historical only and never substituted'] },
    observations: { pool: { ...pool, oracleConfig: pool.oracleConfig
      ? { layout: pool.oracleConfig.layout, admin: pool.oracleConfig.admin,
          maxDevStatus: pool.oracleConfig.maxDevStatus } : null },
      focusReserve: collateral?.assetId ?? null, borrowableUsd },
    findings, economicModel: model,
    recommendations: findings.filter(f => f.status === 'triggered').map(f => f.recommendation),
    safeguardTests,
    sources: ['Soroban Testnet RPC via Blend SDK PoolV2.load/loadOracle',
      'Oracle instance storage (max_dev) via Soroban Testnet RPC'],
    reproduction: { endpoint: 'POST /api/investigate', request: { query: id },
      steps: ['POST the pool address to /api/investigate.',
        'Compare reserves/factors/oracle price/max_dev with Blend SDK reads on Testnet RPC.',
        'Rerun safeguard: same 10x scenario, cap sized to borrowable + reference guard.'] },
    supportReached: model?.evaluated ? 'independently verifiable' : 'investigated' });
  return enrichHunt({ kind: 'blend-pool', adapter: 'blend', network: 'Stellar Testnet',
    pool, investigation, supportLevel: investigation.support.level,
    findings: findings.map(f => `[${f.severity}/${f.status}] ${f.title}: ${f.evidence}`),
    evidence: pool.evidence });
}
