// Vigil flag delivery wherever the user wants it: in-app, https webhook,
// Discord webhook, Slack webhook, Telegram, email (Resend env route or
// RSS/mailto), RSS/Atom, API JSON. Walletless subscribe, severity + pool
// filters, test flag, delivery log, unsubscribe by token.
// SSRF: https only, no localhost/private/metadata literal hosts, redirects
// not followed. Secrets: Telegram bot token from env TELEGRAM_BOT_TOKEN, or
// user token stored AES-256-GCM encrypted only when DELIVERY_ENCRYPTION_KEY
// is set; never logged, never returned.
import { createHash, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { actionPacket, flagHash, shareCard } from './scoreboard.ts';

export const CHANNELS = ['in-app','webhook','discord','slack','telegram','email','rss'] as const;
export type Channel = typeof CHANNELS[number];
export interface Sub { id:string; channel:Channel; target:string; pool:string; minSeverity:string;
  at:string; tokenHash:string; secretEnc?:string|null; active:boolean;
  userId?:string|null; userEmail?:string|null }
const subs: Sub[] = []; const log: any[] = [];
let persistence = 'labelled in-memory (apply migration 202612240006 for Supabase persistence)';
const SEV: Record<string,number> = { medium:1, high:2, critical:3 };
export const resetDeliveryForTests=()=>{subs.length=0;log.length=0;};

export function validateHttpsUrl(raw:string){
  let u:URL; try{u=new URL(raw);}catch{throw new Error('Target must be a valid https URL.');}
  if(u.protocol!=='https:') throw new Error('Only https targets are allowed.');
  const h=u.hostname.toLowerCase();
  if(h==='localhost'||h.endsWith('.local')||h.endsWith('.internal')||h==='metadata.google.internal')
    throw new Error('Internal addresses are not allowed.');
  const m=h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if(m){const [a,b]=[+m[1],+m[2]];
    if(a===10||a===127||a===0||(a===172&&b>=16&&b<=31)||(a===192&&b===168)||(a===169&&b===254)||a>=224)
      throw new Error('Private/internal IP addresses are not allowed.');}
  if(h.includes(':')) throw new Error('IP-literal targets are not allowed; use a public hostname.');
  if(u.username||u.password) throw new Error('URLs with embedded credentials are not allowed.');
  return u;
}
function validateTarget(channel:Channel,target:string){
  const t=(target||'').trim();
  if(channel==='in-app'||channel==='rss') return channel;
  if(channel==='webhook') return validateHttpsUrl(t).toString();
  if(channel==='discord'){const u=validateHttpsUrl(t);
    if(!/(^|\.)discord(app)?\.com$/.test(u.hostname)||!u.pathname.includes('/api/webhooks/'))
      throw new Error('Discord target must be a discord.com/api/webhooks/… URL.'); return u.toString();}
  if(channel==='slack'){const u=validateHttpsUrl(t);
    if(u.hostname!=='hooks.slack.com') throw new Error('Slack target must be a hooks.slack.com webhook URL.'); return u.toString();}
  if(channel==='telegram'){ const n=t.replace(/^https?:\/\/t\.me\//i,'').replace(/^t\.me\//i,'');
    if(/^-?\d{5,20}$/.test(n)) return n;
    if(/^@[A-Za-z0-9_]{5,32}$/.test(n)) return n;
    if(/^[A-Za-z0-9_]{5,32}$/.test(n)) throw new Error('Telegram personal usernames cannot receive bot messages. Press Start in the Vigil bot, copy the numeric chat id it replies with, and paste that here. @name works only for a public channel/supergroup.');
    throw new Error('Telegram target must be your numeric chat id (press Start in the Vigil bot to get it) or a public @channel.');}
  if(channel==='email'){ if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) throw new Error('Email target must be a valid email address.'); return t.toLowerCase();}
  throw new Error('Unknown channel.');
}
// AES-256-GCM for user-supplied bot tokens; key from env only.
// DELIVERY_ENCRYPTION_KEY must be 32 random bytes, base64/base64url or 64-char hex
// (generate: openssl rand -base64 32). Weak/short keys are rejected, never hashed up.
export function deliveryEncryptionKey():Buffer|null{
  const raw=(process.env.DELIVERY_ENCRYPTION_KEY||'').trim(); if(!raw) return null;
  if(/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw,'hex');
  try{const b=Buffer.from(raw.replace(/-/g,'+').replace(/_/g,'/'),'base64');
    if(b.length===32) return b;}catch{}
  throw new Error('DELIVERY_ENCRYPTION_KEY must be 32 random bytes in base64 (openssl rand -base64 32) or 64-char hex. Token not stored.');
}
const telegramTokenOk=(t?:string)=>!!t&&/^\d{5,20}:[A-Za-z0-9_-]{20,}$/.test(t.trim());
export function deliveryEnvStatus(){
  let encryption='not configured';
  try{encryption=deliveryEncryptionKey()?'configured (32-byte key)':'not configured';}
  catch{encryption='INVALID: must be 32 random bytes base64/hex';}
  const from=(process.env.VIGIL_EMAIL_FROM||'').trim();
  const fromOk=/^[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+$/.test(from.replace(/^.*<|>.*$/g,''));
  return {
    telegramBot:telegramTokenOk(process.env.TELEGRAM_BOT_TOKEN)?'configured':'not configured (needs a Vigil bot token from BotFather; do not reuse another product bot)',
    deliveryEncryption:encryption,
    email:!process.env.RESEND_API_KEY?'not configured (needs RESEND_API_KEY)'
      :from&&fromOk&&!/resend\.dev>?$/i.test(from)?'Resend configured with custom from (domain must be verified in Resend)'
      :'Resend key set but VIGIL_EMAIL_FROM missing/test sender: onboarding@resend.dev can only email the Resend account owner; verify a domain to email subscribers',
  };
}
function encSecret(secret:string){
  const k=deliveryEncryptionKey();
  if(!k) throw new Error('Your own bot token cannot be stored securely yet. Nothing was stored.');
  const iv=randomBytes(12);
  const c=createCipheriv('aes-256-gcm',k,iv);
  const ct=Buffer.concat([c.update(secret,'utf8'),c.final()]);
  return [iv.toString('base64'),c.getAuthTag().toString('base64'),ct.toString('base64')].join('.');
}
function decSecret(enc:string){
  let k:Buffer|null; try{k=deliveryEncryptionKey();}catch{return null;} if(!k) return null;
  try{const [iv,tag,ct]=enc.split('.').map(s=>Buffer.from(s,'base64'));
    const d=createDecipheriv('aes-256-gcm',k,iv);
    d.setAuthTag(tag); return Buffer.concat([d.update(ct),d.final()]).toString('utf8');}catch{return null;}
}
async function supa(method:string,path:string,body?:any){
  if(!process.env.SUPABASE_URL||!process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  try{const r=await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`,{method,signal:AbortSignal.timeout(8000),
    headers:{apikey:process.env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
    'content-type':'application/json',Prefer:'resolution=merge-duplicates,return=minimal'},
    body:body?JSON.stringify(body):undefined});
    if(r.ok){persistence='Supabase aegis_delivery_subscriptions/aegis_delivery_log persisted';
      return method==='GET'?await r.json().catch(()=>[]):true;}
    persistence='labelled in-memory (delivery tables unavailable; apply migration 202612240006)';return null;
  }catch{return null;}
}
export async function loadDelivery(){
  const rows=await supa('GET','aegis_delivery_subscriptions?select=*&active=eq.true&limit=100');
  if(Array.isArray(rows)) for(const r of rows) if(!subs.some(s=>s.id===r.sub_id))
    subs.push({id:r.sub_id,channel:r.channel,target:r.target,pool:r.pool,minSeverity:r.min_severity,
      at:r.created_at,tokenHash:r.token_hash,secretEnc:r.secret_enc,active:true,
      userId:r.user_id||null,userEmail:r.user_email||null});
  return subs.length;
}
export async function subscribeDelivery(input:any, owner?:{userId:string;email:string}|null){
  await loadDelivery();
  const channel=input?.channel as Channel;
  if(!CHANNELS.includes(channel)) throw new Error(`Channel must be one of: ${CHANNELS.join(', ')}.`);
  const target=validateTarget(channel,input?.target||'');
  const pool=(input?.pool||'*').trim()||'*';
  const minSeverity=['medium','high','critical'].includes(input?.minSeverity)?input.minSeverity:'medium';
  if(subs.filter(s=>s.active).length>=100) throw new Error('Delivery subscriptions bounded at 100.');
  let secretEnc:string|null=null;
  if(channel==='telegram'&&input?.botToken) secretEnc=encSecret(String(input.botToken));
  if(channel==='telegram'&&!secretEnc&&!telegramTokenOk(process.env.TELEGRAM_BOT_TOKEN))
    throw new Error('Telegram delivery is not switched on yet. Choose another channel for now — nothing was stored.');
  const token=randomBytes(24).toString('base64url');
  const sub:Sub={id:randomBytes(8).toString('hex'),channel,target,pool,minSeverity,
    at:new Date().toISOString(),tokenHash:createHash('sha256').update(token).digest('hex'),secretEnc,active:true,
    userId:owner?.userId||null,userEmail:owner?.email||null};
  subs.push(sub);
  const row:any={sub_id:sub.id,channel,target,pool,
    min_severity:minSeverity,token_hash:sub.tokenHash,secret_enc:secretEnc,active:true,created_at:sub.at};
  if(owner){ row.user_id=owner.userId; row.user_email=owner.email; }
  const savedRow=await supa('POST','aegis_delivery_subscriptions',row);
  if(!savedRow&&owner){ const {user_id,user_email,...rest}=row;
    await supa('POST','aegis_delivery_subscriptions',rest); }
  return { subscribed:{id:sub.id,channel,pool,minSeverity,
      target:channel==='email'?target:channel==='telegram'?target:channel==='in-app'||channel==='rss'?channel:new URL(target).host},
    unsubscribeToken:token,
    note:owner?'Saved to your account. Keep the unsubscribe token; it is shown once.':'Keep the unsubscribe token; it is shown once. No account needed — sign in to save this to your account.',
    rss:channel==='rss'?'/api/flags/rss':undefined,
    emailRoute:channel==='email'?deliveryEnvStatus().email:undefined,
    persistence };
}
export async function unsubscribeDelivery(id:string,token:string){
  await loadDelivery();
  const s=subs.find(x=>x.id===id&&x.active&&x.tokenHash===createHash('sha256').update(token||'').digest('hex'));
  if(!s) throw new Error('Subscription not found or unsubscribe token invalid.');
  s.active=false;
  await supa('PATCH',`aegis_delivery_subscriptions?sub_id=eq.${encodeURIComponent(id)}`,{active:false});
  return {unsubscribed:id,channel:s.channel};
}
// ---- Payload builders (unit-tested, labelled) ----
export const flagText=(f:any)=>shareCard(f);
export const webhookPayload=(f:any)=>({type:'vigil.flag',flag:f,packet:actionPacket(f),hash:flagHash(f)});
export const discordPayload=(f:any)=>({content:flagText(f).slice(0,1900),
  embeds:[{title:`🚩 ${f.title}`,description:f.evidence,color:f.severity==='critical'?0xd92d20:0xf79009,
    fields:[{name:'Target',value:String(f.target)},{name:'Action',value:actionPacket(f).recommendedChange}]}]});
export const slackPayload=(f:any)=>({text:flagText(f),
  blocks:[{type:'section',text:{type:'mrkdwn',text:`*🚩 Vigil flag — ${f.target}*\n${f.title}\n${actionPacket(f).moneyConsequence}\n*Action:* ${actionPacket(f).recommendedChange}`}}]});
export const telegramPayload=(chatId:string,f:any)=>({chat_id:chatId,text:flagText(f),disable_web_page_preview:true});
export const emailPayload=(to:string,f:any)=>({to,subject:`🚩 Vigil flag — ${f.target}: ${f.title}`,
  text:`${flagText(f)}\n\nEvidence: ${f.evidence}\nInvalidated by: ${f.invalidation}`});
const xmlEsc=(s:any)=>String(s??'').replace(/[<>&'"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;',"'":'&apos;','"':'&quot;'}[c]!));
export function rssFeed(flags:any[],base='https://vigil-stellar-abdulsobs-projects.vercel.app'){
  const items=flags.filter(f=>!f.simulated).slice(0,50).map(f=>`<item><title>${xmlEsc(f.severity.toUpperCase())}: ${xmlEsc(f.title)} — ${xmlEsc(f.target)}</title><link>${base}/?view=flags</link><guid isPermaLink="false">${xmlEsc(flagHash(f))}</guid><pubDate>${new Date(f.at).toUTCString()}</pubDate><description>${xmlEsc(flagText(f))} Evidence: ${xmlEsc(f.evidence)}</description></item>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Vigil flags — get flagged before Stellar DeFi risk becomes reality</title><link>${base}/?view=flags</link><description>Material Stellar DeFi risk flags only. Advisory only.</description>${items}</channel></rss>`;
}
async function sendOne(s:Sub,f:any,fetchFn:typeof fetch){
  if(s.channel==='in-app'||s.channel==='rss') return {ok:true,status:200,note:'in-app/RSS feed'};
  const post=async(url:string,body:any,headers:any={})=>{
    const r=await fetchFn(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
      headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)});
    let note:string|undefined;
    if(!r.ok){ try{const d:any=await r.json(); note=String(d?.description||d?.message||'').slice(0,240)||undefined;}catch{} }
    if(url.includes('api.telegram.org')&&r.status===401) note='Telegram rejected the Vigil bot token (401 Unauthorized): token is invalid or was revoked/rotated. Save the current BotFather token in Vercel TELEGRAM_BOT_TOKEN and redeploy.';
    if(url.includes('api.telegram.org')&&r.status===400&&/chat not found/i.test(note||'')) note='Telegram chat not found: personal @usernames cannot receive bot messages. Press Start in the Vigil bot and subscribe with the numeric chat id it replies with; @name works only for public channels/supergroups.';
    if(url.includes('api.telegram.org')&&/bot was blocked/i.test(note||'')) note='Telegram bot was blocked by this chat. Unblock the Vigil bot, press Start, then send the test again.';
    return {ok:r.ok,status:r.status,note};};
  if(s.channel==='webhook') return post(s.target,webhookPayload(f));
  if(s.channel==='discord') return post(s.target,discordPayload(f));
  if(s.channel==='slack') return post(s.target,slackPayload(f));
  if(s.channel==='telegram'){
    const token=(s.secretEnc&&decSecret(s.secretEnc))||(telegramTokenOk(process.env.TELEGRAM_BOT_TOKEN)?process.env.TELEGRAM_BOT_TOKEN!.trim():null);
    if(!token) return {ok:false,status:null,note:'Telegram delivery is not switched on yet'};
    return post(`https://api.telegram.org/bot${token}/sendMessage`,telegramPayload(s.target,f));}
  if(s.channel==='email'){
    if(!process.env.RESEND_API_KEY) return {ok:false,status:null,note:'Email delivery is not switched on yet; use RSS or another channel'};
    const p=emailPayload(s.target,f);
    return post('https://api.resend.com/emails',{from:process.env.VIGIL_EMAIL_FROM||'Vigil <onboarding@resend.dev>',...p},
      {Authorization:`Bearer ${process.env.RESEND_API_KEY}`});}
  return {ok:false,status:null};
}
export async function deliverToSubscriptions(flags:any[],fetchFn:typeof fetch=fetch){
  await loadDelivery(); const attempts:any[]=[];
  for(const f of flags.filter(x=>!x.simulated))
    for(const s of subs.filter(s=>s.active&&(s.pool==='*'||s.pool===f.target)
        &&(SEV[f.severity]||1)>=(SEV[s.minSeverity]||1))){
      let r:any; try{r=await sendOne(s,f,fetchFn);}catch(e:any){r={ok:false,status:null,note:e.message};}
      const entry={at:new Date().toISOString(),flagId:f.id,channel:s.channel,subId:s.id,ok:!!r.ok,status:r.status??null,note:r.note||null};
      log.unshift(entry); attempts.push(entry);
      await supa('POST','aegis_delivery_log',{flag_id:f.id,channel:s.channel,sub_id:s.id,ok:entry.ok,status:entry.status,note:entry.note,created_at:entry.at});
    }
  return attempts;
}
export async function testDelivery(id:string,token:string,fetchFn:typeof fetch=fetch){
  await loadDelivery();
  const s=subs.find(x=>x.id===id&&x.active&&x.tokenHash===createHash('sha256').update(token||'').digest('hex'));
  if(!s) throw new Error('Subscription not found or token invalid.');
  const f={id:'vigil-test-flag',target:s.pool==='*'?'Vigil test':s.pool,at:new Date().toISOString(),
    severity:'high',title:'[TEST] Vigil delivery test flag',whatChanged:'Test send requested by subscriber.',
    evidence:'Labelled test, not a live risk event.',invalidation:'No action needed.'};
  let r:any; try{r=await sendOne(s,f,fetchFn);}catch(e:any){r={ok:false,status:null,note:e.message};}
  const entry={at:new Date().toISOString(),flagId:f.id,channel:s.channel,subId:s.id,ok:!!r.ok,status:r.status??null,note:r.note||'test'};
  log.unshift(entry);
  await supa('POST','aegis_delivery_log',{flag_id:f.id,channel:s.channel,sub_id:s.id,ok:entry.ok,status:entry.status,note:entry.note,created_at:entry.at});
  return {test:entry,channel:s.channel};
}
export const deliveryChannelsStatus=()=>({channels:[...CHANNELS],
  subscriptions:subs.filter(s=>s.active).length,persistence,
  ...deliveryEnvStatus(),
  discord:'live when subscriber supplies their discord.com/api/webhooks URL (no Vigil server needed)',
  slack:'live when subscriber supplies their hooks.slack.com webhook URL (no Vigil workspace needed)',
  webhook:'live when subscriber supplies an https webhook URL',
  rss:'/api/flags/rss',api:'GET /api/flags · POST /api/flags/subscribe · POST /api/flags/test · DELETE /api/flags/subscribe',
  log:log.slice(0,20),
  delivery:'Get flagged wherever you want: in-app, webhook, Discord, Slack, Telegram, email, RSS, API. Walletless.'});

// Account view: a signed-in user's saved subscriptions (targets masked).
export async function subscriptionsForUser(userId:string){
  await loadDelivery();
  return subs.filter(s=>s.active&&s.userId===userId).map(s=>({id:s.id,channel:s.channel,pool:s.pool,
    minSeverity:s.minSeverity,at:s.at,
    target:s.channel==='email'||s.channel==='telegram'?s.target
      :s.channel==='in-app'||s.channel==='rss'?s.channel:new URL(s.target).host}));
}

export async function handleTelegramUpdate(update:any,fetchFn:typeof fetch=fetch){
  const msg=update?.message||update?.edited_message; const chatId=msg?.chat?.id; const text=String(msg?.text||'').trim();
  if(!chatId||!/^\/(start|help)(@\w+)?(\s|$)/.test(text)) return {handled:false};
  const token=telegramTokenOk(process.env.TELEGRAM_BOT_TOKEN)?process.env.TELEGRAM_BOT_TOKEN!.trim():null;
  if(!token) return {handled:false,note:'Telegram bot token not configured or invalid format'};
  const reply=`🚩 Vigil is watching.\n\nYour Telegram chat id is ${chatId}.\n\nPaste that number in Vigil → Flags → Get flagged wherever you want → Telegram, subscribe, then Send test flag. Personal @usernames cannot receive bot messages.`;
  const r=await fetchFn(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',signal:AbortSignal.timeout(8000),
    headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chatId,text:reply,disable_web_page_preview:true})});
  let note:string|undefined; if(!r.ok){try{const d:any=await r.json();note=String(d?.description||'').slice(0,240);}catch{}}
  if(r.status===401) note='Telegram rejected the Vigil bot token (401 Unauthorized): invalid or revoked/rotated.';
  return {handled:r.ok,status:r.status,note};
}
