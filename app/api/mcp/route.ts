import { NextResponse } from 'next/server';
import { handleMcp, MCP_TOOLS } from '../../../lib/mcp';
export const dynamic='force-dynamic';
export async function GET(){return NextResponse.json({name:'vigil-flags',transport:'MCP over HTTP JSON-RPC',endpoint:'/api/mcp',tools:MCP_TOOLS.map(t=>t.name),advisory:'Vigil flags and advises; it does not block transactions.'});}
export async function POST(req:Request){let body:any;try{body=await req.json();}catch{return NextResponse.json({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}},{status:400});}return NextResponse.json(await handleMcp(body));}
