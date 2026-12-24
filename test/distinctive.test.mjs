import test from 'node:test'; import assert from 'node:assert';
const { assess } = await import('../lib/engine.ts');
const { enrichHunt } = await import('../lib/bughunt.ts');
const { buildDistinctive, distanceToDanger, blastRadius, whatChanged, signOffPacket } =
  await import('../lib/distinctive.ts');

// Orbit-shaped specimen: same market/config as the engine regression test.
// Values are a labelled specimen for unit tests; production reads live data.
function specimen() {
  const market = { oraclePrice: 1.08302579761179, referencePrice: 1.0841639,
    windowVolume: 0.0197491, windowTrades: 1, poolBorrowableUsd: 180311.2544612799,
    bids: [{ price: 1.0841639, amount: 5411.2309624 },
      { price: 1.0838709, amount: 51374.9748227 },
      { price: 1.0828409, amount: 200701.6470913 }],
    asks: [{ price: 1.0847061, amount: 4719.8510237 }, { price: 1.1331489, amount: 100 }] };
  const config = { cap: 250000, cFactor: 0.9, lFactor: 1.0,
    oracleType: 'dex-vwap', guardType: 'previous-window' };
  const before = assess(market, config);
  return enrichHunt({ kind: 'live', fetchedAt: '2026-12-24T19:00:00.000Z',
    network: 'Stellar Mainnet', protocol: 'Blend', marketSnapshot: market, config, before,
    focus: { pool: 'Orbit', poolId: 'CORBIT', statusLabel: 'Admin Frozen', asset: 'USTRY',
      cFactor: 0.9, lFactor: 1.0, supplyCap: 250000, oraclePrice: market.oraclePrice,
      collateralEnabled: true, capValueUsd: 250000 * market.oraclePrice },
    conditions: [
      { pool: 'Orbit', poolId: 'CORBIT', statusLabel: 'Admin Frozen', collateralEnabled: true, capValueUsd: 270756 },
      { pool: 'YieldBlox', poolId: 'CYB', statusLabel: 'On Ice', collateralEnabled: false, capValueUsd: 270756 }],
    pools: [{ name: 'Orbit', id: 'CORBIT', statusLabel: 'Admin Frozen', verifiedLive: true,
      admin: 'GADMINORBIT', backstop: 'CBACKSTOP', oracle: 'CORACLE',
      reserves: [
        { asset: 'USTRY', assetId: 'CUSTRY', cFactor: 0.9, lFactor: 1.0, supplyCap: 250000,
          oraclePrice: market.oraclePrice, supplied: 1000, borrowed: 0, maxUtil: 0.95 },
        { asset: 'oUSD', assetId: 'COUSD', cFactor: 0.9, lFactor: 0.95, supplyCap: 1000000,
          oraclePrice: 1, supplied: 200000, borrowed: 10000, maxUtil: 0.95 },
        { asset: 'ABCD1234…', assetId: 'CABCD', cFactor: 0, lFactor: 0.9, supplyCap: 1000,
          oraclePrice: null, supplied: 5, borrowed: 0, maxUtil: 0.9 }] }],
    observed: { bestBid: { price: 1.0841639, amount: 5411 }, bidLevels: 3, askLevels: 2,
      latestTradeTs: '2026-12-24T17:00:00.000Z', latestTradeAgeSec: 7200,
      windowVolume: 0.0197491, windowTrades: 1 },
    headline: { netExtractionUsd: before.metrics.netExtractionUsd,
      borrowableAtInflatedPriceUsd: before.metrics.extractableUsd,
      availableBorrowingLiquidityUsd: market.poolBorrowableUsd,
      costToMoveOracleUsd: before.metrics.sustainingCost },
    borrowAsset: { asset: 'oUSD', lFactor: 0.95, cashUsd: 190000, note: 'oUSD exit unverified.' },
    issuerFlags: { account: 'GISSUER', authRequired: false, authRevocable: true,
      authImmutable: false, authClawbackEnabled: false, source: 'Horizon flags (specimen)' },
    oracleGuard: { maxDevStatus: 'absent-no-guard-storage', maxDevPct: null, guardDisabled: null },
    admin: 'GADMINORBIT', wasmHash: 'ab'.repeat(32) });
}

test('distance to danger: one row per standing check, current/threshold/margin, no score', () => {
  const a = specimen();
  const d = distanceToDanger(a);
  const standing = a.hunt.checks.filter(c => c.status === 'triggered');
  assert.equal(d.rows.length, standing.length);
  assert.deepEqual(new Set(d.rows.map(r => r.checkId)), new Set(standing.map(c => c.id)));
  for (const r of d.rows) {
    assert.ok(r.currentLabel && r.thresholdLabel && r.marginLabel && r.plainLabel, r.checkId);
    assert.ok(!('score' in r), 'no opaque score');
  }
  const cov = d.rows.find(r => r.checkId === 'cap-exceeds-liquidity');
  assert.equal(cov.dangerThreshold, 2);
  assert.ok(Math.abs(cov.margin - (a.before.metrics.coverage - 2)) < 0.01);
  const profit = d.rows.find(r => r.checkId === 'profitable-manipulation');
  assert.equal(profit.dangerThreshold, 0);
  assert.ok(profit.margin < 0 && profit.state === 'past-danger-line');
  assert.match(profit.marginLabel, /conditional on borrowing resuming/);
  const admin = d.rows.find(r => r.checkId === 'admin-state-transition');
  assert.equal(admin.margin, null);
  assert.match(admin.plainLabel, /One admin action from live/);
  const stale = d.rows.find(r => r.checkId === 'stale-oracle-market');
  assert.equal(stale.current, 7200); assert.equal(stale.margin, -3600);
  assert.match(d.method, /No composite score/);
});

