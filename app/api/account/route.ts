import { NextRequest, NextResponse } from 'next/server';
import { ownerFromRequest, getProfile, ensureProfile, listAccountItems } from '../../../lib/account';
import { loadFlags, watchlistForUser, flagsForUser } from '../../../lib/flags';
import { subscriptionsForUser } from '../../../lib/delivery';
export const dynamic = 'force-dynamic';
// Signed-in account: profile, saved watchlist, delivery subscriptions, flags.
export async function GET(req: NextRequest) {
  try {
    const owner = await ownerFromRequest(req);
    if (!owner) return NextResponse.json({ signedIn: false,
      message: 'No account needed. Sign in with email to save your watchlist, delivery and flags.' });
    const user = { id: owner.userId, email: owner.email };
    await ensureProfile(user);
    await loadFlags().catch(() => null);
    const [profile, items, subscriptions] = await Promise.all([
      getProfile(user), listAccountItems(user), subscriptionsForUser(user.id)]);
    const savedWatch = items.filter(i => i.kind === 'watch')
      .map(i => ({ target: i.target, at: i.at, kind: i.detail?.kind || 'watch' }));
    const watchlist = [...savedWatch,
      ...watchlistForUser(user.id).filter(w => !savedWatch.some(s => s.target === w.target))];
    const savedDelivery = items.filter(i => i.kind === 'delivery')
      .map(i => ({ id: i.detail?.id || i.target, channel: i.detail?.channel || 'in-app',
        pool: i.detail?.pool || '*', minSeverity: i.detail?.minSeverity || 'medium', at: i.at }));
    return NextResponse.json({ signedIn: true, email: user.email,
      walletAddress: profile.walletAddress, watchlist,
      subscriptions: subscriptions.length ? subscriptions : savedDelivery,
      flags: flagsForUser(user.id) });
  } catch (e: any) { return NextResponse.json({ error: e.message }, { status: 401 }); }
}
