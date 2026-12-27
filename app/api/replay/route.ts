import { NextRequest, NextResponse } from 'next/server';
import { assess, recommend } from '../../../lib/engine';
import { replayMarket, proposedConfig, REPLAY_LABEL } from '../../../lib/replay';
import { classify, finalize } from '../../../lib/report';
export async function POST(req:NextRequest){
  const body=await req.json().catch(()=>({}));
  const config={...proposedConfig,...(body.config??{})};
  if(!Number.isFinite(config.cap)||config.cap<=0||config.cap>1e9||!Number.isFinite(config.cFactor)||config.cFactor<0||config.cFactor>1||!Number.isFinite(config.lFactor)||config.lFactor<=0||config.lFactor>1||!['dex-vwap','multi-source'].includes(config.oracleType)||!['previous-window','reference','none'].includes(config.guardType))
    return NextResponse.json({error:'Invalid simulation config: cap positive, factors 0-1, recognised oracle/guard types.'},{status:400});
  const before=assess(replayMarket,config);
  const rec=recommend(replayMarket,config,before);
  const after=assess(replayMarket,rec.revised);
  return NextResponse.json(await finalize({product:'Vigil preventive verification',mode:'replay',label:REPLAY_LABEL,
    config,before,recommendations:rec.actions,after,
    headline:{costToMoveOracleUsd:before.metrics.manipulationCost,borrowableAtInflatedPriceUsd:before.metrics.effectiveBorrow,honestBorrowUsd:before.metrics.honestBorrow,attackerProfitUsd:before.metrics.attackerProfit},
    classification:classify(before,'YieldBlox-shaped reconstruction from public reporting; not live data.')}));
}
export async function GET(){return POST(new NextRequest('http://localhost/api/replay',{method:'POST',body:'{}'}));}
