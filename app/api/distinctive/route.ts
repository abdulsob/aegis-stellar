import { NextRequest, NextResponse } from 'next/server';
import { investigate } from '../../../lib/investigate';
import { buildClearance } from '../../../lib/clearance';
import { loadFlags, listRecordedFlags } from '../../../lib/flags';
export const dynamic='force-dynamic'; export const maxDuration=60;
// Pre-change clearance + operator sign-off for any target (?target=...),
// default Blend Testnet reference pool. Advisory only.
export async function GET(req:NextRequest){
  try{
    const target=req.nextUrl.searchParams.get('target')||'Blend';
    const [result]=await Promise.all([investigate(target),loadFlags().catch(()=>null)]);
    const investigation=(result as any).investigation;
    if(!investigation) return NextResponse.json({error:'No investigation for target',
      detail:'Clearance needs an investigable Testnet target; unknown targets are never cleared.',
      network:'Stellar Testnet'},{status:422});
    return NextResponse.json(buildClearance(investigation,{flags:listRecordedFlags()}));
  }catch(e:any){return NextResponse.json({error:'Clearance failed',detail:e.message,
    network:'Stellar Testnet'},{status:502});}
}
