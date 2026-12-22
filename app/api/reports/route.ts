import { NextRequest, NextResponse } from 'next/server';
import { listReports, getReport } from '../../../lib/reports';
export const dynamic='force-dynamic';
// GET /api/reports -> session report list. GET /api/reports?hash=... -> the
// stored report JSON itself, so every listed report is openable.
export async function GET(req:NextRequest){
  const hash=req.nextUrl.searchParams.get('hash');
  if(hash){
    const report=getReport(hash);
    if(!report)return NextResponse.json({error:'No stored report for that hash in this session.'},{status:404});
    return NextResponse.json(report);
  }
  return NextResponse.json({reports:listReports(),storage:(process.env.SUPABASE_URL&&process.env.SUPABASE_SERVICE_ROLE_KEY)?'Aegis Supabase Postgres + Storage':'Labelled in-memory/JSON fallback — Aegis Supabase project not provisioned yet'});
}
