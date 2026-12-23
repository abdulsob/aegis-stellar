import { NextRequest, NextResponse } from 'next/server';
import { recheck } from '../../../../lib/flags';
export const dynamic='force-dynamic'; export const maxDuration=60;
// Cron-compatible scheduled recheck. CRON_SECRET bearer enforced when set
// (Vercel cron sends it automatically when configured).
async function run(req:NextRequest){
  const secret=process.env.CRON_SECRET;
  if(secret && req.headers.get('authorization')!==`Bearer ${secret}`)
    return NextResponse.json({error:'Unauthorized'},{status:401});
  try{ return NextResponse.json(await recheck({specimen:req.nextUrl.searchParams.get('specimen')==='1'})); }
  catch(e:any){return NextResponse.json({error:'Recheck failed',detail:e.message},{status:502});}
}
export const GET=run; export const POST=run;
