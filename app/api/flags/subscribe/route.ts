import { NextRequest, NextResponse } from 'next/server';
import { subscribeDelivery, unsubscribeDelivery, deliveryChannelsStatus } from '../../../../lib/delivery';
import { ownerFromRequest, saveAccountItem } from '../../../../lib/account';
export const dynamic='force-dynamic';
// Walletless delivery subscribe: channel + target + severity + pool.
export async function POST(req:NextRequest){
  try{ const owner=await ownerFromRequest(req);
    const out=await subscribeDelivery(await req.json().catch(()=>({})),owner);
    if(owner) await saveAccountItem({id:owner.userId,email:owner.email},'delivery',out.subscribed.id,
      {id:out.subscribed.id,channel:out.subscribed.channel,pool:out.subscribed.pool,minSeverity:out.subscribed.minSeverity});
    return NextResponse.json(out); }
  catch(e:any){ return NextResponse.json({error:e.message},{status:400}); }
}
export async function DELETE(req:NextRequest){
  try{ const b=await req.json().catch(()=>({}));
    return NextResponse.json(await unsubscribeDelivery(b.id||'',b.token||'')); }
  catch(e:any){ return NextResponse.json({error:e.message},{status:400}); }
}
export async function GET(){ return NextResponse.json(deliveryChannelsStatus()); }
