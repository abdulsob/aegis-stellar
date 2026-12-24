// Vigil MCP flag feed: agents and operators get flagged inside their own tools.
// Advisory only: tools read flags/scoreboard, watch a target, or trigger a
// recheck. No tool blocks a transaction or moves funds.
import { loadFlags, subscribeWatch, recheck } from './flags.ts';
export const MCP_TOOLS=[
 {name:'vigil_flags',description:'List current Vigil flags (material Stellar DeFi risk changes), optionally filtered by severity or target. Advisory flagging, not enforcement.',inputSchema:{type:'object',properties:{severity:{type:'string',enum:['medium','high','critical']},target:{type:'string'},limit:{type:'number'}}}},
 {name:'vigil_scoreboard',description:'Public Vigil scoreboard: flags raised, standing critical, graded outcomes, false-flag rate. Ungraded flags are never counted as hits.',inputSchema:{type:'object',properties:{}}},
 {name:'vigil_flag_card',description:'Shareable flag card text and action packet for one flag id.',inputSchema:{type:'object',properties:{id:{type:'string'}},required:['id']}},
 {name:'vigil_watch',description:'Watch a Stellar pool, protocol or contract (C...) walletless so Vigil flags material changes.',inputSchema:{type:'object',properties:{target:{type:'string'}},required:['target']}},
 {name:'vigil_recheck',description:'Recheck watched targets live now and return any new material flags.',inputSchema:{type:'object',properties:{}}},
];
const sevRank:any={medium:1,high:2,critical:3};
export async function callMcpTool(name:string,args:any={},deps:any={}){
 const load=deps.loadFlags||loadFlags, watch=deps.subscribeWatch||subscribeWatch, re=deps.recheck||recheck;
 if(name==='vigil_flags'){const d=await load();let f=d.flags||[];
  if(args.severity)f=f.filter((x:any)=>sevRank[x.severity]>=sevRank[args.severity]);
  if(args.target)f=f.filter((x:any)=>String(x.target).toLowerCase().includes(String(args.target).toLowerCase()));
  return {flags:f.slice(0,Math.min(50,args.limit||20)),advisory:'Vigil flags and advises; it does not block transactions.'};}
 if(name==='vigil_scoreboard'){const d=await load();return {scoreboard:d.scoreboard,proof:d.proof};}
 if(name==='vigil_flag_card'){const d=await load();const f=(d.flags||[]).find((x:any)=>x.id===args.id);
  if(!f)throw new Error('Flag not found: '+args.id);return {flag:f,shareCard:f.shareCard,packet:f.packet};}
 if(name==='vigil_watch'){if(!args.target)throw new Error('target required');return watch(String(args.target));}
 if(name==='vigil_recheck'){return re({});}
 throw new Error('Unknown tool: '+name);
}
export async function handleMcp(body:any,deps:any={}){
 const id=body?.id??null;
 const ok=(result:any)=>({jsonrpc:'2.0',id,result});
 try{
  if(body?.method==='initialize')return ok({protocolVersion:'2024-11-05',capabilities:{tools:{}},serverInfo:{name:'vigil-flags',version:'1.0.0'},instructions:'Get flagged before Stellar DeFi risk becomes reality. Advisory only, never enforcement.'});
  if(body?.method==='tools/list')return ok({tools:MCP_TOOLS});
  if(body?.method==='tools/call'){const r=await callMcpTool(body.params?.name,body.params?.arguments||{},deps);
   return ok({content:[{type:'text',text:JSON.stringify(r,null,2)}],structuredContent:r});}
  if(body?.method==='ping')return ok({});
  return {jsonrpc:'2.0',id,error:{code:-32601,message:'Method not found: '+body?.method}};
 }catch(e:any){return {jsonrpc:'2.0',id,error:{code:-32000,message:e.message}};}
}
