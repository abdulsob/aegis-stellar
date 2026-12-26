// Asset issuer investigation (Stellar Testnet, Horizon keyless reads).
// Issuer workspace only: controls, issued supply, freeze/clawback exposure,
// signers. No lending or AMM fields.
import { buildInvestigation, issuerEconomicModel, safeguardRerun, TESTNET,
  type Finding } from './investigation';
import { ADAPTER_VERSIONS } from './adapters';
import { enrichHunt } from './bughunt';

const HORIZON = 'https://horizon-testnet.stellar.org';
export async function investigateIssuer(account: string, assetCode?: string) {
  if (!/^G[A-Z2-7]{55}$/.test(account || ''))
    throw new Error('Issuer must be a Stellar account (G…, 56 characters).');
  const [acctRes, assetsRes] = await Promise.all([
    fetch(`${HORIZON}/accounts/${account}`, { cache: 'no-store' }),
    fetch(`${HORIZON}/assets?asset_issuer=${account}&limit=200&order=desc`, { cache: 'no-store' })]);
  if (!acctRes.ok) throw new Error(`Issuer account not found on Stellar Testnet (${acctRes.status}). No Mainnet data is substituted.`);
  const acct: any = await acctRes.json();
  const assetsJson: any = assetsRes.ok ? await assetsRes.json() : { _embedded: { records: [] } };
  let records = assetsJson._embedded?.records || [];
  if (assetCode) records = records.filter((a: any) => a.asset_code === assetCode);
  const assets = records.map((a: any) => ({ code: a.asset_code,
    amount: parseFloat(a.amount || a.balances?.authorized || '0') || 0,
    accounts: a.accounts?.authorized ?? a.num_accounts ?? 0,
    claimableBalances: a.claimable_balances_amount ?? null,
    liquidityPools: a.liquidity_pools_amount ?? null }));
  const f = acct.flags || {};
  const flags = { authRequired: !!f.auth_required, authRevocable: !!f.auth_revocable,
    authImmutable: !!f.auth_immutable, authClawbackEnabled: !!f.auth_clawback_enabled };
  const signers = (acct.signers || []).map((s: any) => ({ key: s.key, weight: s.weight, type: s.type }));
  const dependencies = { homeDomain: acct.home_domain || null,
    stellarTomlFetched: false, signerKeys: signers.map((x:any)=>x.key),
    singleKeyCanMeetHighThreshold: signers.some((x:any)=>x.weight >= (acct.thresholds?.high_threshold ?? Infinity)),
    issuedAssetCount: assets.length,
    holderAccountsTotal: assets.reduce((n:number,a:any)=>n+(a.accounts||0),0),
    supplyInLiquidityPools: assets.map((a:any)=>({code:a.code, amount:a.liquidityPools})),
    claimableBalances: assets.map((a:any)=>({code:a.code, amount:a.claimableBalances})),
    note: 'Dependencies are issuer account, signers, home domain and issued-asset aggregates; per-holder and stellar.toml content not enumerated.' };
  const model = issuerEconomicModel({ flags, assets, signerCount: signers.length,
    thresholds: acct.thresholds || null, dependencies });
  const m: any = model.metrics;
  const findings: Finding[] = [
    { id: 'issuer-freeze', severity: 'high',
      status: m.supplySubjectToFreeze > 0 ? 'triggered' : 'clear', title: 'Issuer can freeze holders',
      evidence: flags.authImmutable ? 'auth_immutable is set; issuer controls are locked.'
        : flags.authRevocable ? `auth_revocable is set: ${m.supplySubjectToFreeze} units (${m.supplySubjectToFreezePct}% of issued supply) can be frozen by deauthorising trustlines.`
        : 'auth_revocable is not set; trustlines cannot be deauthorised by the issuer.',
      invalidation: 'Setting auth_immutable (after clearing revocable/clawback) clears this permanently.',
      recommendation: 'Clear auth_revocable and set auth_immutable once issuance policy is final, or disclose freeze power to holders and integrators.' },
    { id: 'issuer-clawback', severity: 'high',
      status: m.supplySubjectToClawback > 0 ? 'triggered' : 'clear', title: 'Issuer can claw back balances',
      evidence: flags.authClawbackEnabled && !flags.authImmutable
        ? `Clawback enabled: ${m.supplySubjectToClawback} units (${m.supplySubjectToClawbackPct}% of issued supply) can be clawed back from holders.`
        : 'Clawback is not enabled (or issuer is immutable).',
      invalidation: 'Disabling clawback and setting auth_immutable clears this.',
      recommendation: 'Disable clawback unless a regulated-asset requirement demands it; disclose where retained.' },
    { id: 'issuer-mint', severity: 'medium',
      status: m.canMintMore ? 'triggered' : 'clear', title: 'Issuer can mint more supply',
      evidence: m.canMintMore
        ? `auth_immutable is not set; the issuer can issue beyond the current ${m.totalIssuedSupply} units across ${assets.length} asset(s).`
        : 'auth_immutable is set; no further issuance or flag changes are possible.',
      invalidation: 'Setting auth_immutable clears this.',
      recommendation: 'Lock the issuer (auth_immutable) when supply policy is final.' },
    { id: 'issuer-signers', severity: 'medium',
      status: signers.length <= 1 ? 'triggered' : 'clear', title: 'Single signer controls the issuer',
      evidence: `${signers.length} signer(s); thresholds ${JSON.stringify(acct.thresholds || {})}. ${signers.length <= 1 ? 'One key controls freeze/clawback/mint.' : 'Multiple signers are configured.'}`,
      invalidation: 'Multisig thresholds above any single key weight clear this.',
      recommendation: 'Use multisig with thresholds no single key meets for issuer operations.' },
    { id: 'issuer-identity', severity: 'low',
      status: acct.home_domain ? 'clear' : 'triggered', title: 'Issuer identity (home domain)',
      evidence: acct.home_domain ? `Home domain: ${acct.home_domain}.`
        : 'No home domain set; holders cannot verify issuer identity via stellar.toml.',
      invalidation: 'Publishing a home domain with a valid stellar.toml clears this.',
      recommendation: 'Set home_domain and publish stellar.toml asset metadata.' }];
  const safeguardTests = [safeguardRerun({
    name: 'Lock issuer controls, same supply',
    change: 'Clear auth_revocable and clawback, set auth_immutable; issued supply and holders unchanged',
    scenario: model.scenario!, assumptions: model.assumptions,
    before: { supplySubjectToFreeze: m.supplySubjectToFreeze,
      supplySubjectToClawback: m.supplySubjectToClawback, canMintMore: m.canMintMore,
      totalIssuedSupply: m.totalIssuedSupply },
    after: (() => { const a: any = issuerEconomicModel({
        flags: { authRequired: flags.authRequired, authRevocable: false,
          authImmutable: true, authClawbackEnabled: false },
        assets, signerCount: signers.length }).metrics;
      return { supplySubjectToFreeze: a.supplySubjectToFreeze,
        supplySubjectToClawback: a.supplySubjectToClawback, canMintMore: a.canMintMore,
        totalIssuedSupply: a.totalIssuedSupply }; })(),
    verdict: (v: any) => v.supplySubjectToFreeze > 0 || v.supplySubjectToClawback > 0 || v.canMintMore
      ? 'FLAGGED: issuer retains control over holder supply'
      : 'CLEAR: issuer controls locked (not a safety claim about the asset)',
  })];
  const investigation = buildInvestigation({
    target: { query: account, id: account,
      label: assetCode ? `${assetCode} issuer` : 'Asset issuer', kind: 'issuer' },
    network: TESTNET,
    discovery: { method: 'Direct issuer account / asset code+issuer lookup on Horizon Testnet',
      coverage: `${assets.length} issued asset(s) returned (page limit 200)`, complete: assets.length < 200 },
    identification: { classification: 'Classic asset issuer (Stellar Testnet)',
      basis: 'Horizon account flags, signers and issued-asset aggregates read live.' },
    adapter: { id: 'issuer', version: ADAPTER_VERSIONS.issuer,
      reads: ['Account flags', 'Signers/thresholds', 'Home domain', 'Issued assets supply/accounts'],
      limits: ['Per-holder balances not enumerated; exposure uses issued-supply aggregates',
        'stellar.toml content not fetched; home domain presence only'] },
    observations: { account, flags, signers, thresholds: acct.thresholds || null,
      homeDomain: acct.home_domain || null, assets, dependencies },
    findings, economicModel: model,
    recommendations: findings.filter(x => x.status === 'triggered').map(x => x.recommendation),
    safeguardTests,
    sources: ['Horizon Testnet /accounts/:id', 'Horizon Testnet /assets?asset_issuer='],
    reproduction: { endpoint: 'POST /api/investigate', request: { query: account },
      steps: ['POST the issuer account to /api/investigate.',
        'Compare flags/signers/assets with Horizon Testnet /accounts and /assets.',
        'Rerun safeguard: same supply, controls locked.'] },
    supportReached: 'independently verifiable' });
  return enrichHunt({ kind: 'issuer', adapter: 'issuer', network: 'Stellar Testnet',
    account, flags, assets, signers, investigation,
    supportLevel: investigation.support.level,
    findings: findings.map(x => `[${x.severity}/${x.status}] ${x.title}: ${x.evidence}`),
    evidence: { source: 'Horizon Testnet account + assets, keyless', fetchedAt: new Date().toISOString() } });
}
