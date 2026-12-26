import { NextRequest, NextResponse } from 'next/server';
import { investigateBlendTestnetPool, BLEND_TESTNET_REFERENCE } from '../../../lib/blend-testnet';
import { finalize } from '../../../lib/report';
export const dynamic='force-dynamic'; export const maxDuration=60;
// Default: live Blend investigation on Stellar Testnet. The former endpoint
// served a Mainnet assessment under a Testnet product configuration; it now
// fails closed — Mainnet is available only as an explicitly labelled
// historical specimen (?specimen=historical-mainnet), never substituted.
export async function GET(req:NextRequest){
  const specimen=req.nextUrl.searchParams.get('specimen');
  if(specimen==='historical-mainnet'){
    try{
      const { liveAssessment } = await import('../../../lib/live');
      const { buildDistinctive } = await import('../../../lib/distinctive');
      const { classify } = await import('../../../lib/report');
      const { MAINNET_HISTORICAL } = await import('../../../lib/investigation');
      const live:any=await liveAssessment();
      const report=await finalize({product:'Vigil preventive verification',mode:'historical-mainnet-specimen',
        historical:true, networkIdentity:MAINNET_HISTORICAL, ...live,
        distinctive:buildDistinctive(live,{}),
        classification:classify(live.before,`HISTORICAL Mainnet specimen (Orbit/USTRY), labelled; not Testnet data. Focus ${live.focus?.pool}, fetched ${live.fetchedAt}.`)});
      return NextResponse.json(report);
    }catch(e:any){return NextResponse.json({error:'Historical specimen read failed',detail:e.message,
      network:'Stellar Mainnet (historical specimen)'},{status:502});}
  }
  if(specimen) return NextResponse.json({error:'Unknown specimen',
    detail:'Only ?specimen=historical-mainnet is recognised; default is the live Testnet investigation.'},{status:400});
  try{
    const result:any=await investigateBlendTestnetPool(BLEND_TESTNET_REFERENCE,'Blend Testnet reference pool');
    const report=await finalize({product:'Vigil preventive verification',mode:'live-testnet',
      network:'Stellar Testnet', fetchedAt:result.evidence.fetchedAt, ...result});
    return NextResponse.json(report);
  }catch(e:any){return NextResponse.json({error:'Testnet live investigation failed',detail:e.message,
    network:'Stellar Testnet',status:'fail-closed',
    detail2:'No Mainnet data is substituted when the Testnet read fails.'},{status:503});}
}
