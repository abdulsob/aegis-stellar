// Proactive flagging: Aegis watches arbitrary watchlist targets (Blend pool
// by name/contract, Soroswap/Aquarius pair, classic AMM pool id, protocol,
// unknown contract labelled) and flags MATERIAL changes only, per target.
// No spam: a flag needs a threshold-crossing change. Bounded: at most
// MAX_RECHECK_TARGETS targets per recheck, sequential reads.
// Watchlist is walletless, in-app first. No email/Telegram integration exists
// in this repo, so none is claimed; subscriptions are in-app watch entries.
// Persistence: Supabase REST when configured, migration-safe (see
// PERSISTENCE.md): missing tables/columns are detected and reported in the
// persistence status, never thrown into flagging; labelled in-memory fallback
// always works. Writes are idempotent upserts where the schema allows, with
// a checked-insert fallback before migration 202612230004 is applied.
import { enrichHunt } from './bughunt.ts';
import { scoreboard, actionPacket, baselinePercentile, shareCard, flagHash, deliverFlags, deliveryStatus } from './scoreboard.ts';
import { deliverToSubscriptions, deliveryChannelsStatus } from './delivery.ts';
import { materialChange, WATCHED_FIELDS } from './investigation.ts';

export const MAX_RECHECK_TARGETS = 8;
export const MAX_WATCHLIST = 50;
export interface Snapshot { target: string; at: string; verdict: string|null; statusLabel: string|null;
  cap: number|null; cFactor: number|null; oraclePrice: number|null; coverage: number|null;
  top3Share: number|null; netExtractionUsd: number|null; attackerProfitUsd: number|null;
  borrowableUsd: number|null; checksTriggered: string[];
  kind?: string; label?: string; admin?: string|null; wasmHash?: string|null;
  maxDevPct?: number|null; reserves?: (number|null)[]; lpTop1Pct?: number|null;
  totalShares?: string|null; poolCount?: number|null }
export interface Flag { id: string; target: string; at: string; severity: string; title: string;
  whatChanged: string; evidence: string; invalidation: string; simulated?: boolean }

const memFlags: Flag[] = [];
const memWatch: { target: string; label: string; at: string; kind: string; userId?: string|null; userEmail?: string|null }[] = [];
const lastSnapshots = new Map<string, Snapshot>();
const snapshotHistory: Snapshot[] = []; // bounded flight-recorder entries, newest last
let lastSnapshot: Snapshot | null = null; // legacy single-target field for UI
export function resetFlagsForTests() { memFlags.length = 0; memWatch.length = 0;
  lastSnapshots.clear(); snapshotHistory.length = 0; lastSnapshot = null; persistence.tables = {}; persistence.lastError = null; }

// ---- Supabase persistence (migration-safe) ----
const configured = () => Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
export interface PersistenceStatus { configured: boolean; backend: string;
  tables: Record<string, string>; lastError: string|null; migration: string; blocker: string|null }
const persistence: PersistenceStatus = { configured: false, backend: 'memory', tables: {},
  lastError: null, migration: 'supabase/migrations/202612230003_aegis_flags.sql + 202612230004_aegis_flags_idempotent.sql',
  blocker: null };
