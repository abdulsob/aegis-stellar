// Vigil accounts: email magic link (Supabase Auth) + optional Stellar wallet.
// Walletless use always works; an account only saves your watchlist, delivery
// subscriptions and flags. Server-side only: the service key never reaches
// the browser, and no secret value is returned or logged.
import { StrKey } from '@stellar/stellar-sdk';

export interface AccountUser { id: string; email: string }
export interface Owner { userId: string; email: string }

export const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((e || '').trim());
export function validStellarAddress(a: string): boolean {
  const v = (a || '').trim();
  try { return StrKey.isValidEd25519PublicKey(v); } catch { return /^G[A-Z2-7]{55}$/.test(v); }
}
export const shortAddress = (a: string) => a && a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;

const configured = () => Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
export const accountsConfigured = configured;

async function authFetch(path: string, init: RequestInit, fetchFn: typeof fetch) {
  return fetchFn(`${process.env.SUPABASE_URL}/auth/v1/${path}`, { ...init,
    signal: AbortSignal.timeout(10000),
    headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!,
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      'content-type': 'application/json', ...(init.headers as any || {}) } });
}

// Send a magic sign-in link. Creates the account on first use.
export async function sendMagicLink(email: string, redirectTo: string, fetchFn: typeof fetch = fetch) {
  const e = (email || '').trim().toLowerCase();
  if (!validEmail(e)) throw new Error('Enter a valid email address.');
  if (!configured()) throw new Error('Accounts are not switched on yet. You can still watch pools and get flagged without an account.');
  const r = await authFetch(`otp?redirect_to=${encodeURIComponent(redirectTo)}`,
    { method: 'POST', body: JSON.stringify({ email: e, create_user: true }) }, fetchFn);
  if (!r.ok) {
    const body = await r.text().catch(() => '');
    if (/rate|too many/i.test(body)) throw new Error('Too many sign-in emails just now. Wait a minute and try again.');
    throw new Error('The sign-in email could not be sent. Check the address and try again.');
  }
  return { sent: true, email: e,
    message: 'Check your email for a Vigil sign-in link. It signs you in and creates your account if this is your first time.' };
}

export async function verifyAccessToken(token: string, fetchFn: typeof fetch = fetch): Promise<AccountUser | null> {
  if (!token || !configured()) return null;
  try {
    const r = await fetchFn(`${process.env.SUPABASE_URL}/auth/v1/user`, {
      signal: AbortSignal.timeout(10000),
      headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!, Authorization: `Bearer ${token}` } });
    if (!r.ok) return null;
    const u = await r.json().catch(() => null);
    return u?.id && u?.email ? { id: u.id, email: u.email } : null;
  } catch { return null; }
}

export async function signOut(token: string, fetchFn: typeof fetch = fetch) {
  if (token && configured()) {
    await fetchFn(`${process.env.SUPABASE_URL}/auth/v1/logout`, { method: 'POST',
      signal: AbortSignal.timeout(10000),
      headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!, Authorization: `Bearer ${token}` } })
      .catch(() => null);
  }
  return { signedOut: true };
}

// Optional owner from an Authorization header. No header = walletless guest.
export async function ownerFromRequest(req: { headers: { get(name: string): string | null } },
  fetchFn: typeof fetch = fetch): Promise<Owner | null> {
  const h = req.headers.get('authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!token) return null;
  const user = await verifyAccessToken(token, fetchFn);
  if (!user) throw new Error('Your sign-in has expired. Sign in again, or continue without an account.');
  return { userId: user.id, email: user.email };
}

async function rest(path: string, init: RequestInit = {}) {
  if (!configured()) return null;
  try {
    const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, { ...init,
      signal: AbortSignal.timeout(10000),
      headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!,
        Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
        'content-type': 'application/json', Prefer: 'resolution=merge-duplicates,return=representation',
        ...(init.headers as any || {}) } });
    if (!r.ok) return null;
    return r.status === 204 ? true : r.json().catch(() => null);
  } catch { return null; }
}

const memProfiles = new Map<string, { email: string; walletAddress: string | null }>();
export async function getProfile(user: AccountUser) {
  const rows = await rest(`aegis_profiles?user_id=eq.${encodeURIComponent(user.id)}&select=*&limit=1`);
  const row = Array.isArray(rows) ? rows[0] : null;
  if (row) return { email: user.email, walletAddress: row.wallet_address || null };
  const mem = memProfiles.get(user.id);
  return { email: user.email, walletAddress: mem?.walletAddress || null };
}
export async function linkWallet(user: AccountUser, address: string) {
  const a = (address || '').trim();
  if (!validStellarAddress(a)) throw new Error('That is not a valid Stellar wallet address (it starts with G).');
  memProfiles.set(user.id, { email: user.email, walletAddress: a });
  const saved = await rest('aegis_profiles?on_conflict=user_id', { method: 'POST',
    body: JSON.stringify({ user_id: user.id, email: user.email, wallet_address: a,
      updated_at: new Date().toISOString() }) });
  return { walletAddress: a, saved: Boolean(saved),
    message: saved ? 'Wallet linked to your account. It is never required to use Vigil.'
      : 'Wallet linked for this session. Permanent saving switches on with the account update.' };
}
export async function ensureProfile(user: AccountUser) {
  if (!memProfiles.has(user.id)) memProfiles.set(user.id, { email: user.email, walletAddress: null });
  await rest('aegis_profiles?on_conflict=user_id', { method: 'POST',
    body: JSON.stringify({ user_id: user.id, email: user.email, updated_at: new Date().toISOString() }) });
}

// Saved account items: watchlist entries and delivery subscriptions owned by
// a signed-in user, separate from the shared public watchlist.
const memItems: any[] = [];
export async function saveAccountItem(user: AccountUser, kind: 'watch'|'delivery', target: string, detail: any = {}) {
  const item = { userId: user.id, email: user.email, kind, target, detail, at: new Date().toISOString() };
  if (!memItems.some(x => x.userId === user.id && x.kind === kind && x.target === target)) memItems.push(item);
  await rest('aegis_account_items?on_conflict=user_id,kind,target', { method: 'POST',
    body: JSON.stringify({ user_id: user.id, email: user.email, kind, target, detail }) });
  return item;
}
export async function listAccountItems(user: AccountUser) {
  const rows = await rest(`aegis_account_items?user_id=eq.${encodeURIComponent(user.id)}&select=*&order=created_at.asc&limit=100`);
  const fromDb = Array.isArray(rows) ? rows.map((r: any) => ({ kind: r.kind, target: r.target,
    detail: r.detail || {}, at: r.created_at })) : [];
  const seen = new Set(fromDb.map(x => x.kind + ':' + x.target));
  const fromMem = memItems.filter(x => x.userId === user.id && !seen.has(x.kind + ':' + x.target))
    .map(x => ({ kind: x.kind, target: x.target, detail: x.detail, at: x.at }));
  return [...fromDb, ...fromMem];
}
export const resetAccountForTests = () => { memItems.length = 0; memProfiles.clear(); };
