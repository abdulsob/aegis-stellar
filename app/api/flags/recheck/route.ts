import { NextRequest, NextResponse } from 'next/server';
import { recheck } from '../../../../lib/flags';
export const dynamic='force-dynamic'; export const maxDuration=60;
// Cron-compatible scheduled recheck of every watchlist target (bounded).
// Optional explicit targets: POST {targets:[...]} or GET ?target=a&target=b.
// CRON_SECRET bearer enforced when set (Vercel cron sends it automatically).
async function run(req:NextRequest){
  const secret=process.env.CRON_SECRET;
  if(secret && req.headers.get('authorization')!==`Bearer ${secret}`)
    return NextResponse.json({error:'Unauthorized'},{status:401});
  try{
    const body=req.method==='POST'?await req.json().catch(()=>({})): {};
    const targets=Array.isArray(body.targets)?body.targets
      :req.nextUrl.searchParams.getAll('target');
    return NextResponse.json(await recheck({
      specimen:req.nextUrl.searchParams.get('specimen')==='1'||body.specimen===true,
      targets:targets.length?targets:undefined}));
  }catch(e:any){return NextResponse.json({error:'Recheck failed',detail:e.message},{status:502});}
}
export const GET=run; export const POST=run;
