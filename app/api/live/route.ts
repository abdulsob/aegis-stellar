import { NextResponse } from 'next/server';
import { NETWORK } from '../../../lib/network';
export const dynamic = 'force-dynamic';

// The former endpoint returned a Mainnet Blend assessment under a Testnet
// product configuration. Until the complete cross-layer model is implemented
// against verified Testnet market + pool data, fail closed rather than label
// historical Mainnet data as live Testnet evidence.
export async function GET() {
  return NextResponse.json({
    error: 'Testnet live economic assessment is not yet available',
    network: NETWORK.name,
    status: 'not-yet-supported',
    detail: 'Protocol discovery and read-only contract investigations are available on Testnet. The former Mainnet Blend assessment is not served here, and no Mainnet market data is substituted. Select a deployed Testnet contract in Investigations to inspect supported on-chain configuration.',
    available: ['/api/investigate'],
    historicalSpecimen: 'Orbit/YieldBlox Mainnet regression specimen is retained for labelled tests only.',
  }, { status: 503 });
}