test('blast radius: connected parts with money exposed, overlaps not summed', () => {
  const a = specimen();
  const b = blastRadius(a);
  const kinds = b.affected.map(x => x.kind);
  for (const k of ['pool', 'borrow-asset', 'reserve', 'connected-pool', 'oracle',
    'liquidity-venue', 'issuer', 'admin', 'backstop']) assert.ok(kinds.includes(k), k);
  assert.ok(Math.abs(b.money.potentialNetUsd - 160277) < 2);
  assert.ok(b.money.suppliedValueInFocusReservesUsd > 200000);
  const admin = b.affected.find(x => x.kind === 'admin');
  assert.equal(admin.moneyExposedUsd, null, 'no dollar figure invented for a key');
  assert.match(b.money.reading, /must not be summed/);
  assert.match(b.affected[0].howAffected, /not an active exploit/);
});

test('what changed: timeline from snapshots and flags, simulated labelled, baseline honest', () => {
  const a = specimen();
  const alone = whatChanged(a);
  assert.equal(alone.timeline.length, 1);
  assert.match(alone.baselineNote, /baseline/);
  const withHistory = whatChanged(
    { ...a, history: { available: true, previousFetchedAt: '2026-12-24T18:00:00.000Z',
      previousVerdict: 'FAIL', currentVerdict: 'FAIL',
      exposureChange: { attackerProfitUsd: 100, coverage: -0.1, extractableUsd: 500 },
      safeguardsImplemented: 'Unknown from assessment data alone.' } },
    { flags: [{ at: '2026-12-24T18:30:00.000Z', severity: 'critical', target: 'Orbit',
        title: 'Standing critical check: thin-vwap-window', whatChanged: 'Triggered.',
        evidence: 'Window thin.', invalidation: 'Honest volume clears it.' },
      { at: '2026-12-24T18:45:00.000Z', severity: 'high', target: 'Orbit', simulated: true,
        title: '[SIMULATED specimen] Admin state transition', whatChanged: 'Simulated.',
        evidence: 'Specimen.', invalidation: 'n/a' }],
      snapshots: [{ target: 'Orbit', at: '2026-12-24T17:30:00.000Z', verdict: 'FAIL',
        statusLabel: 'Admin Frozen', coverage: 1.1, cap: 250000, cFactor: 0.9,
        oraclePrice: 1.08, netExtractionUsd: 150000, checksTriggered: ['thin-vwap-window'] }] });
  assert.equal(withHistory.timeline.length, 5);
  assert.equal(withHistory.timeline[0].at, '2026-12-24T19:00:00.000Z', 'newest first');
  const sim = withHistory.timeline.find(e => e.simulated);
  assert.match(sim.title, /SIMULATED/);
});

test('sign-off packet: accept/act checklist, export text, conditional wording only', () => {
  const a = specimen();
  const d = buildDistinctive(a);
  const p = d.signOffPacket;
  assert.equal(p.actItems.length, d.distanceToDanger.rows.length);
  assert.ok(p.acceptItems.length >= 3);
  assert.equal(p.decisions.length, 3);
  assert.match(p.text, /Operator sign-off packet — Orbit \(Admin Frozen\)/);
  assert.match(p.text, /## Act checklist/);
  assert.match(p.text, /## Accept checklist/);
  assert.match(p.text, /- \[ \] Act before resuming/);
  assert.match(p.text, /before unverified exit costs/);
  assert.match(p.text, /Name: ____/);
  const all = JSON.stringify(d);
  assert.match(d.position, /configuration flight recorder/);
  assert.match(d.position, /before guards must block/);
  assert.match(d.boundary, /blocks nothing, claims no prevention/);
  assert.match(all, /not an active exploit/);
  assert.doesNotMatch(all, /prevents (loss|exploits|attacks)|will block|guaranteed safe|universally safe(?!ty)/i);
  assert.equal(d.snapshot.pool, 'Orbit');
  assert.equal(d.snapshot.conditional, true);
  assert.equal(d.api, 'GET /api/distinctive');
});

test('sign-off packet standalone builder matches buildDistinctive shape', () => {
  const a = specimen();
  const p = signOffPacket(a, distanceToDanger(a), blastRadius(a));
  assert.ok(p.text.length > 1000);
  assert.equal(p.focus.conditional, true);
});
