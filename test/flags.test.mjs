import test from 'node:test'; import assert from 'node:assert';
const { enrichHunt, bugHuntChecks } = await import('../lib/bughunt.ts');
const { parseOracleInstance, adminFromStorage, maxDevForAsset } = await import('../lib/contract.ts');
const flags = await import('../lib/flags.ts');
const { diffSnapshots, resolveWatchTarget, recheck, classifyWatchTarget,
  classifySupabaseError, persistenceStatus, resetFlagsForTests, subscribeWatch, listFlags } = flags;

// --- 3) AMM checks noise: pool-type appropriate only ---
test('AMM pools get AMM checks only, no lending unknowns', () => {
  const soroswap = enrichHunt({ kind: 'soroswap-pair', adapter: 'soroswap', id: 'CPAIR',
    token0: 'CT0', token1: 'CT1', reserves: ['1000', '2000'], lpTotalSupply: '500',
    concentration: { top1Pct: 80, top3Pct: 95, holdersObserved: 4, completenessLabel: 'Complete' },
    contractAdmin: { address: 'CPAIR', admin: 'GADMIN', adminSource: 'instance storage "Admin"',
      wasmHash: 'ab'.repeat(32), liveUntilLedger: 123, upgrade: { found: false, evidence: 'MissingValue' } } });
  assert.deepEqual(soroswap.hunt.checks.map(c => c.id),
    ['lp-concentration', 'reserve-imbalance', 'contract-ttl-admin', 'unknown-dependencies']);
  assert.equal(soroswap.hunt.checks[0].status, 'triggered');
  assert.equal(soroswap.hunt.checks[1].status, 'unknown'); // no prices: imbalance unknown, not clear
  assert.match(soroswap.hunt.checks[2].evidence, /GADMIN/);
  const classic = enrichHunt({ kind: 'amm-pool', adapter: 'stellar-amm',
    pool: { id: 'a'.repeat(64), feeBp: 30, totalTrustlines: 9, totalShares: '100',
      reserves: [{ asset: 'native', amount: 0 }, { asset: 'USDC:GISSUER', amount: 50 }],
      source: 'Horizon' },
    concentration: { top1Pct: 10, top3Pct: 20, holdersObserved: 9, completenessLabel: 'Complete' } });
  assert.deepEqual(classic.hunt.checks.map(c => c.id),
    ['lp-concentration', 'reserve-imbalance', 'contract-ttl-admin', 'unknown-dependencies']);
  assert.equal(classic.hunt.checks.find(c => c.id === 'reserve-imbalance').status, 'triggered'); // zero side
  assert.ok(!classic.hunt.checks.some(c => /oracle|liquidation|utilisation|factor/.test(c.id)));
  assert.ok(classic.hunt.connectedParts.nodes.some(n => n.kind === 'lp-holders'));
});
test('unknown contract gets contract/dependency checks only, no verdict', () => {
  const u = enrichHunt({ contract: { address: 'C' + 'A'.repeat(55), exists: true,
    wasmHash: 'ab'.repeat(32), classification: 'Unknown / unclassified contract',
    adapter: 'unknown', capability: 'existence only' } });
  assert.deepEqual(u.hunt.checks.map(c => c.id), ['contract-ttl-admin', 'unknown-dependencies']);
  assert.ok(!JSON.stringify(u.hunt).includes('"verdict":"PASS"'));
});

// --- 2) Admin / max_dev verified-read parsers (live-verified shapes) ---
const inst = (storage) => ({ exists: true, wasmHash: 'cd'.repeat(32), liveUntilLedger: 999,
  lastModifiedLedger: 1, storage, keys: Object.keys(storage) });
