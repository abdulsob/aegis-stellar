// Verified contract admin / upgrade / oracle max_dev reads (23 Dec 2026).
// Interfaces verified live by RPC simulation + instance-storage reads:
// - Blend pool (v2): get_admin() -> Address; instance storage Admin/Config/
//   Name/Backstop. upgrade(BytesN<32>) simulation -> MissingValue (no such
//   entrypoint found under that name/signature; labelled, not proof of
//   immutability under every possible name).
// - Blend oracle-aggregator: instance Admin/Assets/Oracles/Base/BaseAssets/
//   Decimals/MaxAge; Assets maps "Stellar,<contract>" -> {asset, max_dev,
//   oracle_index}; max_dev is percent, 0 or >=100 = guard disabled.
//   Newer builds also expose asset_configs()/oracles().
// - Orbit bridge oracle (CAD2MCFU...): instance ["ADMIN"]/["StellarOracle"]/
//   ["OtherOracle"], persistent ["BRIDGE", asset] -> bridged asset. It has
//   NO Assets/max_dev storage: no deviation guard is configured there.
// - Reflector feed (StellarOracle CALI2BYU...): admin()/assets()/decimals()/
//   resolution()/base(); instance admin/assets/base_asset/resolution/...;
//   no max_dev (the guard, when present, lives in the aggregator).
// Anything unreadable is returned as unknown with the evidence, never guessed.
import { rpc, Contract, TransactionBuilder, Networks, Account, scValToNative, Address, xdr } from '@stellar/stellar-sdk';

export const MAINNET_RPC = 'https://mainnet.sorobanrpc.com';
export const TESTNET_RPC = process.env.STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org';
const SOURCE = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';

export interface SimResult { ok: boolean; value?: any; error?: string }
export async function simRead(id: string, fn: string, args: any[] = [],
  rpcUrl: string = MAINNET_RPC, passphrase: string = Networks.PUBLIC): Promise<SimResult> {
  try {
    const srv = new rpc.Server(rpcUrl);
    const tx = new TransactionBuilder(new Account(SOURCE, '0'), { fee: '100', networkPassphrase: passphrase })
      .addOperation(new Contract(id).call(fn, ...args)).setTimeout(30).build();
    const r: any = await srv.simulateTransaction(tx);
    if (r.result?.retval) return { ok: true, value: scValToNative(r.result.retval) };
    return { ok: false, error: String(r.error || 'no result').slice(0, 240) };
  } catch (e: any) { return { ok: false, error: String(e.message || e).slice(0, 240) }; }
}

const keyLabel = (k: any): string =>
  Array.isArray(k) ? k.map(x => Array.isArray(x) ? x.join(',') : String(x)).join('/') : String(k);
const jsonSafe = (v: any): any => typeof v === 'bigint' ? v.toString()
  : Array.isArray(v) ? v.map(jsonSafe)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, jsonSafe(x)])) : v;

export interface InstanceRead { exists: boolean; wasmHash: string | null;
  liveUntilLedger: number | null; lastModifiedLedger: number | null;
  storage: Record<string, any>; keys: string[]; error?: string }
export async function readInstanceStorage(id: string, rpcUrl: string = MAINNET_RPC): Promise<InstanceRead> {
  try {
    const srv = new rpc.Server(rpcUrl);
    const key = xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
      contract: Address.fromString(id).toScAddress(),
      key: xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: xdr.ContractDataDurability.persistent }));
    const res: any = await srv.getLedgerEntries(key);
    const entry = res.entries?.[0];
    if (!entry) return { exists: false, wasmHash: null, liveUntilLedger: null, lastModifiedLedger: null,
      storage: {}, keys: [], error: 'No contract instance entry on this network (not deployed here, or archived/expired).' };
    const cd: any = xdr.expectUnionVariant(entry.val, 'contractData').contractData;
    const inst: any = xdr.expectUnionVariant(cd.val, 'scvContractInstance').instance;
    const wasmHash = xdr.expectUnionVariant(inst.executable, 'contractExecutableWasm').wasmHash.toString('hex');
    const storage: Record<string, any> = {};
    for (const en of inst.storage || []) {
      try { storage[keyLabel(scValToNative(en.key))] = jsonSafe(scValToNative(en.val)); } catch { /* undecodable entry skipped, key absence is labelled via keys */ }
    }
    return { exists: true, wasmHash, liveUntilLedger: entry.liveUntilLedgerSeq ?? null,
      lastModifiedLedger: entry.lastModifiedLedgerSeq ?? null, storage, keys: Object.keys(storage) };
  } catch (e: any) {
    return { exists: false, wasmHash: null, liveUntilLedger: null, lastModifiedLedger: null,
      storage: {}, keys: [], error: String(e.message || e).slice(0, 240) };
  }
}

