// Layer 2 — Protocol adapters. Each declares what it can read and assess,
// and what it cannot. Blend is the first full adapter, not the boundary.
export const ADAPTERS = [
  { id: 'blend', name: 'Blend adapter (full)', status: 'live',
    reads: ['Pool reserves, caps, collateral/liquidation factors, max utilisation', 'Pool status (frozen/on-ice/active)', 'Oracle contract and prices','Pool admin (get_admin/instance Admin), wasm hash, oracle layout + per-asset max_dev (Blend aggregator Assets; Orbit bridge absence verified)', 'Borrowable liquidity (cash and utilisation cap)'],
    assesses: ['Cross-layer oracle-to-liquidity exposure', 'Safeguards before/after', 'Evidence hash and report history'],
    limits: ['Testnet enumeration complete via stellar.expert deploy events (keyless); mainnet history partial (no bounded keyless complete route, stellar.expert mainnet paid), curated registry auto-verified live', 'Per-asset oracle max_dev read live from Blend aggregator Assets storage when present; Orbit bridge oracle has no max_dev storage (verified live), so its modelled guard stays a labelled assumption'] },
  { id: 'generic', name: 'Generic configuration adapter', status: 'live',
    reads: ['Live Horizon order book and trailing 300s trades for any classic asset pair', 'Horizon asset discovery by code'],
    assesses: ['Any protocol/pool/issuer configuration supplied by the user', 'Safeguards before/after', 'Evidence hash and report history'],
    limits: ['Configuration values user-supplied, labelled', 'AMM liquidity excluded', 'No protocol contract state read'] },
  { id: 'soroswap', name: 'Soroswap adapter (testnet)', status: 'live',
    reads: ['Factory pair enumeration (all_pairs_length/all_pairs)', 'Pair tokens, reserves, LP total supply'],
    assesses: ['AMM reserve depth and LP share for a named holder'],
    limits: ['LP concentration via stellar.expert testnet holders, complete only when sum == on-chain supply; mainnet holders API paid, not claimed there'] },
  { id: 'aquarius', name: 'Aquarius adapter (testnet)', status: 'live',
    reads: ['Router pool discovery get_pools(sorted tokens)', 'Pool tokens, reserves, total shares'],
    assesses: ['AMM reserve depth and LP share for a named holder'],
    limits: ['LP concentration via share-token holders (sum verified vs total shares); concentrated positions are not fungible LP tokens, labelled not enumerable'] },
  { id: 'stellar-amm', name: 'Stellar classic AMM adapter', status: 'live',
    reads: ['Horizon liquidity pools: reserves, fee, shares, trustlines'],
    assesses: ['Reserve depth, fee, trustline concentration proxy'],
    limits: ['LP concentration via Horizon accounts current state, complete only when sum == total_shares'] },
  { id: 'unknown', name: 'Unknown contract adapter', status: 'live',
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
// Support levels used across discovery: discovered -> identified ->
// classified -> supported -> fully investigated. Unknown contracts stop at
// classified; they never receive a generic safety assessment.
export const SUPPORT_LEVELS = ['discovered','identified','classified','supported','fully investigated'];