export function persistenceStatus(): PersistenceStatus {
  const cfg = configured();
  const missing = Object.entries(persistence.tables).filter(([, v]) => v === 'missing').map(([k]) => k);
  return { ...persistence, configured: cfg, tables: { ...persistence.tables },
    backend: !cfg ? 'labelled in-memory (Supabase not configured in this environment)'
      : missing.length ? `Supabase configured but table(s) missing: ${missing.join(', ')} — in-memory fallback active`
      : 'Supabase (aegis_flags/aegis_watchlist/aegis_snapshots) + in-app feed',
    blocker: !cfg ? 'SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY not set in this environment; flags persist in memory only. See PERSISTENCE.md.'
      : missing.length ? `Migration not applied to the configured Supabase project (missing: ${missing.join(', ')}). Apply supabase/migrations/202612230003 + 202612230004; see PERSISTENCE.md.`
      : null };
}
// PostgREST: PGRST205 = table not in schema cache; Postgres 42P01 = undefined
// table; PGRST204/42703 = column missing (pre-202612230004 schema).
export function classifySupabaseError(status: number, body: string): string {
  const b = body || '';
  if (/PGRST205|42P01|Could not find the table|relation .* does not exist/i.test(b)) return 'missing';
  if (/PGRST204|42703|Could not find the .* column|column .* does not exist/i.test(b)) return 'schema-mismatch';
  if (status === 404) return 'missing';
  if (status === 401 || status === 403) return 'unauthorized';
  if (status === 409) return 'conflict';
  return 'error';
}
async function supa(path: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; body: string; json: any }> {
  const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, { ...init,
    signal: AbortSignal.timeout(10000),
    headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!,
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      'content-type': 'application/json', ...(init.headers as any || {}) } });
  const body = await r.text().catch(() => '');
  let json: any = null; try { json = body ? JSON.parse(body) : null; } catch {}
  return { ok: r.ok, status: r.status, body, json };
}
function noteTable(table: string, r: { ok: boolean; status: number; body: string }) {
  if (r.ok) { persistence.tables[table] = 'ok'; return 'ok'; }
  const cls = classifySupabaseError(r.status, r.body);
  persistence.tables[table] = cls === 'schema-mismatch' ? 'ok-pre-202612230004' : cls;
  persistence.lastError = `${table}: HTTP ${r.status} (${cls}) ${r.body.slice(0, 160)}`;
  return cls;
}
// Idempotent write: upsert on the conflict key; if the unique index/column is
// not there yet (pre-202612230004), fall back to existence-checked insert, and
// drop unknown columns on schema-mismatch. Missing table => labelled no-op.
async function supaUpsert(table: string, row: any, conflictKey: string, checkQuery?: string): Promise<boolean> {
  if (!configured()) return false;
  try {
    let r = await supa(`${table}?on_conflict=${conflictKey}`, { method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) });
    if (r.ok) { noteTable(table, r); return true; }
    const cls = noteTable(table, r);
    if (cls === 'missing' || cls === 'unauthorized') return false;
    if (cls === 'schema-mismatch') { // retry without columns the old schema lacks
      const { snapshot_key, ...rest } = row;
      r = await supa(table, { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(rest) });
      if (r.ok) { persistence.tables[table] = 'ok-pre-202612230004'; return true; }
      noteTable(table, r); return false;
    }
    // No unique index for on_conflict yet: checked insert (idempotent by read).
    if (checkQuery) {
      const existing = await supa(`${table}?${checkQuery}&select=*&limit=1`);
      if (existing.ok && Array.isArray(existing.json) && existing.json.length) {
        persistence.tables[table] = 'ok-pre-202612230004'; return true; }
    }
    r = await supa(table, { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(row) });
    if (r.ok) { persistence.tables[table] = 'ok-pre-202612230004'; return true; }
    if (classifySupabaseError(r.status, r.body) === 'conflict') return true; // already there
    noteTable(table, r); return false;
  } catch (e: any) { persistence.lastError = `${table}: ${e.message}`; return false; }
}
async function supaSelect(table: string, query: string): Promise<any[] | null> {
  if (!configured()) return null;
  try {
    const r = await supa(`${table}?${query}`);
    const cls = noteTable(table, r);
    if (!r.ok) return null;
    return Array.isArray(r.json) ? r.json : [];
  } catch (e: any) { persistence.lastError = `${table}: ${e.message}`; return null; }
}
// Load persisted flags/watchlist/latest snapshots (restart-safe baselines).
// Graceful when tables are missing: status records it, memory stays labelled.
export async function loadFlags() {
  const [flags, watch, snaps] = await Promise.all([
    supaSelect('aegis_flags', 'select=*&order=created_at.desc&limit=100'),
    supaSelect('aegis_watchlist', 'select=*&order=created_at.asc&limit=50'),
    supaSelect('aegis_snapshots', 'select=*&order=created_at.desc&limit=200')]);
  if (flags) for (const f of flags.reverse()) {
    const flag: Flag = { id: f.flag_key, target: f.target, at: f.created_at, severity: f.severity,
      title: f.title, whatChanged: f.what_changed || '', evidence: f.evidence || '',
      invalidation: f.invalidation || '', ...(f.simulated ? { simulated: true } : {}) };
    if (!memFlags.some(x => x.id === flag.id)) memFlags.unshift(flag);
  }
  if (watch) for (const w of watch)
    if (!memWatch.some(x => x.target === w.target))
      memWatch.push({ target: w.target, label: w.label || '', at: w.created_at, kind: classifyWatchTarget(w.target), userId: w.user_id || null, userEmail: w.user_email || null });
  if (snaps) for (const s of snaps) { // newest first: first per target wins
    if (s.snapshot && !lastSnapshots.has(s.target)) lastSnapshots.set(s.target, s.snapshot);
    if (s.snapshot && !snapshotHistory.some(x => x.target === s.snapshot.target && x.at === s.snapshot.at))
      snapshotHistory.push(s.snapshot); }
  snapshotHistory.sort((x, y) => String(x.at).localeCompare(String(y.at)));
  if (snapshotHistory.length > 200) snapshotHistory.splice(0, snapshotHistory.length - 200);
  if (!lastSnapshot && lastSnapshots.size) lastSnapshot = [...lastSnapshots.values()][0];
  return listFlags();
}

