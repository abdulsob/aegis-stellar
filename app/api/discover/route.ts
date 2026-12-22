import { NextResponse } from 'next/server';
import { discoverPools } from '../../../lib/live';
export const dynamic='force-dynamic'; export const maxDuration=60;
export async function GET(){return NextResponse.json({fetchedAt:new Date().toISOString(),pools:await discoverPools()});}
