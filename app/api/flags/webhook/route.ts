import { NextRequest, NextResponse } from 'next/server';
import { subscribeWebhook, deliveryStatus } from '../../../../lib/scoreboard';
export const dynamic='force-dynamic';
// Walletless flag delivery: subscribe an https webhook, new material flags POST as JSON.
export async function POST(req:NextRequest){
  try{ const body=await req.json().catch(()=>({}));
    return NextResponse.json(await subscribeWebhook(body.url||'', body.target||'*'));
  }catch(e:any){return NextResponse.json({error:e.message},{status:400});}
}
export async function GET(){ return NextResponse.json(deliveryStatus()); }
