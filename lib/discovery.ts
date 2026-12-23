// Layer 1 — Stellar discovery. Finds and classifies targets; does not assess.
// Sources verified keyless 23 Dec 2026: Horizon, Soroban RPC (mainnet.sorobanrpc.com).
// stellar.expert public API returned 402 Payment Required — not used.
import { rpc, xdr } from '@stellar/stellar-sdk';
import { REGISTRY } from './live';

export const KNOWN_PROTOCOLS = [
  { name: 'Blend', type: 'Lending', adapter: 'blend', note: 'Full adapter. Testnet complete deploy history via stellar.expert events (keyless) + reward_zone; mainnet curated registry auto-verified live (no bounded keyless complete history route).' },
  { name: 'Soroswap', type: 'AMM', adapter: 'soroswap', note: 'Live testnet adapter: factory enumeration all_pairs_length/all_pairs(i), pair reserves and LP supply via keyless RPC simulation.' },
  { name: 'Aquarius', type: 'AMM', adapter: 'aquarius', note: 'Live testnet adapter: router get_pools(sorted tokens), pool reserves and total shares via keyless RPC simulation.' },
  { name: 'Phoenix', type: 'AMM', adapter: 'generic', note: 'No published testnet deployment found — labelled absent/unverified. Generic configuration assessment only; no adapter claimed.' },
];
export const isContractId = (s: string) => /^C[A-Z2-7]{55}$/.test((s || '').trim());
export const isAccountId = (s: string) => /^G[A-Z2-7]{55}$/.test((s || '').trim());

export function searchTargets(query: string) {
  const q = (query || '').trim().toLowerCase();
  const pools = REGISTRY.filter(p => !q || p.name.toLowerCase().includes(q) || /blend|lending|pool/.test(q))
    .map(p => ({ kind: 'blend-pool', name: `${p.name} (Blend)`, id: p.id, adapter: 'blend',
      label: 'Curated registry, verified live on assessment' }));
  const protocols = KNOWN_PROTOCOLS.filter(p => !q || p.name.toLowerCase().includes(q) || q.includes(p.name.toLowerCase()) || p.type.toLowerCase().split(' ').some(w=>q.includes(w)))
    .map(p => ({ kind: 'protocol', name: p.name, type: p.type, adapter: p.adapter, label: p.note }));
  return { pools, protocols };
}

export async function inspectContract(address: string) {
  const id = (address || '').trim();
  if (!isContractId(id)) throw new Error('Contract address must be a Stellar contract ID (C..., 56 characters).');
  const server = new rpc.Server(process.env.STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org');
  const known = REGISTRY.find(p => p.id === id);
  try {
    const entry: any = await server.getContractData(id, xdr.ScVal.scvLedgerKeyContractInstance());
    const wasmHash = entry?.val?.contract_data?.val?.contract_instance?.executable?.wasm ?? (JSON.stringify(entry?.val??{}).match(/"wasm":"([a-f0-9]{64})"/)?.[1] ?? null);
    return { address: id, exists: true, wasmHash,
      lastModifiedLedger: entry?.lastModifiedLedgerSeq ?? null, liveUntilLedger: entry?.liveUntilLedgerSeq ?? null,
      classification: known ? `Known Blend pool: ${known.name}` : 'Unknown / unclassified contract',
      adapter: known ? 'blend' : 'unknown',
      capability: known
        ? 'Full Blend adapter: live reserves, oracle, status, configuration assessment, safeguards, evidence.'
        : 'Unknown-contract adapter: existence and wasm hash verified live. Aegis cannot yet read this contract\u2019s financial semantics; assess it via the generic configuration check with user-supplied parameters, labelled as such.',
      source: 'Soroban RPC getContractData (instance), keyless' };
  } catch (e: any) {
    return { address: id, exists: false, wasmHash: null, lastModifiedLedger: null,
      classification: known ? `Known Blend pool: ${known.name} (instance read failed)` : 'Not found / unreadable',
      adapter: known ? 'blend' : 'unknown',
      capability: 'Contract instance could not be read via Soroban RPC. It may not exist on mainnet, or its instance entry has expired. No assessment is fabricated.',
      source: 'Soroban RPC getContractData (instance), keyless', error: e.message };
  }
}

export async function discoverAsset(code: string) {
  const c = (code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{1,12}$/.test(c)) throw new Error('Asset code must be 1-12 alphanumeric characters.');
  const r = await fetch(`https://horizon-testnet.stellar.org/assets?asset_code=${c}&limit=10&order=desc`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`Horizon asset discovery failed (${r.status}).`);
  const j = await r.json();
  return (j._embedded?.records || []).map((a: any) => ({
    code: a.asset_code, issuer: a.asset_issuer, type: a.asset_type,
    accounts: a.accounts?.authorized ?? null, source: 'Horizon /assets, keyless' }));
}
