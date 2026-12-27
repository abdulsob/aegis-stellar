import {NextRequest,NextResponse} from 'next/server';
const hits=new Map<string,{n:number;t:number}>();
export async function POST(req:NextRequest){const ip=req.headers.get('x-forwarded-for')?.split(',')[0]||'local';const now=Date.now();const h=hits.get(ip);if(h&&now-h.t<60000&&h.n>=30)return NextResponse.json({error:'Rate limited'},{status:429});hits.set(ip,{n:h&&now-h.t<60000?h.n+1:1,t:h&&now-h.t<60000?h.t:now});
 const body=await req.json().catch(()=>({}));if(typeof body.path!=='string'||!body.path.startsWith('/')||body.path.length>200)return NextResponse.json({error:'Invalid path'},{status:400});return new NextResponse(null,{status:204})}
export async function GET(){return new NextResponse('<script>localStorage.setItem("vigil-analytics-opt-out","1");location.href="/privacy"</script>',{headers:{'Content-Type':'text/html'}})}