test('Blend aggregator Assets map parses per-asset max_dev', () => {
  const cfg = parseOracleInstance('CAGG', inst({ Admin: 'GADMIN', Base: ['Other', 'USD'],
    Decimals: 14, MaxAge: '900',
    Oracles: [{ address: 'CFEED', decimals: 14, index: 0, resolution: 300 }],
    Assets: { 'Stellar,CUSTRY': { asset: ['Stellar', 'CUSTRY'], max_dev: 10, oracle_index: 0 },
              'Stellar,CXLM': { asset: ['Stellar', 'CXLM'], max_dev: 0, oracle_index: 0 } } }));
  assert.equal(cfg.layout, 'blend-aggregator'); assert.equal(cfg.maxDevStatus, 'read');
  assert.equal(cfg.admin, 'GADMIN'); assert.equal(cfg.maxAgeSec, 900);
  assert.equal(maxDevForAsset(cfg, 'CUSTRY').maxDevPct, 10);
  assert.equal(maxDevForAsset(cfg, 'CXLM').guardDisabled, true);
});
test('Orbit bridge oracle: admin read, max_dev absent with evidence', () => {
  const cfg = parseOracleInstance('CAD2MCFUXSNE4NU3G3YQUIWRZYPAUIPN45NHQCEBGJXRGFXU62JQOTUU',
    inst({ ADMIN: 'GADMIN', StellarOracle: 'CALI2BYU', OtherOracle: 'CBKGPWGK' }));
  assert.equal(cfg.layout, 'orbit-bridge'); assert.equal(cfg.admin, 'GADMIN');
  assert.equal(cfg.maxDevStatus, 'absent-no-guard-storage');
  assert.equal(cfg.assetConfigs.length, 0); assert.match(cfg.evidence, /No Assets\/max_dev/);
});
test('Reflector feed and unknown layouts labelled, admin layouts', () => {
  const feed = parseOracleInstance('CFEED', inst({ admin: 'GFEEDADMIN', assets: [['Stellar', 'CX']],
    base_asset: ['Stellar', 'CUSDC'], resolution: 300000, decimals: 14 }));
  assert.equal(feed.layout, 'reflector-feed'); assert.equal(feed.resolutionSec, 300);
  assert.equal(feed.maxDevStatus, 'absent-no-guard-storage');
  const unk = parseOracleInstance('CX', inst({ Something: 1 }));
  assert.equal(unk.layout, 'unknown'); assert.equal(unk.maxDevStatus, 'unknown');
  assert.ok(unk.unknownReason);
  assert.equal(adminFromStorage({ Admin: 'G1' }).admin, 'G1');
  assert.equal(adminFromStorage({ ADMIN: 'G2' }).admin, 'G2');
  assert.equal(adminFromStorage({}).admin, null);
});
test('deviation check uses live max_dev / absence evidence', () => {
  const base = { config: { cap: 1, cFactor: 0.9, lFactor: 1, oracleType: 'dex-vwap', guardType: 'previous-window' } };
  const read = bugHuntChecks({ ...base, oracleGuard: { maxDevStatus: 'read', asset: 'USTRY',
    maxDevPct: 0, guardDisabled: true, oracleIndex: 0 } }).find(c => c.id === 'deviation-guard-gap');
  assert.equal(read.basis, 'observed'); assert.match(read.evidence, /max_dev=0%.*DISABLED/);
  const absent = bugHuntChecks({ ...base, oracleGuard: { maxDevStatus: 'absent-no-guard-storage',
    evidence: 'No Assets/max_dev storage exists in this contract.' } }).find(c => c.id === 'deviation-guard-gap');
  assert.equal(absent.basis, 'observed'); assert.match(absent.evidence, /labelled assumption/);
});

// --- 1) Arbitrary watchlist resolution + per-target recheck ---
test('classifyWatchTarget kinds', () => {
  assert.equal(classifyWatchTarget('a'.repeat(64)), 'classic-amm');
  assert.equal(classifyWatchTarget('C' + 'A'.repeat(55)), 'contract');
  assert.equal(classifyWatchTarget('Soroswap'), 'protocol');
  assert.equal(classifyWatchTarget('Orbit'), 'blend-pool');
  assert.equal(classifyWatchTarget('whatever'), 'unresolved');
});
const ammResult = (reserve0) => enrichHunt({ kind: 'amm-pool', adapter: 'stellar-amm',
  pool: { id: 'b'.repeat(64), feeBp: 30, totalTrustlines: 3, totalShares: '10',
    reserves: [{ asset: 'native', amount: reserve0 }, { asset: 'USDC:G', amount: 100 }], source: 'Horizon' },
  concentration: { top1Pct: 90, top3Pct: 99, holdersObserved: 3, completenessLabel: 'Complete' } });