// ---- Snapshots ----
export function snapshotFromAssessment(a: any, targetOverride?: string): Snapshot {
  const m = a?.before?.metrics;
  return { target: targetOverride || a?.focus?.pool || a?.pool || a?.protocol || 'unknown',
    at: a?.fetchedAt || new Date().toISOString(),
    verdict: a?.before?.verdict ?? null, statusLabel: a?.focus?.statusLabel ?? null,
    cap: a?.config?.cap ?? null, cFactor: a?.config?.cFactor ?? null,
    oraclePrice: a?.focus?.oraclePrice ?? m?.oraclePrice ?? null,
    coverage: m && isFinite(m.coverage) ? +m.coverage.toFixed(3) : null,
    top3Share: m?.depth?.top3Share ?? null,
    netExtractionUsd: a?.headline?.netExtractionUsd ?? m?.netExtractionUsd ?? null,
    attackerProfitUsd: a?.headline?.attackerProfitUsd ?? m?.attackerProfit ?? null,
    borrowableUsd: a?.headline?.availableBorrowingLiquidityUsd ?? null,
    checksTriggered: (a?.hunt?.checks || []).filter((c: any) => c.status === 'triggered').map((c: any) => c.id),
    kind: 'blend-pool', label: a?.focus?.pool || a?.protocol || null,
    admin: a?.admin ?? null, wasmHash: a?.wasmHash ?? null,
    maxDevPct: a?.oracleGuard?.maxDevPct ?? null };
}
const emptySnap = (target: string, kind: string, label: string, statusLabel: string | null = null): Snapshot => ({
  target, at: new Date().toISOString(), verdict: null, statusLabel, cap: null, cFactor: null,
  oraclePrice: null, coverage: null, top3Share: null, netExtractionUsd: null, attackerProfitUsd: null,
  borrowableUsd: null, checksTriggered: [], kind, label, admin: null, wasmHash: null, maxDevPct: null });
