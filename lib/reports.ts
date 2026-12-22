// Structured report store: in-memory + JSON file when writable; Postgres if
// DATABASE_URL set and pg available. Keyed by canonical SHA-256 hash.
import { reportHash } from './evidence';
const mem=new Map<string,any>();
export async function saveReport(report:unknown,hash=reportHash(report)):Promise<string>{
  mem.set(hash,report);
  if(process.env.DATABASE_URL){
    try{const pg:any=await import(/* webpackIgnore: true */ 'pg' as any).catch(()=>null);
      if(pg?.default){const c=new pg.default.Client({connectionString:process.env.DATABASE_URL});
        await c.connect();
        await c.query('CREATE TABLE IF NOT EXISTS aegis_reports (hash text PRIMARY KEY, report jsonb, created_at timestamptz DEFAULT now())');
        await c.query('INSERT INTO aegis_reports(hash,report) VALUES($1,$2) ON CONFLICT(hash) DO NOTHING',[hash,JSON.stringify(report)]);
        await c.end();}}catch{/* structured store remains in-memory; never fail assessment on storage */}
  }
  return hash;
}
import { memoryGet, memoryReports } from './repository';
export const getReport=(hash:string)=>memoryGet(hash)??mem.get(hash)??null;
export const listReports=()=>memoryReports();
