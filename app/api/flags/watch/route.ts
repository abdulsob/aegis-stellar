import { NextRequest, NextResponse } from 'next/server';
import { subscribeWatch } from '../../../../lib/flags';
export const dynamic='force-dynamic';
export async function POST(req:NextRequest){
  try{ const body=await req.json().catch(()=>({}));
    return NextResponse.json(await subscribeWatch(body.target||'',body.label||''));
  }catch(e:any){return NextResponse.json({error:e.message},{status:400});}
}