// Snapshot from any investigation/adapter result shape.
export function snapshotFromInvestigation(target: string, kind: string, label: string, r: any): Snapshot {
  const at = r?.fetchedAt || r?.evidence?.fetchedAt || new Date().toISOString();
  const checks = (r?.hunt?.checks || []).filter((c: any) => c.status === 'triggered').map((c: any) => c.id);
  if (r?.assessment) return { ...snapshotFromAssessment(r.assessment, target), kind, label };
  if (r?.kind === 'live' || r?.before) return { ...snapshotFromAssessment(r, target), kind, label };
  const pool = r?.pool?.id ? r.pool : r;
  if (pool && (pool.reserves || pool.id)) {
    const reserves = (pool.reserves || []).map((x: any) => {
      const n = Number(x?.amount ?? x); return isFinite(n) ? n : null; });
    return { ...emptySnap(target, kind, label), at, checksTriggered: checks,
      statusLabel: pool.statusLabel ?? (pool.status != null ? String(pool.status) : null),
      cap: pool.reserves?.[0]?.supplyCap ?? null,
      cFactor: pool.reserves?.[0]?.cFactor ?? pool.reserves?.[0]?.collateralFactor ?? null,
      oraclePrice: pool.reserves?.[0]?.oraclePrice ?? null,
      reserves, lpTop1Pct: (r?.concentration || pool.concentration)?.top1Pct ?? null,
      top3Share: (r?.concentration || pool.concentration)?.top3Pct != null
        ? (r?.concentration || pool.concentration).top3Pct / 100 : null,
      totalShares: pool.totalShares != null ? String(pool.totalShares)
        : pool.lpTotalSupply != null ? String(pool.lpTotalSupply) : null,
      admin: r?.contractAdmin?.admin ?? pool.admin ?? null,
      wasmHash: r?.contractAdmin?.wasmHash ?? pool.wasmHash ?? null,
      maxDevPct: pool.oracleConfig?.assetConfigs?.[0]?.maxDevPct ?? null };
  }
  if (r?.contract) return { ...emptySnap(target, kind, label,
      r.contract.exists ? r.contract.classification : 'Not found / unreadable'), at,
    checksTriggered: checks, admin: r.contractAdmin?.admin ?? null,
    wasmHash: r.contractAdmin?.wasmHash ?? r.contract.wasmHash ?? null };
  return { ...emptySnap(target, kind, label, r?.statusLabel ?? null), at, checksTriggered: checks,
    poolCount: r?.poolCount ?? null, admin: r?.admin ?? null, wasmHash: r?.wasmHash ?? null };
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
      `Status observed live at ${at}. Unfreezing/resuming makes the configuration verdict live.`,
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
      'Order book / LP holders observed live.', 'Depth diversifying clears this.');
  if (rel(prev.netExtractionUsd, next.netExtractionUsd) != null && rel(prev.netExtractionUsd, next.netExtractionUsd)! >= 0.25)
    add('high', 'Potential net extraction changed >=25%', `${prev.netExtractionUsd} -> ${next.netExtractionUsd} (potential, before unverified exit costs)`,
      'Simulated consequence on fresh live data.', 'Exposure falling with safeguards clears this.');
  if (prev.admin && next.admin && prev.admin !== next.admin)
    add('critical', 'Contract admin changed', `admin ${prev.admin} -> ${next.admin}`,
      'Admin read live (get_admin()/admin()/instance storage). New admin controls configuration.',
      'Admin change verified as governed/expected with configuration re-assessed clears this.');
  if (prev.wasmHash && next.wasmHash && prev.wasmHash !== next.wasmHash)
    add('critical', 'Contract wasm changed (upgrade)', `wasm ${prev.wasmHash.slice(0, 16)}… -> ${next.wasmHash.slice(0, 16)}…`,
      'Instance executable hash read live. Semantics may have changed under the same address.',
      'Re-classification and re-assessment of the new wasm clears this.');
  if (prev.maxDevPct != null && next.maxDevPct != null && prev.maxDevPct !== next.maxDevPct)
    add(next.maxDevPct === 0 || next.maxDevPct >= 100 ? 'critical' : 'high',
      'Oracle max_dev changed', `max_dev ${prev.maxDevPct}% -> ${next.maxDevPct}%${next.maxDevPct === 0 || next.maxDevPct >= 100 ? ' (guard disabled)' : ''}`,
      'Per-asset max_dev read live from oracle aggregator storage.',
      'Guard restored and manipulation profit re-verified negative clears this.');
  const reserveMove = (prev.reserves || []).some((x, i) => rel(x, next.reserves?.[i] ?? null) != null
    && rel(x, next.reserves?.[i] ?? null)! >= 0.25);
  if (reserveMove)
    add('high', 'Pool reserves changed >=25%', `reserves ${prev.reserves} -> ${next.reserves}`,
      'Reserves read live via adapter.', 'Reserves restored / depth re-verified clears this.');
  if (prev.lpTop1Pct != null && next.lpTop1Pct != null
      && ((prev.lpTop1Pct <= 50 && next.lpTop1Pct > 50) || next.lpTop1Pct - prev.lpTop1Pct >= 10))
    add('high', 'LP concentration crossed threshold', `top LP holder ${prev.lpTop1Pct}% -> ${next.lpTop1Pct}%`,
      'LP holders observed with coverage accounting.', 'Holder spread verified again clears this.');
  if (prev.poolCount != null && next.poolCount != null && prev.poolCount !== next.poolCount)
    add('medium', 'Protocol pool count changed', `pools ${prev.poolCount} -> ${next.poolCount}`,
      'Protocol discovery read live.', 'New pools investigated clears this.');
  const newChecks = next.checksTriggered.filter(c => !prev.checksTriggered.includes(c));
  for (const c of newChecks)
    add('high', `New damaging configuration: ${c}`, `Bug-hunt check ${c} newly triggered`,
      'Check evidence in the latest investigation.', 'Check clearing on fresh data clears this flag.');
  return flags;
}

