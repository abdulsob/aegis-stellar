import test from 'node:test'; import assert from 'node:assert';
import fs from 'node:fs';
// Shared investigation contract: pure models + network isolation (offline).
const inv = await import('../lib/investigation.ts');

test('support ladder explicit and cumulative', () => {
  assert.deepEqual([...inv.SUPPORT_LEVELS], ['discovered','identified','classified','supported',
    'investigated','economically evaluated','safeguard tested','independently verifiable']);
  const built = inv.buildInvestigation({
    target:{query:'x',id:'x',label:'X',kind:'unknown'}, network:inv.TESTNET,
    discovery:{method:'m',coverage:'c',complete:null},
    identification:{classification:'Unknown',basis:'b'},
    adapter:{id:'unknown',version:'unknown/2',reads:[],limits:['semantics not guessed']},
    observations:{}, findings:[], economicModel:null, recommendations:[],
    safeguardTests:[], sources:['s'],
    reproduction:{endpoint:'POST /api/investigate',request:{query:'x'},steps:['s']},
    supportReached:'classified'});
  assert.deepEqual(built.support.achieved, ['discovered','identified','classified']);
  assert.ok(built.support.notAchieved.includes('economically evaluated'));
  assert.equal(built.network.id, 'testnet');
  assert.match(built.verification.integrityClaim, /does not prove/);
});

test('network substitution fails closed; historical labelled', () => {
  assert.throws(() => inv.assertNetwork(inv.TESTNET, 'mainnet', 'pool'), /Refusing to substitute/);
  assert.equal(inv.MAINNET_HISTORICAL.historical, true);
  assert.match(inv.MAINNET_HISTORICAL.label, /historical specimen/);
});

test('lending model: capacity, potential net, unknown exit depth', () => {
  const m = inv.lendingEconomicModel({ collateralAsset:'A', supplyCap:1000,
    collateralFactor:0.8, liquidationFactor:0.95, oraclePrice:2,
    borrowableUsd:5000, oracleMaxDeviationPct:10, exitDepthUsd:null });
  assert.equal(m.evaluated, true);
  assert.equal(m.metrics.honestCapacityUsd, 1520);
  assert.equal(m.metrics.grossExtractionUsd, 5000); // capped by borrowable
  assert.ok(m.metrics.potentialNetExtractionUsd > 0);
  assert.equal(m.metrics.liquidationCoverage, null); // unknown, not zero
  assert.equal(m.metrics.guardWindowsToTarget, 25);
  const noPrice = inv.lendingEconomicModel({ collateralAsset:'A', supplyCap:1,
    collateralFactor:0.8, liquidationFactor:0.95, oraclePrice:null, borrowableUsd:null });
  assert.equal(noPrice.evaluated, false);
});

test('AMM model: impact grows, no Blend fields, safeguard rerun same trade', () => {
  const a = inv.ammInvestigation({ query:'P', id:'P', label:'Pair', adapterId:'soroswap',
    adapterVersion:'soroswap/2', discoveryMethod:'factory', coverage:'complete', complete:true,
    classification:'Soroswap pair', assetA:'A', assetB:'B', reserveA:10000, reserveB:20000,
    feeBp:30, lpTop1Pct:80, lpTop3Pct:95, observations:{}, sources:['rpc'], limits:[] });
  assert.equal(a.target.kind, 'amm');
  assert.ok(!JSON.stringify(a.workspace).match(/collateral|oracle|liquidation/i));
  const trades = a.economicModel.metrics.trades;
  assert.ok(trades[3].priceImpactPct > trades[1].priceImpactPct);
  assert.ok(trades[1].priceImpactPct > 0);
  const sg = a.safeguardTests[0];
  assert.ok(sg.after.impactAtSameAbsoluteTrade < sg.before.impactAt1PctTrade);
  assert.match(sg.rerun, /Assumptions hash/);
  assert.equal(a.support.level, 'independently verifiable');
});

