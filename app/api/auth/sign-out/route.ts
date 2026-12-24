import { NextRequest, NextResponse } from 'next/server';
import { signOut } from '../../../../lib/account';
export const dynamic = 'force-dynamic';
export async function POST(req: NextRequest) {
  const h = req.headers.get('authorization') || '';
  return NextResponse.json(await signOut(h.startsWith('Bearer ') ? h.slice(7).trim() : ''));
}