// ---- Target resolution (via investigate/adapters, bounded) ----
export function classifyWatchTarget(target: string): string {
  const t = (target || '').trim();
  if (/^[a-f0-9]{64}$/i.test(t)) return 'classic-amm';
  if (/^C[A-Z2-7]{55}$/.test(t)) return 'contract';
  if (/^G[A-Z2-7]{55}$/.test(t) || /^[A-Za-z0-9]{1,12}[:/]G[A-Z2-7]{55}$/.test(t)) return 'issuer';
  if (/^(blend|soroswap|aquarius|phoenix|classic amm|stellar amm)$/i.test(t)) return 'protocol';
  if (/orbit|yieldblox|fixed/i.test(t)) return 'blend-pool';
  return 'unresolved';
}
export interface ResolvedTarget { target: string; kind: string; label: string;
  snapshot: Snapshot; evidence: string; checks: any[] }
export interface ResolveDeps { investigate?: (q: string) => Promise<any>;
  liveAssessment?: () => Promise<any>; readBlendPool?: (id: string) => Promise<any>;
  protocolSnapshot?: (name: string) => Promise<any> }
async function defaultProtocolSnapshot(name: string): Promise<any> {
  const p = await import('./protocols');
  if (/blend/i.test(name)) { const d = await p.blendDiscovery('testnet');
    return { poolCount: d.pools.length,
      statusLabel: `Blend Testnet: ${d.pools.length} pool addresses discovered; detailed reads are bounded separately`,
      evidence: d.completeness }; }
  if (/soroswap/i.test(name)) { const d = await p.soroswapDiscovery(0);
    return { poolCount: d.totalPairs, statusLabel: `Soroswap Testnet: ${d.totalPairs} pairs`,
      evidence: d.enumeration }; }
  if (/aquarius/i.test(name)) { const d = await p.aquariusDiscovery();
    return { poolCount: d.samplePair.pools?.length ?? null,
      statusLabel: `Aquarius Testnet router ${d.contractName}`, evidence: d.enumeration }; }
  if (/classic|stellar amm/i.test(name)) { const amm = await import('./amm');
    const d = await amm.discoverAmmPools();
    return { poolCount: d.length,
      statusLabel: `Stellar classic AMM Testnet: ${d.length} pools in current Horizon page`,
      evidence: 'Horizon Testnet /liquidity_pools; current page only, not total-network enumeration.' }; }
  return { poolCount: 0, statusLabel: 'Phoenix: absent/unverified on Testnet',
    evidence: 'No official Testnet deployment address found; no adapter or safety assessment claimed.' };
}
export async function resolveWatchTarget(rawTarget: string, deps: ResolveDeps = {}): Promise<ResolvedTarget> {
  const target = (rawTarget || '').trim();
  if (!target) throw new Error('Watch target is required (pool, protocol or contract).');
  const kindHint = classifyWatchTarget(target);
  const investigate = deps.investigate || (await import('./investigate')).investigate;
  if (kindHint === 'protocol') {
    const r = await (deps.protocolSnapshot || defaultProtocolSnapshot)(target);
    return { target, kind: 'protocol', label: target, checks: [],
      snapshot: snapshotFromInvestigation(target, 'protocol', target, r),
      evidence: r.evidence || 'Protocol discovery read live.' };
  }
  if (kindHint === 'blend-pool') { // Blend pool by name via Testnet discovery only
    const p = await import('./protocols');
    const d = await p.blendTestnetPools();
    const pool = (d.poolDetails || []).find((x: any) => x.verifiedLive
      && (x.name?.toLowerCase().includes(target.toLowerCase())
        || x.id?.toLowerCase() === target.toLowerCase()));
    if (!pool) return { target, kind: 'unresolved', label: target, checks: [],
      snapshot: emptySnap(target, 'unresolved', target, 'No matching verified Blend Testnet pool'),
      evidence: `No verified Blend Testnet pool matching "${target}" in current deploy history. Orbit/YieldBlox/Fixed are Mainnet historical specimens; no Mainnet assessment is substituted. Labelled unresolved, not guessed.` };
    const snap = snapshotFromInvestigation(target, 'blend-pool', pool.name, { pool });
    return { target, kind: 'blend-pool', label: `${pool.name} (Blend Testnet)`, snapshot: snap,
      checks: [], evidence: 'Blend pool configuration read live on Testnet.' };
  }
  if (kindHint === 'issuer') {
    const r = await investigate(target);
    const flagsLabel = r.flags ? `revocable=${r.flags.authRevocable} clawback=${r.flags.authClawbackEnabled} immutable=${r.flags.authImmutable}` : null;
    return { target, kind: 'issuer', label: r.investigation?.target?.label || 'Asset issuer',
      snapshot: { ...emptySnap(target, 'issuer', 'Asset issuer', flagsLabel),
        admin: r.account || null,
        checksTriggered: (r.investigation?.findings || []).filter((f: any) => f.status === 'triggered').map((f: any) => f.id) },
      checks: [], evidence: r.evidence?.source || 'Issuer read live on Testnet.' };
  }
  const r = await investigate(target);
  if (r?.kind === 'amm-pool') return { target, kind: 'classic-amm', label: 'Stellar classic AMM pool',
    snapshot: snapshotFromInvestigation(target, 'classic-amm', 'Stellar classic AMM pool', r),
    checks: r.hunt?.checks || [], evidence: r.evidence?.source || 'Horizon liquidity pool read live.' };
  if (r?.pool?.kind === 'soroswap-pair' || r?.pool?.kind === 'aquarius-pool') {
    const kind = r.pool.kind === 'soroswap-pair' ? 'soroswap-pair' : 'aquarius-pool';
    return { target, kind, label: r.contract?.classification || kind,
      snapshot: snapshotFromInvestigation(target, kind, r.contract?.classification || kind, r),
      checks: r.pool.hunt?.checks || [], evidence: r.pool.evidence?.source || 'Adapter read live.' };
  }
  if (r?.kind === 'blend-pool') return { target, kind: 'blend-pool',
    label: r.contract?.classification || 'Blend Testnet pool',
    snapshot: snapshotFromInvestigation(target, 'blend-pool', r.pool?.name || 'Blend Testnet pool', r),
    checks: r.hunt?.checks || [], evidence: 'Blend Testnet pool investigated live; snapshot from shared contract.' };
  if (kindHint === 'contract') {
    return { target, kind: 'unknown-contract', label: r?.contract?.classification || 'Unknown contract',
      snapshot: snapshotFromInvestigation(target, 'unknown-contract', r?.contract?.classification || 'Unknown contract', r),
      checks: r?.hunt?.checks || [],
      evidence: 'Unknown/unclassified contract: existence, wasm, admin/TTL watched on Testnet; financial semantics not guessed, no safety verdict.' };
  }
  return { target, kind: 'unresolved', label: target, checks: r?.hunt?.checks || [],
    snapshot: snapshotFromInvestigation(target, 'unresolved', target, r),
    evidence: 'Target did not resolve to a supported pool/protocol/contract; labelled unresolved. Paste a contract address, AMM pool id, Blend pool name, or protocol name.' };
}

