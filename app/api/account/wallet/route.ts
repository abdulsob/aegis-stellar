import { NextRequest, NextResponse } from 'next/server';
import { ownerFromRequest, linkWallet } from '../../../../lib/account';
export const dynamic = 'force-dynamic';
// Optional Stellar wallet link. Never required to use Vigil.
export async function POST(req: NextRequest) {
  try {
    const owner = await ownerFromRequest(req);
    if (!owner) return NextResponse.json({ error: 'Sign in with email first, then link a wallet if you want. A wallet is never required.' }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    return NextResponse.json(await linkWallet({ id: owner.userId, email: owner.email }, body.address || ''));
  } catch (e: any) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}