test('resolveWatchTarget: classic AMM, soroswap pair, unknown labelled, protocol', async () => {
  const deps = { investigate: async (q) => q === 'b'.repeat(64) ? ammResult(100)
      : q.startsWith('CPAIR') ? { contract: { classification: 'Soroswap pair (testnet)' },
          pool: enrichHunt({ kind: 'soroswap-pair', adapter: 'soroswap', id: q, token0: 'CT0',
            token1: 'CT1', reserves: ['5', '6'], lpTotalSupply: '7',
            concentration: { top1Pct: 10, top3Pct: 20, holdersObserved: 9, completenessLabel: 'Complete' } }) }
      : { contract: { address: q, exists: true, wasmHash: 'ab'.repeat(32),
            classification: 'Unknown / unclassified contract', adapter: 'unknown', capability: 'existence' },
          hunt: enrichHunt({ contract: { address: q, exists: true, wasmHash: 'ab'.repeat(32),
            classification: 'Unknown / unclassified contract', adapter: 'unknown', capability: 'x' } }).hunt },
    readBlendPool: async () => null,
    protocolSnapshot: async () => ({ poolCount: 42, statusLabel: 'Soroswap testnet: 42 pairs', evidence: 'factory' }) };
  assert.equal((await resolveWatchTarget('b'.repeat(64), deps)).kind, 'classic-amm');
  const pair = await resolveWatchTarget('CPAIR' + 'A'.repeat(51), deps);
  assert.equal(pair.kind, 'soroswap-pair'); assert.deepEqual(pair.snapshot.reserves, [5, 6]);
  const unk = await resolveWatchTarget('C' + 'B'.repeat(55), deps);
  assert.equal(unk.kind, 'unknown-contract'); assert.match(unk.evidence, /not guessed/);
  const proto = await resolveWatchTarget('Soroswap', deps);
  assert.equal(proto.kind, 'protocol'); assert.equal(proto.snapshot.poolCount, 42);
});
test('recheck: per-target snapshots, material diff, bounded, errors retained', async () => {
  resetFlagsForTests();
  let reserve = 100;
  const deps = { investigate: async (q) => {
    if (q === 'boom') throw new Error('RPC down');
    return ammResult(reserve); } };
  const targets = ['b'.repeat(64), 'boom', ...Array.from({ length: 10 }, (_, i) => 'x' + i)];
  const first = await recheck({ targets, deps });
  assert.equal(first.truncated, true); assert.equal(first.results.length, 8); // bounded
  assert.equal(first.results[0].baseline, true);
  assert.ok(first.results[1].error.includes('no flag fabricated'));
  reserve = 10; // -90% reserve move is material
  const second = await recheck({ targets: ['b'.repeat(64)], deps });
  assert.equal(second.results[0].baseline, false);
  assert.ok(second.newFlags.some(f => f.title === 'Pool reserves changed >=25%'));
  const third = await recheck({ targets: ['b'.repeat(64)], deps });
  assert.equal(third.newFlags.length, 0); // no spam on no change
  resetFlagsForTests();
});
test('diffSnapshots: admin/wasm/max_dev changes are critical flags', () => {
  const snap = { target: 'T', at: '2026-12-23T00:00:00Z', verdict: null, statusLabel: null,
    cap: null, cFactor: null, oraclePrice: null, coverage: null, top3Share: null,
    netExtractionUsd: null, attackerProfitUsd: null, borrowableUsd: null, checksTriggered: [],
    admin: 'G1', wasmHash: 'aa'.repeat(32), maxDevPct: 10 };
  const flags2 = diffSnapshots(snap, { ...snap, admin: 'G2', wasmHash: 'bb'.repeat(32), maxDevPct: 0 });
  assert.deepEqual(flags2.map(f => f.title).sort(),
    ['Contract admin changed', 'Contract wasm changed (upgrade)', 'Oracle max_dev changed']);
  assert.ok(flags2.every(f => f.severity === 'critical'));
});