export async function readPersistentKey(id: string, keyScVal: any, rpcUrl: string = MAINNET_RPC) {
  try {
    const srv = new rpc.Server(rpcUrl);
    const key = xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
      contract: Address.fromString(id).toScAddress(), key: keyScVal,
      durability: xdr.ContractDataDurability.persistent }));
    const res: any = await srv.getLedgerEntries(key);
    const entry = res.entries?.[0];
    if (!entry) return { exists: false, value: null, liveUntilLedger: null };
    const cd: any = xdr.expectUnionVariant(entry.val, 'contractData').contractData;
    return { exists: true, value: jsonSafe(scValToNative(cd.val)), liveUntilLedger: entry.liveUntilLedgerSeq ?? null };
  } catch (e: any) { return { exists: false, value: null, liveUntilLedger: null, error: String(e.message || e).slice(0, 240) }; }
}

// Pure: admin from instance storage across the verified layouts.
export function adminFromStorage(storage: Record<string, any>): { admin: string | null; source: string | null } {
  for (const k of ['Admin', 'admin', 'ADMIN'])
    if (typeof storage?.[k] === 'string') return { admin: storage[k], source: `instance storage "${k}"` };
  return { admin: null, source: null };
}

export interface ContractAdminRead {
  address: string; admin: string | null; adminSource: string | null;
  wasmHash: string | null; liveUntilLedger: number | null; exists: boolean;
  upgrade: { entrypoint: 'upgrade(BytesN<32>)'; found: boolean | null; evidence: string };
  evidence: string; unknownReason?: string;
}
// Bounded: 2 admin sims + 1 upgrade sim + 1 instance read.
export async function readContractAdmin(id: string,
  opts: { rpcUrl?: string; passphrase?: string; instance?: InstanceRead } = {}): Promise<ContractAdminRead> {
  const rpcUrl = opts.rpcUrl || MAINNET_RPC, passphrase = opts.passphrase || Networks.PUBLIC;
  const inst = opts.instance || await readInstanceStorage(id, rpcUrl);
  let admin: string | null = null, adminSource: string | null = null;
  const attempts: string[] = [];
  for (const fn of ['get_admin', 'admin']) {
    const r = await simRead(id, fn, [], rpcUrl, passphrase);
    if (r.ok && typeof r.value === 'string') { admin = r.value; adminSource = `${fn}() RPC simulation`; break; }
    attempts.push(`${fn}(): ${r.ok ? 'non-address result' : (r.error || '').slice(0, 80)}`);
  }
  if (!admin) { const fromStore = adminFromStorage(inst.storage); admin = fromStore.admin; adminSource = fromStore.source; }
  const up = await simRead(id, 'upgrade', [xdr.ScVal.scvBytes(Buffer.alloc(32, 1))], rpcUrl, passphrase);
  const upgradeFound = up.ok ? true : /MissingValue/.test(up.error || '') ? false : null;
  return { address: id, admin, adminSource, wasmHash: inst.wasmHash,
    liveUntilLedger: inst.liveUntilLedger, exists: inst.exists,
    upgrade: { entrypoint: 'upgrade(BytesN<32>)', found: upgradeFound,
      evidence: upgradeFound === false
        ? 'upgrade(BytesN<32>) simulation returned MissingValue: no entrypoint under that name/signature. Other upgrade names are not probed; semantics are monitored via wasm hash.'
        : upgradeFound === true ? 'upgrade(BytesN<32>) simulation succeeded read-only (unexpected); treat as upgradeable.'
        : `upgrade(BytesN<32>) simulation inconclusive: ${up.error}. Entrypoint presence unknown (auth-gated entrypoints also fail simulation).` },
    evidence: admin ? `Admin ${admin} via ${adminSource}; wasm ${inst.wasmHash ? inst.wasmHash.slice(0, 16) + '…' : 'unread'}, liveUntilLedger ${inst.liveUntilLedger ?? 'unread'}.`
      : `Admin not read. Attempts: ${attempts.join('; ')}; instance keys: ${inst.keys.join(', ') || 'none'}${inst.error ? '; ' + inst.error : ''}. Unknown is not safe.`,
    ...(admin ? {} : { unknownReason: 'No get_admin()/admin() result and no Admin/admin/ADMIN instance key on this network.' }) };
}

