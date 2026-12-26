import { NextRequest, NextResponse } from 'next/server';
import { verifyReport, EVIDENCE_REGISTRY } from '../../../lib/evidence';
import { fetchStoredReport } from '../../../lib/repository';
// Verify a report against its hash (tamper => valid:false), or fetch registry info.
export async function POST(req:NextRequest){
  const body=await req.json().catch(()=>({}));
  if(body.report&&body.hash)return NextResponse.json({...verifyReport(body.report,body.hash),registry:EVIDENCE_REGISTRY});
  if(body.hash){const r=await fetchStoredReport(body.hash);return NextResponse.json(r?{...verifyReport(r,body.hash),registry:EVIDENCE_REGISTRY}:{valid:false,meaning:'No stored report for that hash in this instance.',registry:EVIDENCE_REGISTRY});}
  return NextResponse.json({error:'Send {report,hash} or {hash}'},{status:400});
}
export async function GET(){return NextResponse.json({registry:EVIDENCE_REGISTRY,how:'POST {report,hash}; tampered reports return valid:false.'});}