// --- 4) Persistence: classification, missing-table grace, idempotent upsert ---
test('classifySupabaseError', () => {
  assert.equal(classifySupabaseError(404, '{"code":"PGRST205","message":"Could not find the table"}'), 'missing');
  assert.equal(classifySupabaseError(400, '{"code":"42P01"}'), 'missing');
  assert.equal(classifySupabaseError(400, '{"code":"PGRST204","message":"Could not find the snapshot_key column"}'), 'schema-mismatch');
  assert.equal(classifySupabaseError(401, 'bad key'), 'unauthorized');
  assert.equal(classifySupabaseError(409, 'duplicate'), 'conflict');
});
test('persistence missing-table: status field, memory fallback, no throw', async () => {
  resetFlagsForTests();
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key-not-a-secret';
  const realFetch = globalThis.fetch; const calls = [];
  globalThis.fetch = async (url, init) => { calls.push(String(url));
    return new Response('{"code":"PGRST205","message":"Could not find the table"}', { status: 404 }); };
  try {
    const sub = await subscribeWatch('Orbit');
    assert.equal(sub.subscribed.target, 'Orbit');
    assert.equal(sub.persistence.tables.aegis_watchlist, 'missing');
    assert.match(sub.persistence.blocker, /Migration not applied/);
    assert.equal(listFlags().watchlist.length, 1); // memory fallback holds it
    assert.equal(persistenceStatus().configured, true);
  } finally { globalThis.fetch = realFetch;
    delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_ROLE_KEY; resetFlagsForTests(); }
});
test('persistence upsert is idempotent-shaped (on_conflict + merge-duplicates)', async () => {
  resetFlagsForTests();
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key-not-a-secret';
  const realFetch = globalThis.fetch; const seen = [];
  globalThis.fetch = async (url, init) => { seen.push({ url: String(url), prefer: init?.headers?.Prefer });
    return new Response(init?.method === 'POST' ? '' : '[]', { status: init?.method === 'POST' ? 201 : 200 }); };
  try {
    await subscribeWatch('Orbit'); await subscribeWatch('Orbit');
    const writes = seen.filter(c => c.url.includes('aegis_watchlist?on_conflict=target'));
    assert.equal(writes.length, 2);
    assert.ok(writes.every(w => w.prefer.includes('resolution=merge-duplicates')));
    assert.equal(listFlags().watchlist.length, 1);
    assert.equal(persistenceStatus().tables.aegis_watchlist, 'ok');
    assert.equal(persistenceStatus().blocker, null);
  } finally { globalThis.fetch = realFetch;
    delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_ROLE_KEY; resetFlagsForTests(); }
});

test('Blend watchlist and empty-watchlist rechecks use Testnet discovery, not Mainnet assessment', async () => {
  const fs=await import('node:fs');
  const src=fs.readFileSync('lib/flags.ts','utf8');
  assert.match(src,/blendDiscovery\('testnet'\)/);
  assert.match(src,/blendDiscovery\('testnet'\)/);
  assert.doesNotMatch(src,/import\('\.\/live'\)\)\.liveAssessment/);
});

test('default recheck covers all supported Testnet protocol families, not Blend alone', async () => {
  const fs=await import('node:fs');
  const src=fs.readFileSync('lib/flags.ts','utf8');
  assert.match(src,/\['blend', 'soroswap', 'aquarius', 'classic amm', 'phoenix'\]/);
  assert.match(src,/if \/\^classic\|stellar amm\//);
  assert.match(src,/Horizon Testnet \/liquidity_pools/);
});
