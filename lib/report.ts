import { SDF_MAP, SDF_SOURCE, reportHash } from './evidence';
import { persistReport, compareWithPrevious } from './repository';
// Four-way honesty separation on every report.
export function classify(before:any,observedText:string){
  return {
    observedCondition:observedText,
    identifiedExposure:before.findings.map((f:any)=>f.text),
    simulatedConsequence:`Under the stated simulation (oracle inflated ${before.scenario.targetMultiple}x, manipulation cost rate ${before.scenario.costRate*100}% of cycled notional): extraction $${Math.round(before.metrics.effectiveBorrow).toLocaleString()}, attacker profit $${Math.round(before.metrics.attackerProfit).toLocaleString()}, liquidation shortfall $${Math.round(before.metrics.liquidationShortfall).toLocaleString()}.`,
    verifiedVulnerability:'Not claimed. Aegis identifies exposure and simulates consequence; it does not claim a verified exploitable vulnerability without sufficient evidence of exploitability.'};
}
export async function finalize(report:any){
  const full={...report,sdfStandardsMap:SDF_MAP,sdfSource:SDF_SOURCE,reportId:'aegis-'+reportHash(report).slice(0,16),
    limits:['Advisory and verification only; Aegis does not block transactions on pools it does not operate.',
      'PASS means implemented tests passed under stated assumptions; never universally safe.',
      'AMM liquidity excluded; bid depth can be withdrawn. Numbers are actual data or explicitly defined simulations; no invented risk scores.']};
  const provisional=reportHash(full);
  const persistence=await persistReport(full,provisional);
  const history=compareWithPrevious(full);
  const complete={...full,persistence,history};
  const hash=reportHash(complete);
  await persistReport(complete,hash);
  return {...complete,reportHashSha256:hash};
}

