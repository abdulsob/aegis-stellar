import test from 'node:test'; import assert from 'node:assert';
const { bugHuntChecks, connectedParts, damageScenarios, liquidationSimulation, compareReports, enrichHunt } =
  await import('../lib/bughunt.ts');
const { diffSnapshots, snapshotFromAssessment } = await import('../lib/flags.ts');
const market={oraclePrice:1,referencePrice:0.99,windowVolume:0.05,windowTrades:1,poolBorrowableUsd:180000,
  bids:[{price:0.99,amount:1000},{price:0.9,amount:1000}],asks:[{price:1.01,amount:5000}]};
const cfg={cap:250000,cFactor:0.9,lFactor:1,oracleType:'dex-vwap',guardType:'previous-window'};
import { assess } from '../lib/engine.ts';
const before=assess(market,cfg);
const a=enrichHunt({kind:'live',config:cfg,before,after:assess(market,{...cfg,cap:1000,oracleType:'multi-source',guardType:'reference'}),
  focus:{pool:'Orbit',poolId:'C1',statusLabel:'Admin Frozen',cFactor:0.9,supplyCap:250000,oraclePrice:1},
  observed:{bidLevels:2,askLevels:1,windowVolume:0.05,windowTrades:1,latestTradeTs:new Date(Date.now()-7200e3).toISOString(),latestTradeAgeSec:7200},
  pools:[{id:'C1',name:'Orbit',statusLabel:'Admin Frozen',oracle:'CORACLE',verifiedLive:true,
    reserves:[{assetId:'A1',asset:'USTRY',cFactor:0.9,lFactor:1,supplyCap:250000,oraclePrice:1,supplied:35,borrowed:0,maxUtil:0.95},
              {assetId:'A2',asset:'oUSD',cFactor:0,lFactor:1,supplyCap:1000,oraclePrice:1,supplied:10,borrowed:9.9,maxUtil:0.95}]}],
  headline:{netExtractionUsd:before.metrics.netExtractionUsd,attackerProfitUsd:before.metrics.attackerProfit,availableBorrowingLiquidityUsd:180000},
  marketSnapshot:market,issuerFlags:{account:'GISSUER',authRequired:false,authRevocable:true,authImmutable:false,authClawbackEnabled:true,source:'test'}});
test('bug-hunt checks cover overlooked configurations with evidence/invalidation/remediation',()=>{
  const ids=a.hunt.checks.map(c=>c.id);
  for(const id of ['stale-oracle-market','deviation-guard-gap','thin-vwap-window','cap-exceeds-liquidity',
    'borrowable-exceeds-exit','depth-concentration','lp-concentration','admin-state-transition','factor-anomaly',
    'utilisation-near-cap','reserve-anomaly','liquidation-incentive-depth','oracle-divergence',
    'issuer-freeze-clawback','single-dependency','contract-ttl-admin','unknown-dependencies','profitable-manipulation'])
    assert.ok(ids.includes(id),id);
  for(const c of a.hunt.checks){assert.ok(c.evidence&&c.invalidation&&c.remediation,c.id);
    assert.ok(['observed','inferred','assumption'].includes(c.basis));}
  assert.ok(a.hunt.triggered>=8);
  assert.equal(a.hunt.checks.find(c=>c.id==='issuer-freeze-clawback').status,'triggered');
  assert.equal(a.hunt.checks.find(c=>c.id==='lp-concentration').status,'unknown'); // unknown never pass
});
test('connected parts map with unknowns',()=>{
  assert.ok(a.hunt.connectedParts.nodes.some(n=>n.kind==='oracle'));
  assert.ok(a.hunt.connectedParts.nodes.some(n=>n.kind==='reserve'));
  assert.ok(a.hunt.connectedParts.unknowns.length>=2);
});
test('damage scenarios and liquidation stress quantified',()=>{
  const sc=a.hunt.damageScenarios.scenarios; assert.ok(sc.length>=9);
  assert.ok(sc.find(x=>x.name==='Cap doubled').netExtractionUsd>=sc[0].netExtractionUsd);
  assert.equal(a.hunt.liquidation.shocks.length,5);
  assert.ok(a.hunt.liquidation.shocks[4].collateralValueUsd<a.hunt.liquidation.shocks[0].collateralValueUsd);
});
test('compare diffs verdict/exposure/findings/checks',()=>{
  const b=enrichHunt({...a,before:a.after,headline:{netExtractionUsd:a.after.metrics.netExtractionUsd}});
  const cmp=compareReports(a,b);
  assert.ok(cmp.rows.length>=5); assert.ok(Array.isArray(cmp.checksOnlyA));
});
test('unknown contract gets checks but no safety verdict',()=>{
  const u=enrichHunt({contract:{address:'C'+'A'.repeat(55),exists:true,wasmHash:'ab'.repeat(32),classification:'Unknown / unclassified contract',adapter:'unknown',capability:'existence only'}});
  assert.ok(u.hunt.checks.some(c=>c.id==='contract-ttl-admin'));
  assert.ok(!JSON.stringify(u.hunt).includes('"verdict":"PASS"'));
});
test('flag diff is material-only, no spam',()=>{
  const snap=snapshotFromAssessment(a);
  assert.equal(diffSnapshots(snap,{...snap}).length,0);
  const changed={...snap,statusLabel:'Admin Active',cap:snap.cap*2,coverage:0.5,checksTriggered:[...snap.checksTriggered,'new-check']};
  const flags=diffSnapshots(snap,changed);
  assert.ok(flags.some(f=>f.title==='Admin state transition'&&f.severity==='critical'));
  assert.ok(flags.length>=3);
  for(const f of flags) assert.ok(f.whatChanged&&f.evidence&&f.invalidation);
  const sim=diffSnapshots(snap,changed,true); assert.ok(sim.every(f=>f.simulated));
});
