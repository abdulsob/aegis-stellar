import { NextRequest, NextResponse } from 'next/server';
import { assess, recommend } from '../../../lib/engine';
import { replayMarket, proposedConfig, REPLAY_LABEL } from '../../../lib/replay';
import { classify, finalize } from '../../../lib/report';
export async function POST(req:NextRequest){
  const body=await req.json().catch(()=>({}));
  const config={...proposedConfig,...(body.config??{})};
  const before=assess(replayMarket,config);
  const rec=recommend(replayMarket,config,before);
  const after=assess(replayMarket,rec.revised);
  return NextResponse.json(await finalize({product:'Aegis preventive verification',mode:'replay',label:REPLAY_LABEL,
    config,before,recommendations:rec.actions,after,
    headline:{costToMoveOracleUsd:before.metrics.manipulationCost,borrowableAtInflatedPriceUsd:before.metrics.effectiveBorrow,honestBorrowUsd:before.metrics.honestBorrow,attackerProfitUsd:before.metrics.attackerProfit},
    classification:classify(before,'YieldBlox-shaped reconstruction from public reporting; not live data.')}));
}
export async function GET(){return POST(new NextRequest('http://localhost/api/replay',{method:'POST',body:'{}'}));}
