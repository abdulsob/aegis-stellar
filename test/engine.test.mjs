import { test } from 'node:test'; import assert from 'node:assert';
import { assess, recommend } from '../lib/engine.ts';
import { reportHash, verifyReport, canonical } from '../lib/evidence.ts';
import { replayMarket, proposedConfig } from '../lib/replay.ts';
test('replay FAILs, safeguards remove critical findings',()=>{
  const b=assess(replayMarket,proposedConfig); assert.equal(b.verdict,'FAIL');
  const a=assess(replayMarket,recommend(replayMarket,proposedConfig,b).revised);
  assert.ok(!a.findings.some(f=>f.severity==='critical'));});
test('headline: manipulation cost << borrowable in replay',()=>{
  const b=assess(replayMarket,proposedConfig);
  assert.ok(b.metrics.manipulationCost < b.metrics.effectiveBorrow/1000);});
test('canonical hash stable regardless key order',()=>{
  assert.equal(reportHash({a:1,b:{c:2,d:3}}),reportHash({b:{d:3,c:2},a:1}));
  assert.equal(canonical({b:1,a:2}),'{"a":2,"b":1}');});
test('tampered report fails verification (negative control)',()=>{
  const report={verdict:'FAIL',profit:123}; const h=reportHash(report);
  assert.equal(verifyReport(report,h).valid,true);
  assert.equal(verifyReport({...report,verdict:'PASS'},h).valid,false);});
test('rational attacker: net extraction after surrendered collateral (Orbit specimen)',()=>{
  const m={oraclePrice:1.08302579761179,referencePrice:1.0841639,windowVolume:0.0197491,windowTrades:1,
    poolBorrowableUsd:180311.2544612799,bids:[{price:1.0841639,amount:5411.2309624},{price:1.0838709,amount:51374.9748227},{price:1.0828409,amount:200701.6470913}],
    asks:[{price:1.0847061,amount:4719.8510237},{price:1.1331489,amount:100}]};
  const b=assess(m,{cap:250000,cFactor:0.9,lFactor:1.0,oracleType:'dex-vwap',guardType:'previous-window'});
  assert.equal(b.verdict,'FAIL'); assert.ok(Math.abs(b.metrics.sustainingCost-0.1354)<0.001);
  assert.ok(Math.abs(b.metrics.netExtractionUsd-160277)<2);
  assert.ok(b.metrics.askClearing.costUsd>5000);
  const a=assess(m,recommend(m,{cap:250000,cFactor:0.9,lFactor:1.0,oracleType:'dex-vwap',guardType:'previous-window'},b).revised);
  assert.equal(a.verdict,'WARN'); assert.ok(a.findings.some(f=>f.id==='depth-concentration'));});
