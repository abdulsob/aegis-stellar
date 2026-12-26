import { NextRequest, NextResponse } from 'next/server';
import { listReports } from '../../../lib/reports';
import { fetchStoredReport } from '../../../lib/repository';
export const dynamic='force-dynamic';
// GET /api/reports -> session report list. GET /api/reports?hash=... -> the
// stored report JSON itself, so every listed report is openable.
export async function GET(req:NextRequest){
  const hash=req.nextUrl.searchParams.get('hash');
  if(hash){
    const report=await fetchStoredReport(hash);
    if(!report)return NextResponse.json({error:'No stored report for that hash in this session.'},{status:404});
    return NextResponse.json(report);
  }
  return NextResponse.json({reports:listReports(),storage:(process.env.SUPABASE_URL&&process.env.SUPABASE_SERVICE_ROLE_KEY)?'Vigil Supabase Postgres + Storage':'Labelled in-memory/JSON fallback — Vigil Supabase project not provisioned yet'});
}
