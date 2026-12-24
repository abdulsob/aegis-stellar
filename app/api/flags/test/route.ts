import { NextRequest, NextResponse } from 'next/server';
import { testDelivery } from '../../../../lib/delivery';
export const dynamic='force-dynamic';
export async function POST(req:NextRequest){
  try{ const b=await req.json().catch(()=>({}));
    return NextResponse.json(await testDelivery(b.id||'',b.token||'')); }
  catch(e:any){ return NextResponse.json({error:e.message},{status:400}); }
}
