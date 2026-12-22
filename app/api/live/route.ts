import { NextResponse } from 'next/server';
import { liveAssessment } from '../../../lib/live';
import { classify, finalize } from '../../../lib/report';
export const dynamic='force-dynamic'; export const maxDuration=60;
export async function GET(){
  try{const live=await liveAssessment();
    const report=await finalize({product:'Aegis preventive verification',mode:'live',...live,
      classification:classify(live.before,`Live Blend pools verified ${live.fetchedAt}; focus ${live.focus?.pool} USTRY c-factor ${live.focus?.cFactor}, cap ${live.focus?.supplyCap}, oracle $${live.focus?.oraclePrice}; Horizon best bid $${live.observed.bestBid?.price}, ${live.observed.bidLevels} bid levels, latest USTRY/USDC trade ${live.observed.latestTradeTs}.`)});
    return NextResponse.json(report);
  }catch(e:any){return NextResponse.json({error:'Live assessment failed',detail:e.message},{status:502});}
}
