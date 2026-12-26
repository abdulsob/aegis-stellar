// Layer 2 — Protocol adapters. Each declares what it can read and assess,
// and what it cannot. Blend is the first full adapter, not the boundary.
export const ADAPTER_VERSIONS: Record<string,string> = { blend:'blend/2', generic:'generic/2', soroswap:'soroswap/2', aquarius:'aquarius/2', 'stellar-amm':'stellar-amm/2', issuer:'issuer/1', dex:'dex/1', unknown:'unknown/2' };
export const ADAPTERS = [
  { id: 'blend', name: 'Blend lending adapter (Testnet)', status: 'live', version: 'blend/2',
    reads: ['Pool reserves, caps, collateral/liquidation factors, max utilisation', 'Pool status (frozen/on-ice/active)', 'Oracle contract and prices','Pool admin (get_admin/instance Admin), wasm hash, oracle layout + per-asset max_dev (Blend aggregator Assets; Orbit bridge absence verified)', 'Borrowable liquidity (cash and utilisation cap)'],
    assesses: ['Oracle-inflation capacity exposure on Testnet', 'Safeguard rerun, same scenario', 'Evidence hash and report history'],
    limits: ['Testnet enumeration complete via stellar.expert deploy events (keyless); Mainnet Orbit/YieldBlox are labelled historical specimens only, never substituted', 'Executable exit depth on Testnet is reported unknown unless read; manipulation cost not modelled without a read oracle window', 'Per-asset oracle max_dev read live from Blend aggregator Assets storage when present; Orbit bridge oracle has no max_dev storage (verified live), so its modelled guard stays a labelled assumption'] },
  { id: 'generic', version: ADAPTER_VERSIONS['generic'], name: 'Generic configuration adapter', status: 'live',
    reads: ['Live Horizon order book and trailing 300s trades for any classic asset pair', 'Horizon asset discovery by code'],
    assesses: ['Any protocol/pool/issuer configuration supplied by the user', 'Safeguards before/after', 'Evidence hash and report history'],
    limits: ['Configuration values user-supplied, labelled', 'AMM liquidity excluded', 'No protocol contract state read'] },
  { id: 'soroswap', version: ADAPTER_VERSIONS['soroswap'], name: 'Soroswap adapter (testnet)', status: 'live',
    reads: ['Factory pair enumeration (all_pairs_length/all_pairs)', 'Pair tokens, reserves, LP total supply'],
    assesses: ['Constant-product price impact, drain-to-double-price, LP withdrawal stress', 'Safeguard rerun, same trade scenario'],
    limits: ['LP concentration via stellar.expert testnet holders, complete only when sum == on-chain supply; mainnet holders API paid, not claimed there'] },
  { id: 'aquarius', version: ADAPTER_VERSIONS['aquarius'], name: 'Aquarius adapter (testnet)', status: 'live',
    reads: ['Router pool discovery get_pools(sorted tokens)', 'Pool tokens, reserves, total shares'],
    assesses: ['Constant-product price impact (concentrated pools labelled approximation), LP withdrawal stress', 'Safeguard rerun, same trade scenario'],
    limits: ['LP concentration via share-token holders (sum verified vs total shares); concentrated positions are not fungible LP tokens, labelled not enumerable'] },
  { id: 'stellar-amm', version: ADAPTER_VERSIONS['stellar-amm'], name: 'Stellar classic AMM adapter', status: 'live',
    reads: ['Horizon liquidity pools: reserves, fee, shares, trustlines'],
    assesses: ['Constant-product price impact with read fee, LP withdrawal stress', 'Safeguard rerun, same trade scenario'],
    limits: ['LP concentration via Horizon accounts current state, complete only when sum == total_shares'] },
  { id: 'issuer', name: 'Asset issuer adapter (Testnet)', status: 'live', version: 'issuer/1',
    reads: ['Horizon account flags (auth required/revocable/immutable/clawback)', 'Signers, thresholds, home domain', 'Issued assets: supply and account counts'],
    assesses: ['Supply subject to freeze/clawback, retained mint authority', 'Safeguard rerun: revoke controls / lock issuer, same supply scenario'],
    limits: ['Per-holder balances not enumerated; exposure counts issued supply aggregates'] },
  { id: 'dex', name: 'Stellar classic DEX adapter (Testnet)', status: 'live', version: 'dex/1',
    reads: ['Horizon order book and trailing trades for a classic asset pair'],
    assesses: ['Executable depth and concentration'],
    limits: ['AMM depth assessed separately, never merged'] },
  { id: 'unknown', version: ADAPTER_VERSIONS['unknown'], name: 'Unknown contract adapter', status: 'live',
    reads: ['Contract existence and wasm hash via Soroban RPC', 'Classification against known registries'],
    assesses: ['Nothing financial until semantics are known — routes to generic check'],
    limits: ['Financial semantics of unclassified contracts are not guessed'] },
];

export interface ProtocolAdapter {
  id: string; name: string;
  identify(target: string): Promise<{ classification: string; supportLevel: string }>;
  discoverPools(): Promise<any[]>;
  readConfiguration(poolId: string): Promise<any>;
  readAssetsReserves(poolId: string): Promise<any>;
  readOracleDependencies(poolId: string): Promise<any>;
  assess(poolId: string): Promise<any>;
  capabilities: string[]; limits: string[];
}
// Support levels: the shared ladder in lib/investigation.ts. Unknown
// contracts stop at classified; they never receive a safety assessment.
export { SUPPORT_LEVELS } from './investigation';