// ---- Flags feed / watchlist / recheck ----
export async function recordFlags(flags: Flag[]) {
  for (const f of flags) {
    if (!memFlags.some(x => x.id === f.id)) memFlags.unshift(f);
    await supaUpsert('aegis_flags', { flag_key: f.id, target: f.target, severity: f.severity, title: f.title,
      what_changed: f.whatChanged, evidence: f.evidence, invalidation: f.invalidation,
      simulated: !!f.simulated, created_at: f.at }, 'flag_key');
  }
  return flags;
}
export const listFlags = () => { const snaps = Object.fromEntries(lastSnapshots);
  return { flags: memFlags.slice(0, 100).map(f => ({ ...f, hash: flagHash(f),
      packet: actionPacket(f, snaps[f.target]), baseline: baselinePercentile(snaps[f.target], snaps),
      shareCard: shareCard(f, snaps[f.target]) })),
  scoreboard: scoreboard(memFlags, snaps, memWatch),
  proof: { poolsWatched: Math.max(memWatch.length,Object.keys(snaps).length), targetsChecked: Object.keys(snaps).length,
    flagsStanding: memFlags.filter(f => !f.simulated).length,
    receipts: memFlags.filter(f => !f.simulated).length,
    lastRecheck: scoreboard(memFlags, snaps, memWatch).lastRecheck },
  storage: persistenceStatus().backend, persistence: persistenceStatus(),
  watchlist: memWatch.map(w=>({target:w.target,label:w.label,at:w.at,kind:w.kind})), lastSnapshot, snapshots: snaps,
  delivery: deliveryChannelsStatus().delivery, deliveryLog: [...deliveryChannelsStatus().log, ...deliveryStatus().log].slice(0,20), deliveryChannels: deliveryChannelsStatus(),
  api: 'GET /api/flags · GET /api/flags/rss · POST /api/flags/subscribe {channel,target,pool,minSeverity} · POST /api/flags/test · DELETE /api/flags/subscribe · POST /api/flags/watch · POST /api/flags/recheck' }; };
