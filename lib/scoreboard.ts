// Vigil public scoreboard, action packets, baseline and webhook delivery.
// Every flag is pre-committed by SHA-256 hash at raise time and graded later
// against what actually happened; ungraded flags are never counted as hits.
import { createHash } from 'node:crypto';

export const flagHash = (f: any) => createHash('sha256')
  .update([f.id, f.target, f.at, f.severity, f.title, f.whatChanged, f.evidence].join('|'))
  .digest('hex');

export function scoreboard(flags: any[] = [], snapshots: Record<string, any> = {}, watchlist: any[] = []) {
  const real = flags.filter(f => !f.simulated);
  const graded = real.filter(f => f.grade === 'confirmed' || f.grade === 'false');
  const confirmed = graded.filter(f => f.grade === 'confirmed');
  const lead = confirmed.filter(f => typeof f.leadTimeHours === 'number');
  return {
    flagsRaised: real.length,
    simulatedSpecimens: flags.length - real.length,
    standingCritical: real.filter(f => f.severity === 'critical').length,
    graded: graded.length,
    confirmed: confirmed.length,
    falseFlags: graded.length - confirmed.length,
    falseFlagRate: graded.length ? +(((graded.length - confirmed.length) / graded.length) * 100).toFixed(1) : null,
    medianLeadTimeHours: lead.length ? lead.map(f => f.leadTimeHours).sort((a, b) => a - b)[Math.floor(lead.length / 2)] : null,
    poolsWatched: watchlist.length,
    targetsWithSnapshot: Object.keys(snapshots).length,
    checksStanding: Object.values(snapshots).reduce((n: number, s: any) => n + (s?.checksTriggered?.length || 0), 0),
    lastRecheck: Object.values(snapshots).map((s: any) => s?.at).filter(Boolean).sort().pop() || null,
    grading: 'Flags are hash pre-committed at raise time and graded confirmed/false only after the outcome is known. Ungraded flags are never counted as hits; no history is fabricated.',
  };
}

// Operator action packet: exact parameter change to test, simulated direction.
export function actionPacket(flag: any, snapshot: any = {}) {
  const t = `${flag?.title || ''} ${flag?.whatChanged || ''}`.toLowerCase();
  const cap = snapshot?.cap, cf = snapshot?.cFactor;
  let change = 'Re-run the assessment from fresh live data and review the triggered checks before accepting, resuming or unfreezing.';
  if (/cap|borrowable|liquidity|coverage/.test(t) && cap) change = `Test supply cap ${Math.floor(cap / 2).toLocaleString('en-GB')} (half of current ${cap.toLocaleString('en-GB')}) and require coverage ≥2.00× before raising it again.`;
  else if (/factor/.test(t) && cf) change = `Test collateral factor ${Math.max(0, +(cf - 0.2).toFixed(2))} (from ${cf}) and retest attacker profit; accept only if simulated profit ≤ $0.`;
  else if (/oracle|guard|deviation|vwap/.test(t)) change = 'Require a reference-price deviation guard or multi-source oracle, then retest: accept only if sustaining a manipulated price costs more than it can unlock.';
  else if (/admin|frozen|active/.test(t)) change = 'Keep borrowing frozen until a fresh Vigil assessment passes safeguards; unfreeze is the decision this flag gates.';
  else if (/concentration|lp|maker/.test(t)) change = 'Do not raise caps while top-holder/maker concentration stands; require deeper executable liquidity and recheck concentration after it changes.';
  return { flagId: flag?.id, target: flag?.target, severity: flag?.severity,
    gist: flag?.title, moneyConsequence: snapshot?.netExtractionUsd != null
      ? `Potential net extraction $${Math.round(snapshot.netExtractionUsd).toLocaleString('en-GB')} after surrendered collateral, before unverified exit costs (simulated, conditional).`
      : 'Money consequence not quantified for this target; see evidence.',
    recommendedChange: change,
    evidence: flag?.evidence, invalidatedBy: flag?.invalidation,
    preCommitHash: flag ? flagHash(flag) : null,
    governanceSummary: `Vigil flag (${flag?.severity}) on ${flag?.target}: ${flag?.title}. ${change} Advisory only; Vigil does not enforce.` };
}