export interface OracleAssetConfig { assetKey: string; feedAsset: any; maxDevPct: number | null;
  guardDisabled: boolean | null; oracleIndex: number | null }
export interface OracleConfig {
  oracle: string; layout: 'blend-aggregator' | 'orbit-bridge' | 'reflector-feed' | 'unknown';
  admin: string | null; adminSource: string | null; wasmHash: string | null; liveUntilLedger: number | null;
  maxDevStatus: 'read' | 'absent-no-guard-storage' | 'unknown';
  assetConfigs: OracleAssetConfig[]; base: any; baseAssets: any[]; oracles: any[];
  stellarOracle: string | null; otherOracle: string | null; bridges: Record<string, any>;
  decimals: number | null; resolutionSec: number | null; maxAgeSec: number | null;
  evidence: string; unknownReason?: string;
}
// Pure parser over instance storage (verified layouts above). Testable offline.
export function parseOracleInstance(oracle: string, inst: InstanceRead): OracleConfig {
  const s = inst.storage || {};
  const { admin, source } = adminFromStorage(s);
  const base: OracleConfig = { oracle, layout: 'unknown', admin, adminSource: source,
    wasmHash: inst.wasmHash, liveUntilLedger: inst.liveUntilLedger, maxDevStatus: 'unknown',
    assetConfigs: [], base: null, baseAssets: [], oracles: [], stellarOracle: null,
    otherOracle: null, bridges: {}, decimals: typeof s.Decimals === 'number' ? s.Decimals
      : typeof s.decimals === 'number' ? s.decimals : null,
    resolutionSec: null, maxAgeSec: null, evidence: '' };
  if (s.Assets && typeof s.Assets === 'object' && !Array.isArray(s.Assets)) {
    base.layout = 'blend-aggregator'; base.maxDevStatus = 'read';
    base.base = s.Base ?? null; base.baseAssets = Array.isArray(s.BaseAssets) ? s.BaseAssets : [];
    base.oracles = Array.isArray(s.Oracles) ? s.Oracles : [];
    base.maxAgeSec = s.MaxAge != null ? Number(s.MaxAge) : null;
    base.assetConfigs = Object.entries(s.Assets).map(([assetKey, v]: [string, any]) => {
      const maxDev = v?.max_dev != null ? Number(v.max_dev) : null;
      return { assetKey, feedAsset: v?.asset ?? null, maxDevPct: maxDev,
        guardDisabled: maxDev == null ? null : (maxDev === 0 || maxDev >= 100),
        oracleIndex: v?.oracle_index != null ? Number(v.oracle_index) : null };
    });
    base.evidence = `Blend oracle-aggregator instance storage read live: Admin, Assets (${base.assetConfigs.length} per-asset max_dev configs), Oracles (${base.oracles.length} feeds), MaxAge ${base.maxAgeSec ?? 'unread'}s. max_dev is percent vs previous round; 0/>=100 disables the guard.`;
    return base;
  }
  if (typeof s.StellarOracle === 'string' || typeof s.OtherOracle === 'string') {
    base.layout = 'orbit-bridge'; base.maxDevStatus = 'absent-no-guard-storage';
    base.stellarOracle = s.StellarOracle ?? null; base.otherOracle = s.OtherOracle ?? null;
    base.evidence = `Orbit bridge oracle instance storage read live: ADMIN, StellarOracle ${base.stellarOracle}, OtherOracle ${base.otherOracle}. No Assets/max_dev storage exists in this contract: no deviation guard is configured in the bridge; prices route to the Reflector feeds. Any guard percentage used in modelling remains a labelled assumption, not an observed setting.`;
    return base;
  }
  if (Array.isArray(s.assets) && (s.resolution != null || s.base_asset != null)) {
    base.layout = 'reflector-feed'; base.maxDevStatus = 'absent-no-guard-storage';
    base.base = s.base_asset ?? null;
    base.resolutionSec = s.resolution != null ? Number(s.resolution) / 1000 : null;
    base.evidence = `Reflector feed instance storage read live: admin, ${s.assets.length} assets, resolution ${base.resolutionSec ?? 'unread'}s, decimals ${base.decimals ?? 'unread'}. No max_dev in the feed; a deviation guard exists only if the consuming aggregator configures one.`;
    return base;
  }
  base.evidence = `Oracle instance storage keys (${inst.keys.join(', ') || 'none'}) match no verified layout (Blend aggregator / Orbit bridge / Reflector feed)${inst.error ? '; ' + inst.error : ''}. max_dev unknown, never assumed.`;
  base.unknownReason = 'Unrecognised oracle storage layout or unreadable instance.';
  return base;
}