export async function subscribeWatch(target: string, label = '', owner?: { userId: string; email: string } | null) {
  const t = (target || '').trim(); if (!t) throw new Error('Watch target is required (pool, protocol or contract).');
  if (!memWatch.some(w => w.target === t) && memWatch.length >= MAX_WATCHLIST)
    throw new Error(`Watchlist is bounded at ${MAX_WATCHLIST} targets.`);
  const entry = { target: t, label: label.trim(), at: new Date().toISOString(), kind: classifyWatchTarget(t),
    userId: owner?.userId || null, userEmail: owner?.email || null };
  const existing = memWatch.find(w => w.target === t && (w.userId || null) === entry.userId);
  if (!existing) memWatch.push(entry);
  // Shared watchlist row stays ownerless (one row per target); account
  // ownership is recorded separately so users never overwrite each other.
  await supaUpsert('aegis_watchlist', { target: t, label: entry.label, created_at: entry.at },
    'target', `target=eq.${encodeURIComponent(t)}`);
  return { subscribed: { target: entry.target, label: entry.label, at: entry.at, kind: entry.kind }, persistence: persistenceStatus(),
    delivery: owner ? 'Saved to your account. Get flagged in-app, or add Discord, Slack, Telegram, email, webhook or RSS.' : 'Watching without an account. Sign in to save this watchlist to your account.' };
}

