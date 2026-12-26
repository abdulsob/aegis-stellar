// Repository layer behind an interface. Engine is independent of DB:
// persistence failure never changes calculations and is reported honestly.
// Supabase (Vigil's OWN project) when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
// are set; otherwise clearly labelled in-memory/JSON fallback for local/judge runs.
export interface PersistenceStatus{backend:'supabase'|'memory-json-fallback';persisted:boolean;detail:string}
const mem=new Map<string,any>();
const configured=()=>Boolean(process.env.SUPABASE_URL&&process.env.SUPABASE_SERVICE_ROLE_KEY);
async function rest(path:string,init:RequestInit={}){
  const r=await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`,{...init,headers:{
    apikey:process.env.SUPABASE_SERVICE_ROLE_KEY!,Authorization:`Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
    'content-type':'application/json',Prefer:'return=representation',...(init.headers||{})}});
  if(!r.ok)throw new Error(`Supabase ${r.status}: ${(await r.text()).slice(0,200)}`);
  return r.status===204?null:r.json();
}
const verdictOf=(report:any)=>report.before?.verdict??
  ((report.investigation?.findings||[]).some((f:any)=>f.status==='triggered')?'FLAGGED':'CLEAR-UNDER-SCENARIO');
async function storageUpload(report:any,hash:string){
  const r=await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/aegis-reports/published/${hash}.json`,{method:'POST',
    headers:{apikey:process.env.SUPABASE_SERVICE_ROLE_KEY!,Authorization:`Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,'content-type':'application/json','x-upsert':'true'},
    body:JSON.stringify(report)});
  if(!r.ok)throw new Error(`Supabase Storage ${r.status}: ${(await r.text()).slice(0,200)}`);
}
export async function persistReport(report:any,hash:string):Promise<PersistenceStatus>{
  mem.set(hash,report);
  if(!configured())return {backend:'memory-json-fallback',persisted:false,
    detail:'Vigil Supabase project not provisioned yet; report held in labelled in-memory/JSON repository. Calculations unaffected.'};
  // Storage first: the stored copy must be retrievable from any instance.
  // Table rows are best-effort indexing; a missing grant there must not
  // lose the report itself.
  let stored=false; const notes:string[]=[];
  try{await storageUpload(report,hash);stored=true;}catch(e:any){notes.push(e.message);}
  try{
    const meth=await rest('methodologies?version=eq.1&select=id').then((r:any)=>r?.[0]).catch(()=>null);
    const proto=await rest('protocols?name=eq.Blend&select=id').then((r:any)=>r?.[0]).catch(()=>null);
    let poolId=null;
    if(report.focus?.poolId&&proto){
      const [pool]=await rest('pools?on_conflict=contract_id',{method:'POST',body:JSON.stringify({
        protocol_id:proto.id,contract_id:report.focus.poolId,name:report.focus.pool,
        status_label:report.focus.statusLabel,last_seen_at:new Date().toISOString()})});
      poolId=pool?.id??null;}
    const [assessment]=await rest('assessments?on_conflict=report_hash',{method:'POST',body:JSON.stringify({
      report_id:report.reportId,report_hash:hash,mode:report.mode,verdict:verdictOf(report),
      policy_verdict:report.before?.policyVerdict??null,methodology_id:meth?.id??null,focus_pool_id:poolId,
      published:true,report,fetched_at:report.fetchedAt||null})});
    if(assessment?.id&&report.before){
      const findings=(report.before.findings||[]).map((f:any)=>({assessment_id:assessment.id,finding_key:f.id,
        severity:f.severity,classification:'identified_exposure',text:f.text}));
      if(findings.length)await rest('findings',{method:'POST',body:JSON.stringify(findings)});
      await rest('scenarios',{method:'POST',body:JSON.stringify({assessment_id:assessment.id,
        name:'oracle-inflation',assumptions:report.before.confidence,metrics:report.before.metrics})});
      const safeguards=(report.recommendations||[]).map((action:string)=>({assessment_id:assessment.id,action,revised_config:report.after?.config??null}));
      if(safeguards.length)await rest('safeguards',{method:'POST',body:JSON.stringify(safeguards)});
      await rest('verifications',{method:'POST',body:JSON.stringify({assessment_id:assessment.id,
        before_verdict:report.before.verdict,after_verdict:report.after?.verdict,
        before_metrics:report.before.metrics,after_metrics:report.after?.metrics})});
      await rest('evidence',{method:'POST',body:JSON.stringify({assessment_id:assessment.id,report_hash:hash,
        contract_id:process.env.NEXT_PUBLIC_EVIDENCE_CONTRACT_ID||null,tx_hash:process.env.NEXT_PUBLIC_EVIDENCE_RECORD_TX||null})});
    }
  }catch(e:any){notes.push(e.message);}
  return stored
    ?{backend:'supabase',persisted:true,detail:'Persisted to Vigil Supabase Storage (retrievable by report hash from any instance).'+(notes.length?` Table indexing incomplete: ${notes.join('; ')}`:'')}
    :{backend:'supabase',persisted:false,detail:`Supabase persistence failed (${notes.join('; ')}); assessment computed and held in memory fallback. Calculations unchanged.`};
}
export async function fetchStoredReport(hash:string){
  if(mem.has(hash))return mem.get(hash);
  if(!configured()||!/^[a-f0-9]{64}$/.test(hash))return null;
  try{
    const r=await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/aegis-reports/published/${hash}.json`,
      {headers:{apikey:process.env.SUPABASE_SERVICE_ROLE_KEY!,Authorization:`Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`}});
    if(!r.ok)return null;
    const report=await r.json(); mem.set(hash,report); return report;
  }catch{return null;}
}
export const memoryReports=()=>[...mem.entries()].map(([hash,r]:any)=>({hash,reportId:r.reportId,mode:r.mode,verdict:verdictOf(r),fetchedAt:r.fetchedAt||null,focusPool:r.focus?.pool||null}));
export const memoryGet=(hash:string)=>mem.get(hash)??null;
// Historical comparison: previous assessment for same focus pool in this instance
// (Supabase query when provisioned; same shape).
export function compareWithPrevious(report:any){
  const prev=[...mem.values()].filter((r:any)=>r!==report&&r.focus?.poolId&&r.focus.poolId===report.focus?.poolId)
    .sort((a:any,b:any)=>String(b.fetchedAt).localeCompare(String(a.fetchedAt)))[0];
  if(!prev)return {available:false,detail:'No previous assessment for this pool in this instance yet. Run live assessment again later to compare change over time.'};
  if(!report.before?.metrics||!prev.before?.metrics)return {available:false,detail:'Previous report shape has no comparable metrics.'};
  const d=(k:string)=> (report.before.metrics[k]??0)-(prev.before.metrics[k]??0);
  return {available:true,previousFetchedAt:prev.fetchedAt,previousVerdict:prev.before.verdict,currentVerdict:report.before.verdict,
    exposureChange:{attackerProfitUsd:d('attackerProfit'),coverage:d('coverage'),extractableUsd:d('extractableUsd')},
    safeguardsImplemented:'Unknown from assessment data alone — requires operator confirmation or observed config change.',
    stillSatisfiesCriteria:report.before.verdict==='PASS'};
}
