// Independent Orbit economics specimen: node scripts/validate-orbit.mjs
import { assess, recommend } from '../lib/engine.ts';
import fix from '../fixtures/orbit-validation-2026-12-22.json' with { type: 'json' };
for (const [label,V,pool] of [['19:40 headline inputs (cash cap, l=0.95 in original)',fix.windowVolumeAt1940Inferred,fix.poolBorrowableCashUsd],
  ['19:50 observed, corrected util cap + l=1.0',fix.windowVolumeAt1950Observed,fix.poolBorrowableUtilCapUsd]]) {
  const market={oraclePrice:fix.oraclePrice,referencePrice:fix.referencePrice,bids:fix.bids,asks:fix.asks,windowVolume:V,windowTrades:1,poolBorrowableUsd:pool};
  const cfg=label.startsWith('19:40')?{...fix.config,lFactor:0.95}:fix.config;
  const b=assess(market,cfg); const a=assess(market,recommend(market,cfg,b).revised);
  console.log(label);
  console.log(' verdict',b.verdict,'->',a.verdict,'sustaining $'+b.metrics.sustainingCost.toFixed(4),
    'gross extractable $'+Math.round(b.metrics.extractableUsd).toLocaleString(),
    'net after collateral $'+Math.round(b.metrics.netExtractionUsd).toLocaleString(),
    'collateral units',Math.round(b.metrics.collateralUnitsNeeded).toLocaleString(),
    'ask-clearing $'+Math.round(b.metrics.askClearing.costUsd).toLocaleString(),
    'honest capacity $'+Math.round(b.metrics.honestBorrow).toLocaleString());
  console.log(' after findings:',a.findings.map(f=>f.id+':'+f.severity).join(', ')||'none');
}
console.log('Sensitivity (sustaining cost = 2.4368 x windowVolume USTRY at T=10,costRate=0.5%):');
for(const V of [0,0.001108,0.0197491,1,100,1000,65773]) console.log(' V='+V,'sustaining $'+(2.4368079*V).toFixed(4));
