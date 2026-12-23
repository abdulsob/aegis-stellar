// Proactive flagging: Aegis watches discovered/registered pools and flags
// MATERIAL changes only. No spam: a flag needs a threshold-crossing change in
// configuration, liquidity, oracle, concentration, admin state or verdict.
// Watchlist is walletless, in-app first. No email/Telegram integration exists
// in this repo, so none is claimed; subscriptions are in-app watch entries.
// Persistence: Supabase REST when configured (tables in migration
// 202612230003), otherwise labelled in-memory fallback. Calculations and
// flagging never depend on storage success.
import { enrichHunt } from './bughunt.ts';

export interface Snapshot { target: string; at: string; verdict: string|null; statusLabel: string|null;
  cap: number|null; cFactor: number|null; oraclePrice: number|null; coverage: number|null;
  top3Share: number|null; netExtractionUsd: number|null; attackerProfitUsd: number|null;
  borrowableUsd: number|null; checksTriggered: string[] }
export interface Flag { id: string; target: string; at: string; severity: string; title: string;
  whatChanged: string; evidence: string; invalidation: string; simulated?: boolean }

const memFlags: Flag[] = [];
const memWatch: { target: string; label: string; at: string }[] = [];
let lastSnapshot: Snapshot | null = null;
const configured = () => Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
async function supaInsert(table: string, row: any) {
  if (!configured()) return false;
  try {
    const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${table}`, { method: 'POST',
      headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
        'content-type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(row) });
    return r.ok;
  } catch { return false; }
}

export function snapshotFromAssessment(a: any): Snapshot {
  const m = a?.before?.metrics;
  return { target: a?.focus?.pool || a?.pool || a?.protocol || 'unknown', at: a?.fetchedAt || new Date().toISOString(),
    verdict: a?.before?.verdict ?? null, statusLabel: a?.focus?.statusLabel ?? null,
    cap: a?.config?.cap ?? null, cFactor: a?.config?.cFactor ?? null,
    oraclePrice: a?.focus?.oraclePrice ?? m?.oraclePrice ?? null,
    coverage: m && isFinite(m.coverage) ? +m.coverage.toFixed(3) : null,
    top3Share: m?.depth?.top3Share ?? null,
    netExtractionUsd: a?.headline?.netExtractionUsd ?? m?.netExtractionUsd ?? null,
    attackerProfitUsd: a?.headline?.attackerProfitUsd ?? m?.attackerProfit ?? null,
    borrowableUsd: a?.headline?.availableBorrowingLiquidityUsd ?? null,
    checksTriggered: (a?.hunt?.checks || []).filter((c: any) => c.status === 'triggered').map((c: any) => c.id) };
}

// Material-only diff. Thresholds are the anti-spam contract.
export function diffSnapshots(prev: Snapshot, next: Snapshot, simulated = false): Flag[] {
  const flags: Flag[] = []; const at = next.at;
  const add = (severity: string, title: string, whatChanged: string, evidence: string, invalidation: string) =>
    flags.push({ id: `${next.target}-${title}-${at}`.replace(/\W+/g, '-').slice(0, 120),
      target: next.target, at, severity, title, whatChanged, evidence, invalidation, ...(simulated ? { simulated: true } : {}) });
  const rel = (x: number|null, y: number|null) => x && y ? Math.abs(y - x) / Math.abs(x) : null;
  if (prev.statusLabel && next.statusLabel && prev.statusLabel !== next.statusLabel)
    add(/frozen|ice/i.test(prev.statusLabel) && !/frozen|ice/i.test(next.statusLabel) ? 'critical' : 'high',
      'Admin state transition', `${prev.statusLabel} -> ${next.statusLabel}`,
      `Pool status observed live at ${at}. Unfreezing/resuming makes the configuration verdict live.`,
      'Re-assessment at the new state with safeguards verified clears this flag.');
  if (prev.verdict && next.verdict && prev.verdict !== next.verdict)
    add(next.verdict === 'FAIL' ? 'critical' : 'high', 'Verdict changed', `${prev.verdict} -> ${next.verdict}`,
      'Same engine, fresh live data.', 'Verdict returning with safeguards applied clears this.');
  if (rel(prev.cap, next.cap) != null && rel(prev.cap, next.cap)! >= 0.1)
    add('high', 'Supply cap changed materially', `cap ${prev.cap} -> ${next.cap}`,
      'Configuration read live.', 'Cap restored or coverage re-verified >= 2x clears this.');
  if (prev.cFactor != null && next.cFactor != null && Math.abs(next.cFactor - prev.cFactor) >= 0.05)
    add(next.cFactor > prev.cFactor ? 'high' : 'medium', 'Collateral factor changed', `c-factor ${prev.cFactor} -> ${next.cFactor}`,
      'Configuration read live.', 'Factor restored or attacker profit re-verified negative clears this.');
  if (rel(prev.oraclePrice, next.oraclePrice) != null && rel(prev.oraclePrice, next.oraclePrice)! >= 0.1)
    add('high', 'Oracle price moved >=10%', `oracle ${prev.oraclePrice} -> ${next.oraclePrice}`,
      'Oracle price read live; check executable market divergence.', 'Oracle tracking executable market clears this.');
  if (prev.coverage != null && next.coverage != null && ((prev.coverage >= 2 && next.coverage < 2) || rel(prev.coverage, next.coverage)! >= 0.25))
    add(next.coverage < 1 ? 'critical' : 'high', 'Liquidity coverage deteriorated', `coverage ${prev.coverage}x -> ${next.coverage}x (threshold 2x)`,
      'Executable bid depth vs honest capacity, observed live.', 'Coverage back >= 2x sustained clears this.');
  if (prev.top3Share != null && next.top3Share != null && next.top3Share - prev.top3Share >= 0.1)
    add('medium', 'Depth concentration increased', `top-3 share ${(prev.top3Share*100).toFixed(1)}% -> ${(next.top3Share*100).toFixed(1)}%`,
      'Order book observed live.', 'Depth diversifying clears this.');
  if (rel(prev.netExtractionUsd, next.netExtractionUsd) != null && rel(prev.netExtractionUsd, next.netExtractionUsd)! >= 0.25)
    add('high', 'Potential net extraction changed >=25%', `${prev.netExtractionUsd} -> ${next.netExtractionUsd} (potential, before unverified exit costs)`,
      'Simulated consequence on fresh live data.', 'Exposure falling with safeguards clears this.');
  const newChecks = next.checksTriggered.filter(c => !prev.checksTriggered.includes(c));
  for (const c of newChecks)
    add('high', `New damaging configuration: ${c}`, `Bug-hunt check ${c} newly triggered`,
      'Check evidence in the latest investigation.', 'Check clearing on fresh data clears this flag.');
  return flags;
}

export async function recordFlags(flags: Flag[]) {
  for (const f of flags) {
    if (!memFlags.some(x => x.id === f.id)) memFlags.unshift(f);
    await supaInsert('aegis_flags', { flag_key: f.id, target: f.target, severity: f.severity, title: f.title,
      what_changed: f.whatChanged, evidence: f.evidence, invalidation: f.invalidation, simulated: !!f.simulated, created_at: f.at });
  }
  return flags;
}
export const listFlags = () => ({ flags: memFlags.slice(0, 100),
  storage: configured() ? 'Supabase aegis_flags (migration 202612230003) + in-app feed' : 'Labelled in-memory feed; Supabase not configured in this environment',
  watchlist: memWatch, lastSnapshot,
  delivery: 'In-app flags feed. No email/Telegram integration exists in this repo; none is claimed. Walletless: watching needs no account.' });
export async function subscribeWatch(target: string, label = '') {
  const t = (target || '').trim(); if (!t) throw new Error('Watch target is required (pool, protocol or contract).');
  const entry = { target: t, label: label.trim(), at: new Date().toISOString() };
  if (!memWatch.some(w => w.target === t)) memWatch.push(entry);
  await supaInsert('aegis_watchlist', { target: t, label: entry.label, created_at: entry.at });
  return { subscribed: entry, delivery: 'In-app flags feed only; no wallet, no account, no email/Telegram claimed.' };
}

// Scheduled recheck (cron-compatible). First run establishes the baseline
// snapshot and flags only currently-triggered critical checks as standing
// flags; later runs flag material diffs. specimen=1 adds a LABELLED simulated
// change so the feed mechanics are demonstrable without faking a live event.
export async function recheck(opts: { specimen?: boolean } = {}) {
  const { liveAssessment } = await import('./live');
  const a = enrichHunt(await liveAssessment());
  const snap = snapshotFromAssessment(a);
  let flags: Flag[] = [];
  if (lastSnapshot) flags = diffSnapshots(lastSnapshot, snap);
  else flags = (a.hunt.checks || []).filter((c: any) => c.status === 'triggered' && c.severity === 'critical')
    .map((c: any) => ({ id: `standing-${snap.target}-${c.id}`, target: snap.target, at: snap.at, severity: 'critical',
      title: `Standing critical check: ${c.id}`, whatChanged: 'Baseline recheck: critical bug-hunt check currently triggered.',
      evidence: c.evidence, invalidation: c.invalidation }));
  if (opts.specimen) {
    const simulatedPrev: Snapshot = { ...snap, statusLabel: 'Admin Frozen', cap: snap.cap ? Math.floor(snap.cap / 2) : snap.cap,
      coverage: snap.coverage != null ? +(snap.coverage * 2).toFixed(3) : null,
      checksTriggered: snap.checksTriggered.slice(1) };
    flags = [...flags, ...diffSnapshots(simulatedPrev, { ...snap, statusLabel: 'Admin Active (SIMULATED)' }, true)
      .map(f => ({ ...f, title: '[SIMULATED specimen] ' + f.title }))];
  }
  await recordFlags(flags);
  await supaInsert('aegis_snapshots', { target: snap.target, snapshot: snap, created_at: snap.at });
  const previous = lastSnapshot; lastSnapshot = snap;
  return { recheckedAt: new Date().toISOString(), target: snap.target, snapshot: snap,
    baseline: !previous, newFlags: flags, feed: listFlags(),
    schedule: 'Cron-compatible: GET/POST /api/flags/recheck (Vercel cron daily in vercel.json; CRON_SECRET bearer enforced when set). Material changes only.' };
}
