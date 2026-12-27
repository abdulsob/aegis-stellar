const hits=new Map<string,{n:number;t:number}>();
export function rateLimited(req:Request,limit=30){const ip=req.headers.get('x-forwarded-for')?.split(',')[0]||'local';const now=Date.now();const h=hits.get(ip);if(h&&now-h.t<60000&&h.n>=limit)return true;hits.set(ip,{n:h&&now-h.t<60000?h.n+1:1,t:h&&now-h.t<60000?h.t:now});return false}
export function validConfig(c:any){return c&&Number.isFinite(c.cap)&&c.cap>0&&c.cap<=10000000&&Number.isFinite(c.cFactor)&&c.cFactor>=0&&c.cFactor<=1}
