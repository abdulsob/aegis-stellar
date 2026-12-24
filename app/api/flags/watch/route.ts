import { NextRequest, NextResponse } from 'next/server';
import { subscribeWatch } from '../../../../lib/flags';
import { ownerFromRequest, saveAccountItem } from '../../../../lib/account';
export const dynamic='force-dynamic';
// Watch walletless, or signed in to save it to your account.
export async function POST(req:NextRequest){
  try{ const body=await req.json().catch(()=>({}));
    const owner=await ownerFromRequest(req);
    const out=await subscribeWatch(body.target||'',body.label||'',owner);
    if(owner) await saveAccountItem({id:owner.userId,email:owner.email},'watch',out.subscribed.target,{kind:out.subscribed.kind});
    return NextResponse.json(out);
  }catch(e:any){return NextResponse.json({error:e.message},{status:400});}
}
