// Explicit network configuration (founder decision 23 Dec 2026).
// Operating environment: Stellar Testnet. Investigation data layer and
// evidence layer are Testnet. Mainnet Orbit/YieldBlox are regression
// specimens only, labelled mainnet historical — never testnet demo data.
// Walletless: no Freighter, no user signing. Evidence recording uses a
// backend-controlled signing account server-side only; secret never in
// browser or repo (env var name only referenced here).
export const NETWORK = {
  name: 'Stellar Testnet',
  horizon: process.env.STELLAR_HORIZON_URL || 'https://horizon-testnet.stellar.org',
  rpc: process.env.STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org',
  passphrase: 'Test SDF Network ; September 2015',
  evidenceContract: 'CCNSA73PPIKJL4NTMLPZYAZIP2NRYQSXASOIWIFHMTHKSX7VEMNIELT2',
  evidenceNetwork: 'Soroban Testnet',
  signerEnvVar: 'AEGIS_EVIDENCE_SIGNER_SECRET', // server-side only, never exposed
  mainnetSpecimens: 'Orbit/YieldBlox mainnet findings are labelled mainnet historical regression specimens, not testnet data.',
};
