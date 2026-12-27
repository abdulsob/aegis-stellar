import { NextRequest, NextResponse } from 'next/server';
import { compareReports } from '../../../lib/bughunt';
import { getReport } from '../../../lib/reports';
import { fetchStoredReport } from '../../../lib/repository';
export const dynamic='force-dynamic';
export async function POST(req:NextRequest){
  try{ const body=await req.json().catch(()=>({}));
    const a=body.a||(body.hashA?(getReport(body.hashA)||await fetchStoredReport(body.hashA)):null);
    const b=body.b||(body.hashB?(getReport(body.hashB)||await fetchStoredReport(body.hashB)):null);
    if(!a||!b) return NextResponse.json({error:'Two reports/configurations required (a/b objects or hashA/hashB of stored reports).'},{status:400});
    return NextResponse.json(compareReports(a,b));
  }catch(e:any){return NextResponse.json({error:'Compare failed',detail:e.message},{status:400});}
}