export async function readOracleConfig(oracle: string,
  opts: { rpcUrl?: string; bridgeAssetIds?: string[] } = {}): Promise<OracleConfig> {
  const rpcUrl = opts.rpcUrl || MAINNET_RPC;
  const inst = await readInstanceStorage(oracle, rpcUrl);
  const cfg = parseOracleInstance(oracle, inst);
  if (cfg.layout === 'orbit-bridge' && opts.bridgeAssetIds?.length) {
    for (const assetId of opts.bridgeAssetIds.slice(0, 8)) { // bounded
      const k = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('BRIDGE'),
        xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Stellar'), new Address(assetId).toScVal()])]);
      const r = await readPersistentKey(oracle, k, rpcUrl);
      if (r.exists) cfg.bridges[assetId] = r.value;
    }
    if (Object.keys(cfg.bridges).length)
      cfg.evidence += ` BRIDGE mappings read: ${Object.entries(cfg.bridges).map(([a, b]) => `${a.slice(0, 8)}…->${JSON.stringify(b)}`).join(', ')}.`;
  }
  return cfg;
}

export const maxDevForAsset = (cfg: OracleConfig | null | undefined, assetId: string) =>
  cfg?.assetConfigs.find(c => c.assetKey === `Stellar,${assetId}` || c.assetKey.endsWith(assetId)) || null;

// Arbitrary Blend pool probe (unregistered contract): instance layout first,
// then PoolV2 load on the network where the instance exists. Bounded.
export async function readBlendPool(id: string,
  network: 'testnet' | 'mainnet-historical' = 'testnet'): Promise<any | null> {
  const { PoolV2 } = await import('@blend-capital/blend-sdk');
  // Testnet by default; Mainnet only when explicitly requested as a
  // labelled historical specimen. Never probe Mainnet first.
  for (const net of [network === 'mainnet-historical'
    ? { name: 'mainnet (historical specimen)', rpc: MAINNET_RPC, passphrase: Networks.PUBLIC }
    : { name: 'testnet', rpc: TESTNET_RPC, passphrase: Networks.TESTNET }]) {
    const inst = await readInstanceStorage(id, net.rpc);
    if (!inst.exists || !('Config' in inst.storage) || !('Backstop' in inst.storage)) continue;
    try {
      const pool: any = await PoolV2.load({ passphrase: net.passphrase, rpc: net.rpc } as any, id);
      const oracleCfg = pool.metadata.oracle
        ? await readOracleConfig(pool.metadata.oracle, { rpcUrl: net.rpc }).catch(() => null) : null;
      return { kind: 'blend-pool', network: net.name, id, name: pool.metadata.name,
        admin: pool.metadata.admin, wasmHash: pool.metadata.wasmHash,
        status: pool.metadata.status, oracle: pool.metadata.oracle, oracleConfig: oracleCfg,
        reserves: [...pool.reserves.entries()].map(([assetId, r]: any) => ({ assetId,
          cFactor: Number(r.config.c_factor) / 1e7, lFactor: Number(r.config.l_factor) / 1e7,
          supplyCap: Number(BigInt(r.config.supply_cap)) / 10 ** r.config.decimals })),
        evidence: `Blend pool instance layout (Admin/Config/Name/Backstop) verified on ${net.name}; reserves/admin/oracle read live via Blend SDK + RPC.` };
    } catch { return null; }
  }
  return null;
}
