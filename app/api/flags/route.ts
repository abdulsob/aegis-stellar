import { NextResponse } from 'next/server';
import { listFlags } from '../../../lib/flags';
export const dynamic='force-dynamic';
export async function GET(){ return NextResponse.json(listFlags()); }