// Similar-pool baseline percentile from observed snapshots only.
export function baselinePercentile(snapshot: any, snapshots: Record<string, any> = {}) {
  const peers = Object.values(snapshots).filter((s: any) => s && s.target !== snapshot?.target && s.coverage != null);
  if (!snapshot || snapshot.coverage == null || peers.length < 2)
    return { percentile: null, peers: peers.length, note: 'Baseline needs at least 2 other observed pool snapshots; percentile not claimed until then.' };
  const below = peers.filter((s: any) => s.coverage < snapshot.coverage).length;
  return { percentile: Math.round((below / peers.length) * 100), peers: peers.length,
    note: `Coverage percentile vs ${peers.length} other observed Vigil snapshots (higher = more coverage than peers). Observed snapshots only, no fabricated baseline.` };
}

export const shareCard = (flag: any, snapshot: any = {}) => {
  const p = actionPacket(flag, snapshot);
  return `🚩 Vigil flag — ${flag?.target}\n${flag?.title}\n${p.moneyConsequence}\nAction: ${p.recommendedChange}\nProof hash: ${p.preCommitHash?.slice(0, 16)}…\nGet flagged before Stellar DeFi risk becomes reality.`;
};

// Webhook delivery: subscribe an https URL, deliver new flags, log attempts.
// No Telegram/email account is created or claimed.
const webhooks: { url: string; target: string; at: string }[] = [];
const deliveryLog: any[] = [];
let webhookPersistence='labelled in-memory (Supabase aegis_webhooks migration 202612240005 pending or not configured)';
async function supaWebhook(method:string,body?:any){ if(!process.env.SUPABASE_URL||!process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
 try{ const r=await fetch(`${process.env.SUPABASE_URL}/rest/v1/aegis_webhooks${method==='GET'?'?select=*&limit=20':''}`,{method,signal:AbortSignal.timeout(8000),headers:{apikey:process.env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,'content-type':'application/json',Prefer:'resolution=merge-duplicates,return=minimal'},body:body?JSON.stringify(body):undefined});
  if(r.ok){webhookPersistence='Supabase aegis_webhooks persisted'; return method==='GET'?await r.json().catch(()=>[]):true;}
  webhookPersistence='labelled in-memory (aegis_webhooks table unavailable; apply migration 202612240005)'; return null;}catch{return null;} }
export async function loadWebhooks(){ const rows=await supaWebhook('GET'); if(Array.isArray(rows)) for(const r of rows) if(!webhooks.some(w=>w.url===r.url&&w.target===r.target)) webhooks.push({url:r.url,target:r.target,at:r.created_at}); return webhooks.length; }
export async function subscribeWebhook(url: string, target = '*') { await loadWebhooks();
  let u: URL; try { u = new URL(url); } catch { throw new Error('Webhook URL must be a valid https URL.'); }
  if (u.protocol !== 'https:') throw new Error('Webhook URL must be https.');
  if (webhooks.length >= 20) throw new Error('Webhook subscriptions bounded at 20.');
  const entry = { url: u.toString(), target: target.trim() || '*', at: new Date().toISOString() };
  if (!webhooks.some(w => w.url === entry.url && w.target === entry.target)) webhooks.push(entry); await supaWebhook('POST',{url:entry.url,target:entry.target,created_at:entry.at});
  return { subscribed: { target: entry.target, at: entry.at, host: u.host },
    persistence: webhookPersistence, delivery: 'New material flags POST as JSON to your https webhook. URL stored server-side, never shown in the feed.' };
}
export async function deliverFlags(flags: any[], fetchFn: typeof fetch = fetch) { await loadWebhooks();
  const attempts: any[] = [];
  for (const f of flags.filter(x => !x.simulated))
    for (const w of webhooks.filter(w => w.target === '*' || w.target === f.target)) {
      let ok = false, status: number | null = null;
      try { const r = await fetchFn(w.url, { method: 'POST', headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ type: 'vigil.flag', flag: f, packet: actionPacket(f), hash: flagHash(f) }) });
        status = r.status; ok = r.ok; } catch {}
      const log = { at: new Date().toISOString(), flagId: f.id, host: new URL(w.url).host, ok, status };
      deliveryLog.unshift(log); attempts.push(log);
    }
  return attempts;
}
export const deliveryStatus = () => ({ webhooks: webhooks.length, webhookPersistence,
  log: deliveryLog.slice(0, 20),
  delivery: webhooks.length ? 'Webhook delivery active for new material flags; attempts logged.'
    : 'In-app feed + https webhook subscribe (POST /api/flags/webhook). No Telegram/email account exists; none is claimed.' });
export function resetScoreboardForTests() { webhooks.length = 0; deliveryLog.length = 0; }
