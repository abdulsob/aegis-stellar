import { NextResponse } from 'next/server';
import { loadFlags } from '../../../lib/flags';
export const dynamic='force-dynamic';
// Flags feed + watchlist + per-target snapshots + persistence status
// (migration-safe: missing Supabase tables are reported, never thrown).
export async function GET(){ return NextResponse.json(await loadFlags()); }
