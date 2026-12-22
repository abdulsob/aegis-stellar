// npm run demo          -> replay reconstruction (deterministic, offline)
// npm run demo -- live  -> live Blend/Horizon snapshot, saved to fixtures/live-snapshot.json
import fs from 'fs';
import crypto from 'crypto';
import { assess, recommend, METHOD_VERSION } from './sim.mjs';
import { fetchSnapshot, toMarket } from './fetch.mjs';

const mode = process.argv[2] === 'live' ? 'live' : 'replay';
let market, config, label;
if (mode === 'live') {
  const snap = await fetchSnapshot();
  fs.writeFileSync(new URL('../fixtures/live-snapshot.json', import.meta.url), JSON.stringify(snap, null, 2));
  market = toMarket(snap);
  config = { cap: 250000, cFactor: 0.8, lFactor: 0.95, oracleType: 'dex-vwap', guardType: 'previous-window' };
  label = `LIVE snapshot ${snap.fetchedAt}, pool ${snap.poolMeta.name} status ${snap.poolMeta.status}, oracle USTRY $${market.oraclePrice}, window volume ${market.windowVolume} USTRY/${market.windowTrades} trades`;
} else {
  const fx = JSON.parse(fs.readFileSync(new URL('../fixtures/yieldblox-replay.json', import.meta.url)));
  market = fx; config = fx.proposedConfig; label = fx.label;
}
const before = assess(market, config);
const rec = recommend(market, config, before);
const after = assess(market, rec.revised);
const report = { product: 'Aegis preventive verification', methodVersion: METHOD_VERSION, mode, label,
  proposedConfig: config, before, recommendations: rec.actions, revisedConfig: rec.revised, after,
  prevention: { attackerProfitBefore: before.metrics.attackerProfit, attackerProfitAfter: after.metrics.attackerProfit,
    coverageBefore: before.metrics.coverage, coverageAfter: after.metrics.coverage,
    verdictBefore: before.verdict, verdictAfter: after.verdict } };
const canonical = JSON.stringify(report);
report.reportHashSha256 = crypto.createHash('sha256').update(canonical).digest('hex');
fs.writeFileSync(new URL('../report.json', import.meta.url), JSON.stringify(report, null, 2));

const $ = n => '$' + Math.round(n).toLocaleString();
console.log(`\nAEGIS — preventive collateral verification (${mode})\n${label}\n`);
for (const [name, r] of [['PROPOSED', before], ['REVISED ', after]]) {
  console.log(`${name} verdict ${r.verdict} | cap ${r.config.cap.toLocaleString()} c=${r.config.cFactor} oracle=${r.config.oracleType} guard=${r.config.guardType}`);
  console.log(`  honest borrow ${$(r.metrics.honestBorrow)} | attack extraction ${$(r.metrics.effectiveBorrow)} | attacker profit ${$(r.metrics.attackerProfit)} | coverage ${r.metrics.coverage.toFixed(2)}x | liquidation shortfall ${$(r.metrics.liquidationShortfall)}`);
  for (const f of r.findings) console.log(`  [${f.severity}] ${f.text}`);
}
console.log('\nRecommendations:'); rec.actions.forEach(a => console.log(' - ' + a));
console.log(`\nPrevention: profit ${$(report.prevention.attackerProfitBefore)} -> ${$(report.prevention.attackerProfitAfter)}, verdict ${before.verdict} -> ${after.verdict}`);
console.log(`Report hash SHA-256 ${report.reportHashSha256} (record on Soroban testnet evidence registry)`);
console.log(before.verdictMeaning);