test('issuer model: freeze/clawback exposure and lock safeguard', () => {
  const m = inv.issuerEconomicModel({
    flags:{authRevocable:true, authClawbackEnabled:true, authImmutable:false},
    assets:[{code:'TOK', amount:1000, accounts:10}], signerCount:1 });
  assert.equal(m.metrics.supplySubjectToFreezePct, 100);
  assert.equal(m.metrics.supplySubjectToClawback, 1000);
  assert.equal(m.metrics.canMintMore, true);
  const locked = inv.issuerEconomicModel({
    flags:{authRevocable:false, authClawbackEnabled:false, authImmutable:true},
    assets:[{code:'TOK', amount:1000, accounts:10}], signerCount:1 });
  assert.equal(locked.metrics.supplySubjectToFreeze, 0);
  assert.equal(locked.metrics.canMintMore, false);
  assert.ok(!JSON.stringify(inv.workspaceSections('issuer')).match(/collateral|oracle/i));
});

test('material change triggers re-investigation with explanation', () => {
  const watched = inv.WATCHED_FIELDS.lending;
  const base = { statusLabel:'Admin Frozen', cap:100, cFactor:0.8, oraclePrice:1, admin:'G1' };
  const none = inv.materialChange(base, { ...base }, watched);
  assert.equal(none.material, false);
  const moved = inv.materialChange(base, { ...base, statusLabel:'Admin Active', cap:200 }, watched);
  assert.equal(moved.material, true);
  assert.equal(moved.reInvestigationRequired, true);
  assert.match(moved.explanation, /re-investigates/);
  assert.match(inv.materialChange(null, base, watched).explanation, /Baseline/);
});

test('testnet investigation never substitutes Mainnet (source contract)', () => {
  const investigate = fs.readFileSync('lib/investigate.ts','utf8');
  assert.doesNotMatch(investigate, /liveAssessment/);
  assert.match(investigate, /no Mainnet (data|assessment) is substituted/i);
  assert.match(investigate, /historical specimen/i);
  const discovery = fs.readFileSync('lib/discovery.ts','utf8');
  assert.doesNotMatch(discovery, /from '\.\/live'/);
  assert.match(discovery, /TESTNET_BLEND_REFERENCE/);
  const live = fs.readFileSync('app/api/live/route.ts','utf8');
  assert.match(live, /historical-mainnet/);
  assert.match(live, /fail-closed|No Mainnet data is substituted/);
  const flags = fs.readFileSync('lib/flags.ts','utf8');
  assert.match(flags, /\['blend', 'soroswap', 'aquarius', 'classic amm', 'phoenix'\]/);
  assert.doesNotMatch(flags, /import\('\.\/live'\)/);
  const blend = fs.readFileSync('lib/blend-testnet.ts','utf8');
  assert.match(blend, /Networks\.TESTNET/);
  assert.match(blend, /loadOracle/);
  assert.match(blend, /oracleMaxDeviationPct/);
});

test('report envelope separates integrity from findings claim', () => {
  const built = inv.buildInvestigation({
    target:{query:'x',id:'x',label:'X',kind:'amm'}, network:inv.TESTNET,
    discovery:{method:'m',coverage:'c',complete:true},
    identification:{classification:'AMM',basis:'b'},
    adapter:{id:'soroswap',version:'soroswap/2',reads:[],limits:[]},
    observations:{}, findings:[], economicModel:{kind:'amm',evaluated:true,assumptions:['a'],metrics:{}},
    recommendations:[], safeguardTests:[], sources:['rpc'],
    reproduction:{endpoint:'POST /api/investigate',request:{query:'x'},steps:['s']},
    supportReached:'independently verifiable', fetchedAt:'2026-12-26T00:00:00Z'});
  const env = inv.reportEnvelope(built, 'abc123');
  assert.equal(env.network.id, 'testnet');
  assert.equal(env.adapterVersion, 'soroswap/2');
  assert.equal(env.timestamp, '2026-12-26T00:00:00Z');
  assert.deepEqual(env.assumptions, ['a']);
  assert.match(env.integrityClaim, /not altered/);
  assert.match(env.integrityClaim, /does not prove/);
});

