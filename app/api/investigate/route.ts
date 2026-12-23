import { NextRequest, NextResponse } from 'next/server';
import { investigate, followUpSmart } from '../../../lib/investigate';
export const dynamic='force-dynamic'; export const maxDuration=60;
export async function POST(req:NextRequest){
  try{
    const body=await req.json().catch(()=>({}));
    if(body.question) return NextResponse.json(await followUpSmart(body.question,body.context||{}));
    return NextResponse.json(await investigate(body.query||''));
  }catch(e:any){return NextResponse.json({error:'Investigation failed',detail:e.message},{status:400});}
}
