import { NextResponse, type NextRequest } from 'next/server';
const hits=new Map<string,{n:number,t:number}>();
export async function proxy(req:NextRequest){
 if(!req.nextUrl.pathname.startsWith('/api/')) return NextResponse.next();
 const ip=req.headers.get('x-forwarded-for')?.split(',')[0]||'local';
 const key=`${ip}:${req.nextUrl.pathname}`; const now=Date.now(); const h=hits.get(key);
 const limit=req.method==='GET'?120:30;
 if(h&&now-h.t<60000&&h.n>=limit) return NextResponse.json({error:'Rate limited'},{status:429});
 hits.set(key,{n:h&&now-h.t<60000?h.n+1:1,t:h&&now-h.t<60000?h.t:now});
 const len=Number(req.headers.get('content-length')||0);
 if(len>1000000) return NextResponse.json({error:'Request too large'},{status:413});
 if(req.method==='POST'&&(req.headers.get('content-type')||'').includes('application/json')){
   try{const body=await req.clone().json(); if(body&&typeof body==='object'&&'website' in body&&body.website) return NextResponse.json({error:'Invalid submission'},{status:400});}catch{}
 }
 return NextResponse.next();
}
export const config={matcher:'/api/:path*'};
