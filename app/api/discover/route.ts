import { NextResponse } from 'next/server';
import { protocolPresence } from '../../../lib/protocols';
export const dynamic='force-dynamic'; export const maxDuration=60;
// Testnet protocol discovery with coverage labels (Blend, Soroswap,
// Aquarius, Phoenix-absent). Mainnet pools are never listed as live.
export async function GET(){
  try{ return NextResponse.json({network:'Stellar Testnet',
    fetchedAt:new Date().toISOString(), presence:await protocolPresence()}); }
  catch(e:any){ return NextResponse.json({error:'Testnet discovery failed',detail:e.message,
    network:'Stellar Testnet'},{status:502}); }
}
