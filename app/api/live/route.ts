import { NextResponse } from 'next/server';
import { liveAssessment } from '../../../lib/live';
import { classify, finalize } from '../../../lib/report';
import { buildDistinctive } from '../../../lib/distinctive';
import { loadFlags, listRecordedFlags, listSnapshotHistory } from '../../../lib/flags';
export const dynamic='force-dynamic'; export const maxDuration=60;
export async function GET(){
  try{const [live]=await Promise.all([liveAssessment(),loadFlags().catch(()=>null)]);
    const distinctive=buildDistinctive(live,
      {flags:listRecordedFlags(),snapshots:listSnapshotHistory()});
    const report=await finalize({product:'Vigil preventive verification',mode:'live',...live,distinctive,
      classification:classify(live.before,`Live Blend pools verified ${live.fetchedAt}; focus ${live.focus?.pool} USTRY c-factor ${live.focus?.cFactor}, cap ${live.focus?.supplyCap}, oracle $${live.focus?.oraclePrice}; Horizon best bid $${live.observed.bestBid?.price}, ${live.observed.bidLevels} bid levels, latest USTRY/USDC trade ${live.observed.latestTradeTs}.`)});
    return NextResponse.json(report);
  }catch(e:any){return NextResponse.json({error:'Live assessment failed',detail:e.message},{status:502});}
}