test('report persistence tolerates investigation shape (no before/focus)', async () => {
  delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  const repo = await import('../lib/repository.ts');
  const report = { reportId:'aegis-x', mode:'live-testnet',
    investigation:{ findings:[{status:'triggered'}] } };
  const st = await repo.persistReport(report, 'a'.repeat(64));
  assert.equal(st.persisted, false); // unconfigured: labelled fallback, no throw
  assert.equal(await repo.fetchStoredReport('a'.repeat(64)), report);
  assert.equal(await repo.fetchStoredReport('not-a-hash'), null);
  assert.equal(repo.memoryReports().at(-1).verdict, 'FLAGGED');
  assert.equal(repo.compareWithPrevious(report).available, false);
});

test('homepage landscape selection and CI on main (external audit gaps)', () => {
  const page = fs.readFileSync('app/page.tsx','utf8');
  assert.match(page, /Stellar Testnet landscape/);
  assert.match(page, /api\/discover/);
  for (const q of ['Blend lending pool','Soroswap AMM','Aquarius AMM','classic AMM liquidity pool'])
    assert.ok(page.includes(q), q);
  assert.match(page, /Discovery is not investigation/);
  assert.doesNotMatch(page, /Values start from the live/);
  const ci = fs.readFileSync('.github/workflows/ci.yml','utf8');
  assert.match(ci, /push:\s*\n\s*branches: \[main,/);
});

test('AMM landscape search investigates a discovered pool, not discovery only', () => {
  const src = fs.readFileSync('lib/investigate.ts','utf8');
  assert.match(src, /sampledPairs/);
  assert.match(src, /aquariusPool\(poolId\)/);
  assert.match(src, /investigateAmmPool\(ammPools\[0\]\.id\)/);
});

test('safeguard states distinguish simulated from observed', () => {
  const t = inv.safeguardRerun({ name:'x', change:'y', scenario:'z', assumptions:['a'],
    before:{v:2}, after:{v:0}, verdict:(m)=>m.v>0?'FLAGGED':'CLEAR' });
  assert.equal(t.state.proposed, true); assert.equal(t.state.simulated, true);
  assert.equal(t.state.sameScenarioRerun, true);
  assert.equal(t.state.observedOnChain, false);
  assert.equal(t.state.independentlyVerified, false);
});
test('concentrated AMM labelled approximation with depth stress', () => {
  const m = inv.ammEconomicModel({ reserveA:1000, reserveB:1000, assetA:'A', assetB:'B', poolType:'concentrated' });
  assert.match(m.metrics.modelApplicability, /approximation/);
  assert.equal(m.metrics.effectiveDepthStress.length, 2);
  assert.ok(m.metrics.effectiveDepthStress[1].impactAt1PctOfFullReserveA >
    m.metrics.effectiveDepthStress[0].impactAt1PctOfFullReserveA);
  const cp = inv.ammEconomicModel({ reserveA:1000, reserveB:1000, assetA:'A', assetB:'B' });
  assert.match(cp.metrics.modelApplicability, /constant-product mathematics applies/);
});
test('homepage has no /api/live dependency on load', () => {
  const page = fs.readFileSync(new URL('../app/page.tsx', import.meta.url), 'utf8');
  assert.ok(!/if \(deepLink\) setView\(v as View\);\s*\n\s*loadLive\(\)/.test(page));
  assert.match(page, /Landscape first: no \/api\/live Blend dependency/);
  assert.match(page, /Stellar Testnet landscape/);
});
test('issuer dependencies carried in model', () => {
  const m = inv.issuerEconomicModel({ flags:{authRevocable:true}, assets:[{code:'X',amount:10,accounts:3}],
    signerCount:1, dependencies:{ homeDomain:null, holderAccountsTotal:3 } });
  assert.equal(m.metrics.dependencies.holderAccountsTotal, 3);
});