// Scheduled recheck (cron-compatible). Rechecks every watchlist target (or the
// targets passed in), bounded and sequential, snapshot + material diff per
// target. With no watchlist, baseline every supported Testnet protocol
// family. First run per target establishes the baseline and flags
// standing critical checks; specimen=1 adds a LABELLED simulated change.
export async function recheck(opts: { specimen?: boolean; targets?: string[];
  deps?: ResolveDeps; limit?: number } = {}) {
  await loadFlags().catch(() => null);
  const limit = Math.min(opts.limit || MAX_RECHECK_TARGETS, MAX_RECHECK_TARGETS);
  let targets = [...new Set((opts.targets?.length ? opts.targets
    : memWatch.length ? memWatch.map(w => w.target)
    : ['blend', 'soroswap', 'aquarius', 'classic amm', 'phoenix'])
    .map(t => t.trim()).filter(Boolean))];
  const truncated = targets.length > limit;
  targets = targets.slice(0, limit);
  const results: any[] = []; const allFlags: Flag[] = [];
  const runOne = async (target: string | null) => {
    if (target === null) throw new Error('No default target: specify one or more Testnet protocols to recheck.');
    const resolved: ResolvedTarget = await resolveWatchTarget(target, opts.deps);
    const snap = resolved.snapshot;
    const prev = lastSnapshots.get(resolved.target) || null;
    const standing: Flag[] = (resolved.checks || []).filter((c: any) => c.status === 'triggered' && c.severity === 'critical')
        .map((c: any) => ({ id: `standing-${snap.target}-${c.id}`, target: snap.target, at: snap.at,
          severity: 'critical', title: `Standing critical check: ${c.id}`,
          whatChanged: 'Live recheck: critical bug-hunt check currently triggered.',
          evidence: c.evidence, invalidation: c.invalidation }))
        .filter((f: Flag) => !memFlags.some(x => x.id === f.id));
    let flags: Flag[] = [...(prev ? diffSnapshots(prev, snap) : []), ...standing];
    if (opts.specimen) {
      const simulatedPrev: Snapshot = { ...snap, statusLabel: 'Admin Frozen',
        cap: snap.cap ? Math.floor(snap.cap / 2) : snap.cap,
        coverage: snap.coverage != null ? +(snap.coverage * 2).toFixed(3) : null,
        checksTriggered: snap.checksTriggered.slice(1) };
      flags = [...flags, ...diffSnapshots(simulatedPrev, { ...snap, statusLabel: 'Admin Active (SIMULATED)' }, true)
        .map(f => ({ ...f, title: '[SIMULATED specimen] ' + f.title }))];
    }
    await recordFlags(flags);
    await supaUpsert('aegis_snapshots', { target: snap.target, snapshot: snap, created_at: snap.at,
      snapshot_key: `${snap.target}@${snap.at}` }, 'snapshot_key');
    lastSnapshots.set(resolved.target, snap); lastSnapshot = snap;
    if (!snapshotHistory.some(x => x.target === snap.target && x.at === snap.at)) snapshotHistory.push(snap);
    if (snapshotHistory.length > 200) snapshotHistory.splice(0, snapshotHistory.length - 200);
    allFlags.push(...flags);
    const watchedKind = resolved.kind === 'blend-pool' ? 'lending'
      : /amm|soroswap|aquarius/.test(resolved.kind) ? 'amm'
      : resolved.kind === 'issuer' ? 'issuer'
      : resolved.kind === 'protocol' ? 'protocol' : 'unknown';
    const change = materialChange(prev as any, snap as any, WATCHED_FIELDS[watchedKind]);
    results.push({ target: resolved.target, kind: resolved.kind, label: resolved.label,
      network: 'Stellar Testnet',
      evidence: resolved.evidence, baseline: !prev, snapshot: snap, newFlags: flags,
      materialChange: change,
      reInvestigation: change.reInvestigationRequired
        ? `Re-investigate ${resolved.label} from fresh Testnet data: ${change.explanation}`
        : change.explanation });
  };
  for (const t of targets) {
    try { await runOne(t); }
    catch (e: any) { results.push({ target: t, kind: classifyWatchTarget(t), label: t,
      baseline: !lastSnapshots.has(t), snapshot: lastSnapshots.get(t) || null, newFlags: [],
      error: `Recheck failed for this target: ${e.message}. Previous snapshot retained; no flag fabricated.` }); }
  }
  const first = results[0] || {};
  return { recheckedAt: new Date().toISOString(), target: first.target, snapshot: first.snapshot,
    baseline: first.baseline, results, truncated,
    bound: `At most ${MAX_RECHECK_TARGETS} targets per recheck, sequential${truncated ? `; watchlist truncated to first ${limit}` : ''}.`,
    newFlags: allFlags, deliveries: [...await deliverFlags(allFlags), ...await deliverToSubscriptions(allFlags)], feed: listFlags(), persistence: persistenceStatus(),
    schedule: 'Cron-compatible: GET/POST /api/flags/recheck (Vercel cron daily in vercel.json; CRON_SECRET bearer enforced when set). Material changes only, per watchlist target.' };
}

// Recorded snapshots for the What Changed timeline (newest first, bounded).
export const listSnapshotHistory = () => [...snapshotHistory].reverse().slice(0, 100);
export const listRecordedFlags = () => memFlags.slice(0, 100);

// Account view helpers: saved watchlist + flags for watched targets.
export const watchlistForUser = (userId: string) =>
  memWatch.filter(w => w.userId === userId).map(w => ({ target: w.target, label: w.label, at: w.at, kind: w.kind }));
export const flagsForUser = (userId: string) => {
  const targets = new Set(watchlistForUser(userId).map(w => w.target.toLowerCase()));
  return memFlags.filter(f => targets.has(f.target.toLowerCase())).slice(0, 50)
    .map(f => ({ id: f.id, target: f.target, at: f.at, severity: f.severity, title: f.title,
      whatChanged: f.whatChanged, evidence: f.evidence, invalidation: f.invalidation,
      simulated: !!f.simulated, hash: flagHash(f) }));
};
