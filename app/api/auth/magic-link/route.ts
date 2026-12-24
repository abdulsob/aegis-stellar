import { NextRequest, NextResponse } from 'next/server';
import { sendMagicLink } from '../../../../lib/account';
export const dynamic = 'force-dynamic';
// Email magic link: signs in, creates the account on first use. No password.
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const origin = req.nextUrl.origin;
    return NextResponse.json(await sendMagicLink(body.email || '', origin + '/?view=flags'));
  } catch (e: any) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}
