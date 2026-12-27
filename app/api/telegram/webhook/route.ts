import { NextRequest, NextResponse } from 'next/server';
import { handleTelegramUpdate } from '../../../../lib/delivery';
export const dynamic='force-dynamic';
export async function POST(req:NextRequest){
  const secret=(process.env.TELEGRAM_WEBHOOK_SECRET||'').trim();
  if(!secret) return NextResponse.json({error:'Telegram webhook not configured'},{status:503});
  if(req.headers.get('x-telegram-bot-api-secret-token')!==secret)
    return NextResponse.json({error:'Invalid webhook secret'},{status:401});
  const update=await req.json().catch(()=>null);
  const r=await handleTelegramUpdate(update);
  return NextResponse.json({ok:true,...r});
}
