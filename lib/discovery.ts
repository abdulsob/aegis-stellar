// Layer 1 — Stellar discovery. Finds and classifies targets; does not assess.
// Operating network: Stellar Testnet (Horizon + Soroban RPC, keyless).
// Mainnet historical specimens never appear as selectable live Testnet pools.
import { rpc, xdr } from '@stellar/stellar-sdk';
export const TESTNET_BLEND_REFERENCE = { name: 'Blend Testnet reference pool',
  id: 'CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF' };
// Known Mainnet historical specimen addresses, for labelling only.
export const MAINNET_HISTORICAL_SPECIMENS = [
  { name: 'YieldBlox', id: 'CCCCIQSDILITHMM7PBSLVDT5MISSY7R26MNZXCX4H7J5JQ5FPIYOGYFS' },
  { name: 'Fixed', id: 'CAJJZSGMMM3PD7N33TAPHGBUGTB43OC73HVIK2L2G6BNGGGYOSSYBXBD' },
  { name: 'Fixed v2.1', id: 'CBAKAZUEJBAFA2DCGBRS2WKJT3FNIMJBHTFL76AY7XMAVEINQNNIQWAO' },
  { name: 'Orbit', id: 'CAE7QVOMBLZ53CDRGK3UNRRHG5EZ5NQA7HHTFASEMYBWHG6MDFZTYHXC' }];

export const KNOWN_PROTOCOLS = [
  { name: 'Blend', type: 'Lending', adapter: 'blend', note: 'Testnet lending adapter: complete deploy history via stellar.expert events (keyless) + reward_zone; pool configuration, oracle, economic model and safeguard rerun. Mainnet Orbit/YieldBlox are labelled historical specimens only.' },
  { name: 'Soroswap', type: 'AMM', adapter: 'soroswap', note: 'Live testnet adapter: factory enumeration all_pairs_length/all_pairs(i), pair reserves and LP supply via keyless RPC simulation.' },
  { name: 'Aquarius', type: 'AMM', adapter: 'aquarius', note: 'Live testnet adapter: router get_pools(sorted tokens), pool reserves and total shares via keyless RPC simulation.' },
  { name: 'Phoenix', type: 'AMM', adapter: 'generic', note: 'No published testnet deployment found — labelled absent/unverified. Generic configuration assessment only; no adapter claimed.' },
];
export const isContractId = (s: string) => /^C[A-Z2-7]{55}$/.test((s || '').trim());
export const isAccountId = (s: string) => /^G[A-Z2-7]{55}$/.test((s || '').trim());

export function searchTargets(query: string) {
  const q = (query || '').trim().toLowerCase();
  const pools = (!q || /blend|lending|pool/.test(q) || TESTNET_BLEND_REFERENCE.name.toLowerCase().includes(q))
    ? [{ kind: 'blend-pool', name: TESTNET_BLEND_REFERENCE.name, id: TESTNET_BLEND_REFERENCE.id,
        adapter: 'blend', network: 'Stellar Testnet',
        label: 'Testnet reference address; verified live on investigation' }]
    : [];
  const protocols = KNOWN_PROTOCOLS.filter(p => !q || p.name.toLowerCase().includes(q) || q.includes(p.name.toLowerCase()) || p.type.toLowerCase().split(' ').some(w=>q.includes(w)))
    .map(p => ({ kind: 'protocol', name: p.name, type: p.type, adapter: p.adapter, label: p.note }));
  return { pools, protocols };
}

export async function inspectContract(address: string) {
  const id = (address || '').trim();
  if (!isContractId(id)) throw new Error('Contract address must be a Stellar contract ID (C..., 56 characters).');
  const server = new rpc.Server(process.env.STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org');
  const known = id === TESTNET_BLEND_REFERENCE.id ? TESTNET_BLEND_REFERENCE : null;
  const historical = MAINNET_HISTORICAL_SPECIMENS.find(p => p.id === id) || null;
  try {
    const entry: any = await server.getContractData(id, xdr.ScVal.scvLedgerKeyContractInstance());
    const wasmHash = entry?.val?.contract_data?.val?.contract_instance?.executable?.wasm ?? (JSON.stringify(entry?.val??{}).match(/"wasm":"([a-f0-9]{64})"/)?.[1] ?? null);
    return { address: id, exists: true, wasmHash,
      lastModifiedLedger: entry?.lastModifiedLedgerSeq ?? null, liveUntilLedger: entry?.liveUntilLedgerSeq ?? null,
      classification: known ? `Known Blend Testnet pool: ${known.name}`
        : historical ? `Known Blend Mainnet historical specimen: ${historical.name} (instance readable on Testnet; treated as unknown Testnet contract)`
        : 'Unknown / unclassified contract',
      adapter: known ? 'blend' : 'unknown', network: 'Stellar Testnet', historicalSpecimen: !!historical,
      capability: known
        ? 'Blend Testnet adapter: reserves, oracle, status, economic model, safeguard rerun, evidence.'
        : 'Unknown-contract adapter: existence and wasm hash verified live on Testnet. Vigil cannot yet read this contract\u2019s financial semantics; no safety verdict is given.',
      source: 'Soroban Testnet RPC getContractData (instance), keyless' };
  } catch (e: any) {
    return { address: id, exists: false, wasmHash: null, lastModifiedLedger: null,
      classification: known ? `Known Blend Testnet pool: ${known.name} (instance read failed)`
        : historical ? `Known Blend Mainnet historical specimen: ${historical.name}; not deployed/readable on Testnet`
        : 'Not found / unreadable on Testnet',
      adapter: known ? 'blend' : 'unknown', network: 'Stellar Testnet', historicalSpecimen: !!historical,
      capability: historical
        ? 'This is a Mainnet historical specimen address. Vigil does not substitute a Mainnet assessment for a Testnet investigation.'
        : 'Contract instance could not be read via Soroban Testnet RPC. It may not be deployed on Testnet, or its instance entry has expired. No assessment is fabricated.',
      source: 'Soroban Testnet RPC getContractData (instance), keyless', error: e.message };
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
