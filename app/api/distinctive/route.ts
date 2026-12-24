import { NextResponse } from 'next/server';
import { liveAssessment } from '../../../lib/live';
import { buildDistinctive } from '../../../lib/distinctive';
import { loadFlags, listRecordedFlags, listSnapshotHistory } from '../../../lib/flags';
export const dynamic='force-dynamic'; export const maxDuration=60;
// Vigil distinctive layer from the live Orbit focus snapshot: distance to
// danger per standing check, blast radius, what-changed timeline from
// recorded snapshots/flags, and the operator sign-off packet. Advisory only;
// conditional wording throughout, no prevention or active-exploit claim.
export async function GET(){
  try{
    const [live] = await Promise.all([liveAssessment(), loadFlags().catch(()=>null)]);
    return NextResponse.json(buildDistinctive(live,
      { flags: listRecordedFlags(), snapshots: listSnapshotHistory() }));
  }catch(e:any){return NextResponse.json({error:'Distinctive assessment failed',detail:e.message},{status:502});}
}
