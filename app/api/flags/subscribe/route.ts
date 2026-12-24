import { NextRequest, NextResponse } from 'next/server';
import { subscribeDelivery, unsubscribeDelivery, deliveryChannelsStatus } from '../../../../lib/delivery';
export const dynamic='force-dynamic';
// Walletless delivery subscribe: channel + target + severity + pool.
export async function POST(req:NextRequest){
  try{ return NextResponse.json(await subscribeDelivery(await req.json().catch(()=>({})))); }
  catch(e:any){ return NextResponse.json({error:e.message},{status:400}); }
}
export async function DELETE(req:NextRequest){
  try{ const b=await req.json().catch(()=>({}));
    return NextResponse.json(await unsubscribeDelivery(b.id||'',b.token||'')); }
  catch(e:any){ return NextResponse.json({error:e.message},{status:400}); }
}
export async function GET(){ return NextResponse.json(deliveryChannelsStatus()); }
