// Bug-hunting investigation layer. Pure, deterministic, evidence-labelled.
// Every check states basis (observed/inferred/assumption), evidence,
// invalidation and remediation. Unknown is a status, never a pass.
import { assess, executableSell, type Config, type Market } from './engine.ts';

export type Basis = 'observed' | 'inferred' | 'assumption';
export interface Check { id: string; title: string; severity: string; status: 'triggered'|'clear'|'unknown';
  basis: Basis; evidence: string; invalidation: string; remediation: string }
const money = (n: any) => n == null || !isFinite(n) ? 'not available'
  : '$' + Number(n).toLocaleString('en-GB', { maximumFractionDigits: Math.abs(n) < 1 ? 4 : 0 });
const pct = (n: any, dp = 1) => n == null || !isFinite(n) ? 'not available' : (n * 100).toFixed(dp) + '%';
const chk = (id: string, title: string, severity: string, status: Check['status'], basis: Basis,
  evidence: string, invalidation: string, remediation: string): Check =>
  ({ id, title, severity, status, basis, evidence, invalidation, remediation });

// Pool-type scoping: AMM pools get AMM checks only (LP concentration, reserve
// imbalance/depth, contract TTL/admin, unknown dependencies). Lending/oracle/
// liquidation unknowns on an AMM are noise and are not emitted. Unknown
// contracts likewise get contract/dependency checks only, no safety verdict.
export const AMM_KINDS = ['soroswap-pair', 'aquarius-pool', 'amm-pool'];
export function isAmmTarget(a: any): boolean {
  return AMM_KINDS.includes(a?.kind) || ['soroswap', 'aquarius', 'stellar-amm'].includes(a?.adapter)
    || ['soroswap', 'aquarius', 'stellar-amm'].includes(a?.pool?.adapter)
    || /classic AMM|Soroswap pair|Aquarius pool/i.test(a?.classification || a?.contract?.classification || '');
}
function contractTtlAdminCheck(a: any): Check {
  const contract = a?.contract, adm = a?.contractAdmin || a?.pool?.contractAdmin;
  const admin = adm?.admin || a?.admin || a?.pool?.admin || null;
  const wasm = adm?.wasmHash || contract?.wasmHash || a?.wasmHash || a?.pool?.wasmHash || null;
  const liveUntil = adm?.liveUntilLedger ?? contract?.liveUntilLedger ?? null;
  const address = adm?.address || contract?.address || a?.pool?.id || a?.id || 'target';
  if (admin || wasm) return chk('contract-ttl-admin','Contract admin / upgrade / TTL authority','medium','triggered','observed',
    `Contract ${address}: admin ${admin || 'not read'}${adm?.adminSource ? ` (via ${adm.adminSource})` : ''}, wasm ${wasm ? String(wasm).slice(0, 16) + '…' : 'unread'}, liveUntilLedger ${liveUntil ?? 'not read'}. ${adm?.upgrade?.evidence || 'Upgrade entrypoint not probed for this target.'} A single admin can change configuration (and semantics if an upgrade path exists) under the same address; TTL expiry archives the instance.`,
    'Admin renounced/multisig-governed with upgrade policy read live, TTL extended and wasm monitored, clears this.',
    'Monitor admin, wasm hash and TTL; re-classify on any wasm/admin change. Never assume semantics are permanent.');
  return chk('contract-ttl-admin','Contract TTL expiry / upgrade / admin unknown','medium','unknown','observed',
    contract ? `Contract ${contract.address}: exists=${contract.exists}, wasm unread, liveUntilLedger=${contract.liveUntilLedger ?? 'not read'}. Admin/upgrade authority not read for this target; an upgrade can change semantics under the same address.` : 'Contract instance/TTL/admin not read for this target.',
    'Reading TTL, admin and upgrade policy from the contract clears this.',
    'Monitor wasm hash and TTL; re-classify on any wasm change. Never assume semantics are permanent.');
}
function ammChecks(a: any): Check[] {
  const pool = a?.pool?.id ? a.pool : a, conc = a?.concentration || pool.concentration;
  const reserves: any[] = pool.reserves || [];
  const amounts = reserves.map((r: any) => Number(r?.amount ?? r));
  const usd = reserves.map((r: any) => r?.usd != null ? Number(r.usd) : null);
  const zeroSide = amounts.length >= 2 && amounts.some(x => !(x > 0));
  const usdShare = usd.length >= 2 && usd.every(x => x != null && x > 0)
    ? Math.max(...(usd as number[])) / (usd as number[]).reduce((s, x) => s + x, 0) : null;
  const tokens = pool.tokens || [pool.token0, pool.token1].filter(Boolean)
    || reserves.map((r: any) => r.asset).filter(Boolean);
  return [
    chk('lp-concentration','LP shares concentrated in one/few holders','high',
      conc?.top1Pct == null ? 'unknown' : conc.top1Pct > 50 ? 'triggered' : 'clear','observed',
      conc?.top1Pct == null ? `Holder concentration unavailable: ${conc?.completenessLabel || 'not read for this pool'}.`
        : `Top holder ${conc.top1Pct}%, top 3 ${conc.top3Pct}%, ${conc.holdersObserved} holders, ${conc.completenessLabel}.`,
      'Verified holder spread (sum == supply) with no dominant holder clears this.',
      'Assume dominant LP can withdraw: stress reserves excluding top holder before relying on depth.'),
    chk('reserve-imbalance','Reserve imbalance / one-sided or empty reserve','high',
      zeroSide ? 'triggered' : usdShare != null ? (usdShare > 0.9 ? 'triggered' : 'clear') : 'unknown','observed',
      zeroSide ? `A reserve side is zero/empty: reserves ${amounts.join(' / ')}. The pool cannot quote a two-sided price.`
        : usdShare != null ? `Largest reserve is ${(usdShare * 100).toFixed(1)}% of pool value; reserves ${amounts.join(' / ')}.`
        : `Reserves observed live: ${reserves.map((r: any) => r?.asset ? `${r.amount} ${r.asset}` : String(r)).join(' / ') || 'unread'}${pool.feeBp != null ? `, fee ${pool.feeBp}bp` : ''}${pool.totalTrustlines != null ? `, ${pool.totalTrustlines} trustlines` : ''}. Value imbalance needs a price per reserve asset (base-unit amounts have different decimals), so imbalance is unknown, not clear.`,
      'Both reserves valued live with neither side dominant, sustained, clears this.',
      'Value both reserves before relying on the pool price; treat one-sided depth as withdrawable.'),
    contractTtlAdminCheck(a),
    chk('unknown-dependencies','Unknown token/issuer dependencies behind the pool','medium',
      tokens.length ? 'unknown' : 'unknown','observed',
      tokens.length ? `Reserve tokens: ${tokens.map((t: string) => String(t).slice(0, 18) + '…').join(', ')}. Issuers/admins behind Soroban token contracts are not traversed in this path; a token admin freeze/upgrade changes pool behaviour.`
        : 'Reserve token identities not read for this pool.',
      'Every reserve token mapped to issuer/admin and freeze policy clears this.',
      'Map every reserve token to its issuer/admin before accepting pool depth as reliable.'),
  ];
}

export function bugHuntChecks(a: any): Check[] {
  const b = a?.before, m = b?.metrics, cfg = a?.config || b?.config, obs = a?.observed || {};
  const focus = a?.focus || {}, pool = a?.pool || {}, conc = a?.concentration || pool.concentration;
  const checks: Check[] = [];
  if (!b && !cfg && !pool.id && !a?.contract && !a?.id) return [chk('no-target','No investigable target','medium','unknown','observed',
    'No assessment, pool or contract data supplied.','Supply a discovered pool, contract address or configuration.',
    'Investigate a supported target; unknown targets never receive a safety verdict.')];
  if (isAmmTarget(a)) return ammChecks(a);
  if (!b && a?.contract && a.contract.adapter === 'unknown') return [
    contractTtlAdminCheck(a),
    chk('unknown-dependencies','Unknown contract semantics and dependencies','medium','unknown','observed',
      `Classification: ${a.contract.classification}. ${a.contract.capability} Financial semantics are not guessed; no safety verdict is given.`,
      'A verified adapter reading this contract\'s semantics clears this.',
      'Assess via the generic configuration check with user-supplied parameters, labelled as such.'),
  ];

  // Oracle freshness / staleness
  const age = obs.latestTradeAgeSec ?? (obs.latestTradeTs ? Math.round((Date.now() - Date.parse(obs.latestTradeTs)) / 1000) : null);
  checks.push(chk('stale-oracle-market','Stale oracle market (no recent honest trades)','high',
    age == null ? 'unknown' : age > 3600 ? 'triggered' : 'clear','observed',
    age == null ? 'Latest trade time not read for this target.' : `Latest trade ${obs.latestTradeTs}, age ${age}s at assessment.`,
    'A recent honest trade inside the oracle window, or an oracle heartbeat read live, clears this.',
    'Pause collateral onboarding / borrowing when the oracle window has no honest volume; add a staleness circuit-breaker.'));
  // Deviation guard. oracleGuard carries the LIVE max_dev read when available
  // (lib/contract.ts): Blend aggregator Assets map, or Orbit bridge absence.
  const og = a?.oracleGuard;
  const guardEvidence = og?.maxDevStatus === 'read'
    ? `Live per-asset max_dev read from oracle aggregator instance storage: ${og.asset || 'asset'} max_dev=${og.maxDevPct}%${og.guardDisabled ? ' (guard DISABLED: 0/>=100)' : ''}, oracle_index=${og.oracleIndex ?? '—'}. Previous-round guard delays a 10x move window by window, it does not block it.`
    : og?.maxDevStatus === 'absent-no-guard-storage'
    ? `Live oracle read: ${og.evidence} Modelled guard (${cfg?.guardType}) is a labelled assumption, not an observed setting.`
    : cfg ? `Guard type modelled: ${cfg.guardType}. Previous-window guard delays a 10x move by ~${m?.guard?.windowsToTarget ?? 25} windows, it does not block it. Per-asset max_dev not read for this target.` : 'Guard configuration not supplied/read.';
  checks.push(chk('deviation-guard-gap','Deviation guard can be walked up window by window','high',
    og?.guardDisabled ? 'triggered'
      : cfg?.guardType === 'previous-window' ? 'triggered' : cfg?.guardType === 'none' ? 'triggered' : cfg ? 'clear' : 'unknown',
    og?.maxDevStatus === 'read' || og?.maxDevStatus === 'absent-no-guard-storage' ? 'observed' : 'assumption',
    guardEvidence,
    'A reference-anchored guard (not previous-window) with live max_dev read clears this.',
    'Anchor deviation to an independent reference price; publish per-asset max_dev.'));
  // Thin VWAP window
  const winUsd = m && obs.windowVolume != null ? obs.windowVolume * m.oraclePrice : null;
  checks.push(chk('thin-vwap-window','Oracle window volume too thin to resist a self-trade','critical',
    winUsd == null ? 'unknown' : winUsd < 1000 ? 'triggered' : 'clear','observed',
    winUsd == null ? 'Trailing-window volume not read.' : `Trailing 300s window volume ${money(winUsd)} across ${obs.windowTrades ?? '—'} trades.`,
    'Sustained honest window volume well above manipulation cost clears this.',
    'Multi-source oracle; minimum honest-volume gate before collateral counts.'));
  // Cap vs executable liquidity
  checks.push(chk('cap-exceeds-liquidity','Supply cap value exceeds executable exit liquidity','critical',
    m ? (m.coverage < 1 ? 'triggered' : m.coverage < 2 ? 'triggered' : 'clear') : 'unknown','inferred',
    m ? `Coverage ${isFinite(m.coverage) ? m.coverage.toFixed(2) + 'x' : '—'} (bid depth within 20% ${money(m.depth.within20pctUsd)} vs honest capacity ${money(m.honestBorrow)}); preventive threshold 2x.` : 'Depth/coverage not computed for this target.',
    'Executable depth at least 2x honest capacity, sustained, clears this.',
    'Cut cap until coverage >= 2x, or deepen executable liquidity first.'));
  // Borrowable vs exit depth
  const borrowable = a?.headline?.availableBorrowingLiquidityUsd ?? m?.poolBorrowableUsd;
  checks.push(chk('borrowable-exceeds-exit','Borrowable liquidity exceeds collateral exit depth','high',
    borrowable == null || !m ? 'unknown' : borrowable > m.depth.within20pctUsd ? 'triggered' : 'clear','inferred',
    borrowable == null ? 'Borrowable liquidity not read/supplied.' : `Borrowable ${money(borrowable)} vs exit depth within 20% ${money(m?.depth.within20pctUsd)}. Gross extraction is capped by borrowable; realising it needs the borrowed asset's own exit.`,
    'Borrowable at or below verified exit depth for both collateral and borrowed asset clears this.',
    'Cap borrowing by verified exit depth; verify borrowed-asset exit before resuming.'));
  // Concentration asks/bids
  checks.push(chk('depth-concentration','Exit depth concentrated in a few makers','medium',
    m?.depth?.top3Share == null ? 'unknown' : m.depth.top3Share > 0.8 ? 'triggered' : 'clear','observed',
    m ? `Top 3 bids ${pct(m.depth.top3Share, 2)} of depth; ${obs.bidLevels ?? m.depth.levels} bid levels, ${obs.askLevels ?? '—'} ask levels. Ask-clearing capital below target ${money(m.askClearing?.costUsd)}.` : 'Order-book concentration not read.',
    'Depth spread across many independent makers, sustained, clears this.',
    'Treat concentrated depth as withdrawable: size caps to depth excluding top makers.'));
  // LP concentration
  checks.push(chk('lp-concentration','LP shares concentrated in one/few holders','high',
    conc?.top1Pct == null ? 'unknown' : conc.top1Pct > 50 ? 'triggered' : 'clear','observed',
    conc?.top1Pct == null ? `Holder concentration unavailable or not applicable: ${conc?.completenessLabel || 'not read for this target'}.`
      : `Top holder ${conc.top1Pct}%, top 3 ${conc.top3Pct}%, ${conc.holdersObserved} holders, ${conc.completenessLabel}.`,
    'Verified holder spread (sum == supply) with no dominant holder clears this.',
    'Assume dominant LP can withdraw: stress reserves excluding top holder before relying on depth.'));
  // Admin / frozen transitions
  const status = focus.statusLabel || pool.statusLabel || '';
  checks.push(chk('admin-state-transition','Admin state can change the risk overnight (frozen/on-ice/active)','high',
    status ? (/frozen|ice/i.test(status) ? 'triggered' : 'clear') : 'unknown','observed',
    status ? `Pool status observed: ${status}. Frozen blocks supplying/borrowing today; the configuration verdict applies if borrowing resumes. Unfreezing without re-verification is the damaging transition.` : 'Pool admin status not read for this target.',
    'A governed unfreeze gate requiring fresh Vigil-style verification clears this.',
    'Require re-assessment at unfreeze/resume; flag status transitions proactively.'));
  // c/l factor anomalies
  checks.push(chk('factor-anomaly','Collateral/liquidation factor combination too generous','high',
    cfg ? (cfg.cFactor >= 0.9 || cfg.cFactor * cfg.lFactor >= 0.85 ? 'triggered' : 'clear') : 'unknown','inferred',
    cfg ? `c-factor ${cfg.cFactor}, l-factor ${cfg.lFactor}, product ${(cfg.cFactor * cfg.lFactor).toFixed(3)}. High product means little collateral surrendered per unit extracted.` : 'Factors not supplied/read.',
    'Lower factors such that simulated attacker profit is negative under stress clears this.',
    'Reduce c-factor for thin-oracle collateral; never pair high c-factor with single-DEX VWAP.'));
  // Utilisation near 100%
  const reserves = a?.pools?.find((p: any) => p.id === focus.poolId)?.reserves || [];
  const utils = reserves.map((r: any) => ({ asset: r.asset, util: r.supplied > 0 ? r.borrowed / r.supplied : null, maxUtil: r.maxUtil }));
  const hot = utils.filter((u: any) => u.util != null && (u.util > 0.9 || (u.maxUtil && u.util > u.maxUtil - 0.05)));
  checks.push(chk('utilisation-near-cap','Utilisation near max: withdrawals/liquidations squeeze','medium',
    !utils.length ? 'unknown' : hot.length ? 'triggered' : 'clear','observed',
    utils.length ? utils.map((u: any) => `${u.asset} util ${pct(u.util)} (max ${pct(u.maxUtil)})`).join('; ') : 'Reserve utilisation not read for this target.',
    'Utilisation comfortably below max with cash buffer clears this.',
    'Lower max utilisation for volatile collateral; monitor utilisation flags.'));
  // Reserve factor / supplied vs cap anomalies
  const overCap = reserves.filter((r: any) => r.supplyCap > 0 && r.supplied > r.supplyCap);
  const zeroC = reserves.filter((r: any) => r.cFactor === 0);
  checks.push(chk('reserve-anomaly','Reserve anomalies (supplied over cap, zero c-factor still listed)','medium',
    !reserves.length ? 'unknown' : (overCap.length || zeroC.length) ? 'triggered' : 'clear','observed',
    reserves.length ? `${reserves.length} reserves read; over-cap: ${overCap.map((r: any) => r.asset).join(', ') || 'none'}; zero c-factor listed: ${zeroC.map((r: any) => r.asset).join(', ') || 'none'} (zero c-factor is safe today, dangerous if re-enabled without re-check).` : 'Reserves not read for this target.',
    'All reserves within cap and re-enable gated by verification clears this.',
    'Gate c-factor re-enable on fresh assessment; investigate any supplied-over-cap reserve.'));
  // Liquidation incentive vs depth
  checks.push(chk('liquidation-incentive-depth','Liquidation cannot execute profitably into observed depth','critical',
    m ? (m.liquidationShortfall > 0 ? 'triggered' : 'clear') : 'unknown','inferred',
    m ? `Walking observed bids for full cap yields ${money(m.liquidation.proceeds)} (filled ${m.liquidation.filled}/${m.liquidation.amount} units); shortfall ${money(m.liquidationShortfall)} vs honest capacity. AMM depth excluded, bids withdrawable.` : 'Liquidation execution not simulated for this target.',
    'Executable proceeds covering honest capacity plus incentive, sustained, clears this.',
    'Size cap to liquidation-executable depth; do not count withdrawable bids at face value.'));
  // Oracle divergence
  checks.push(chk('oracle-divergence','Oracle price diverges from executable market','high',
    m?.divergence == null ? 'unknown' : m.divergence > 0.05 ? 'triggered' : 'clear','observed',
    m?.divergence == null ? 'No independent reference price read.' : `Oracle vs best executable bid divergence ${pct(m.divergence, 1)}.`,
    'Oracle tracking executable market within tolerance clears this.',
    'Divergence circuit-breaker: pause borrowing when oracle and executable market part ways.'));
  // Issuer freeze/clawback
  const issuer = a?.issuerFlags;
  checks.push(chk('issuer-freeze-clawback','Asset issuer can freeze/clawback collateral','high',
    !issuer ? 'unknown' : (issuer.authRevocable || issuer.authClawbackEnabled) ? 'triggered' : 'clear','observed',
    !issuer ? 'Issuer account flags not read for this target (classic assets only; Soroban token admin may differ).'
      : `Issuer ${issuer.account}: auth_required=${issuer.authRequired}, auth_revocable=${issuer.authRevocable}, auth_immutable=${issuer.authImmutable}, clawback=${issuer.authClawbackEnabled}. Source: ${issuer.source}.`,
    'auth_immutable with no clawback, verified on the issuer account, clears this for classic assets.',
    'Treat revocable/clawback collateral as issuer-dependent; disclose and cap accordingly.'));
  // Single issuer/maker dependency
  checks.push(chk('single-dependency','Single issuer/oracle/maker dependency','medium',
    cfg?.oracleType === 'dex-vwap' ? 'triggered' : cfg ? 'clear' : 'unknown','inferred',
    cfg ? `Oracle type ${cfg.oracleType}; collateral issuer ${a?.asset?.issuer || 'see connected-parts map'}. One DEX, one issuer or one maker failing changes the valuation.` : 'Dependency structure not read for this target.',
    'Independent oracle sources and diversified liquidity clear this.',
    'Multi-source oracle; map and monitor every single point of failure.'));
  // Contract TTL / upgrade / admin (verified reads via lib/contract.ts when
  // the caller supplies contractAdmin/admin/wasmHash; unknown otherwise)
  checks.push(contractTtlAdminCheck(a));
  // Duplicate/unknown dependencies
  const dupAssets = reserves.map((r: any) => r.asset).filter((x: string, i: number, arr: string[]) => arr.indexOf(x) !== i);
  checks.push(chk('unknown-dependencies','Unknown or duplicate dependencies in the reserve set','medium',
    !reserves.length ? 'unknown' : dupAssets.length ? 'triggered' : 'clear','observed',
    reserves.length ? `Reserves: ${reserves.map((r: any) => r.asset).join(', ')}. Duplicates: ${dupAssets.join(', ') || 'none'}. Assets shown truncated are unmapped contract IDs — semantics not guessed.` : 'Reserve set not read for this target.',
    'Every reserve mapped to a known asset/issuer/oracle clears this.',
    'Map every reserve asset to issuer and oracle before accepting the configuration.'));
  // Profitable manipulation (headline bug)
  checks.push(chk('profitable-manipulation','Simulated manipulation is profitable','critical',
    m ? (m.attackerProfit > 0 ? 'triggered' : 'clear') : 'unknown','inferred',
    m ? `Attacker profit ${money(m.attackerProfit)} = potential net extraction ${money(m.netExtractionUsd)} (after surrendered collateral, before unverified exit costs) minus sustaining cost ${money(m.sustainingCost)}. Conditional simulation, not a verified exploit.` : 'Manipulation economics not simulated for this target.',
    'Negative attacker profit under the same scenario with safeguards clears this.',
    'Apply safeguards (cap, multi-source oracle, reference guard) and reverify profit is negative.'));
  return checks;
}

export function connectedParts(a: any) {
  const nodes: any[] = [], edges: any[] = [], unknowns: string[] = [];
  const node = (id: string, kind: string, label: string, evidence: string, basis: Basis = 'observed') =>
    nodes.push({ id, kind, label, evidence, basis });
  const edge = (from: string, to: string, relation: string) => edges.push({ from, to, relation });
  const focus = a?.focus || {}, pool = a?.pool || {};
  if (a?.pools?.length) {
    for (const p of a.pools) {
      node(p.id, 'pool', `${p.name} (Blend) — ${p.statusLabel || 'status unread'}`,
        p.verifiedLive ? 'Verified live via Blend SDK/RPC on this request.' : `Verification failed: ${p.error}`);
      if (p.oracle) { node(p.oracle, 'oracle', `Oracle ${String(p.oracle).slice(0, 10)}…`, 'Pool metadata oracle contract, read live.'); edge(p.id, p.oracle, 'priced by'); }
      for (const r of p.reserves || []) {
        node(`${p.id}:${r.assetId}`, 'reserve', `${r.asset} reserve — c ${r.cFactor}, l ${r.lFactor}, cap ${r.supplyCap?.toLocaleString?.('en-GB') ?? r.supplyCap}, oracle ${r.oraclePrice ?? 'unread'}`,
          'Reserve config and oracle price read live via SDK.');
        edge(p.id, `${p.id}:${r.assetId}`, 'lists reserve');
      }
    }
    node('venue:horizon-dex', 'liquidity-venue', 'Stellar DEX order book (Horizon) USTRY/USDC',
      `Observed live: ${a.observed?.bidLevels ?? '—'} bid / ${a.observed?.askLevels ?? '—'} ask levels. AMM depth excluded.`);
    edge('venue:horizon-dex', focus.poolId || 'pool', 'oracle VWAP source + liquidation exit (modelled)');
    if (a.borrowAsset) { node('borrow:' + a.borrowAsset.asset, 'borrow-asset', `${a.borrowAsset.asset} borrow reserve — available ${money(a.borrowAsset.cashUsd)} cash`, a.borrowAsset.note, 'inferred'); }
    for (const p of a.pools) if (p.admin) { node('admin:' + p.id, 'admin', `Pool admin ${String(p.admin).slice(0, 10)}…`, 'Pool admin read live (get_admin()/instance Admin).'); edge('admin:' + p.id, p.id, 'administers'); }
    if (a.oracleGuard?.maxDevStatus === 'read')
      unknowns.push(`Per-asset max_dev read live for the focus asset (${a.oracleGuard.maxDevPct}%); other reserves' max_dev in the oracle config map.`);
    else if (a.oracleGuard?.maxDevStatus === 'absent-no-guard-storage')
      unknowns.push('Focus oracle has no max_dev storage (bridge/feed layout read live); modelled guard remains a labelled assumption.');
    else unknowns.push('Per-asset oracle max_dev not read for this target; guard is a labelled modelling assumption.');
    unknowns.push('Backstop/factory relationships for mainnet pools are registry-labelled, not traversed live per pool.',
      'Borrowed-asset exit liquidity (oUSD) unverified: no Horizon USDC bids observed.');
  } else if (a?.kind === 'amm-pool') {
    node(a.pool.id, 'pool', 'Stellar classic AMM pool', a.pool.source);
    for (const r of a.pool.reserves) { node(r.asset, 'asset', `${r.asset} — ${r.amount}`, 'Horizon liquidity pool reserve, observed live.'); edge(a.pool.id, r.asset, 'holds reserve'); }
    if (a.concentration) node(a.pool.id + ':lp', 'lp-holders', `LP holders — top ${a.concentration.top1Pct ?? '—'}%`, a.concentration.completenessLabel || 'Concentration read with coverage accounting.');
    unknowns.push('Issuer flags for reserve assets not read in this path; classic AMM has no contract admin/oracle (protocol-level pool).');
  } else if (pool.id) {
    node(pool.id, 'pool', pool.name || a.contract?.classification || pool.id, pool.evidence?.source || 'Read live via RPC simulation.');
    const tokens = pool.tokens || [pool.token0, pool.token1].filter(Boolean);
    tokens.forEach((t: string, i: number) => { node(t, 'asset', `Token ${i}: ${t.slice(0, 10)}… reserve ${(pool.reserves || [])[i] ?? '—'}`, 'Token/reserve read live via RPC simulation.'); edge(pool.id, t, 'holds reserve'); });
    if (pool.adapter === 'soroswap') { node('soroswap-factory', 'factory', 'Soroswap factory (testnet)', 'Factory enumeration verified live; pair discovered via all_pairs.'); edge('soroswap-factory', pool.id, 'created pair'); }
    if (pool.adapter === 'aquarius') { node('aquarius-router', 'router', 'Aquarius router (testnet)', 'Router get_pools discovery verified live.'); edge('aquarius-router', pool.id, 'registers pool'); }
    if (pool.concentration) node(pool.id + ':lp', 'lp-holders', `LP holders — top ${pool.concentration.top1Pct ?? '—'}%`, pool.concentration.completenessLabel || 'Concentration read with coverage accounting.');
    unknowns.push('Token issuers/admins behind Soroban token contracts not traversed; oracle dependency none for AMM (price is reserve ratio).');
  } else if (a?.asset) {
    node('generic-pool', 'pool', `${a.protocol} · ${a.pool} (user-supplied configuration)`, a.sourceLabel, 'assumption');
    node('asset:' + a.asset.code, 'asset', `${a.asset.code} issuer ${a.asset.issuer || 'native XLM'}`, 'Configuration user-supplied; liquidity observed live on Horizon.', 'assumption');
    node('venue:horizon-dex', 'liquidity-venue', `Horizon ${a.asset.code}/${a.quoteAsset?.code} order book`, `Observed live: ${a.observed?.bidLevels} bid / ${a.observed?.askLevels} ask levels.`);
    edge('generic-pool', 'asset:' + a.asset.code, 'accepts as collateral (proposed)');
    edge('venue:horizon-dex', 'generic-pool', 'oracle source + liquidation exit (modelled)');
    unknowns.push('Protocol contract state not read (no live adapter); configuration is user-supplied and labelled.');
  }
  if (a?.contract) {
    node(a.contract.address, 'contract', a.contract.classification, a.contract.capability);
    if (a.contract.adapter === 'unknown') unknowns.push('Financial semantics unknown: no safety verdict is given for unclassified contracts.');
  }
  if (a?.issuerFlags) node('issuer:' + a.issuerFlags.account, 'issuer',
    `Issuer ${a.issuerFlags.account.slice(0, 10)}… revocable=${a.issuerFlags.authRevocable} clawback=${a.issuerFlags.authClawbackEnabled}`,
    a.issuerFlags.source);
  return { nodes, edges, unknowns,
    reading: 'Connected parts Vigil could verify live, with unknowns named. A part Vigil cannot read is listed as unknown, never assumed safe.' };
}

export function damageScenarios(a: any) {
  const snap = a?.marketSnapshot, cfg: Config | undefined = a?.config || a?.before?.config;
  if (!snap || !cfg) return { scenarios: [], limits: 'No market snapshot retained for this target; damage scenarios need order-book data. Run a live/generic assessment.' };
  const market: Market = snap;
  const run = (name: string, change: string, c: Config, mk: Market = market, note = '') => {
    try { const r = assess(mk, c); return { name, change, verdict: r.verdict,
      attackerProfitUsd: r.metrics.attackerProfit, netExtractionUsd: r.metrics.netExtractionUsd,
      grossUsd: r.metrics.effectiveBorrow, coverage: isFinite(r.metrics.coverage) ? +r.metrics.coverage.toFixed(2) : null,
      basis: 'inferred' as Basis, note: note || 'Same engine, one configuration/market change. Potential net after surrendered collateral, before unverified exit costs.' }; }
    catch (e: any) { return { name, change, verdict: 'unknown', error: e.message, basis: 'inferred' as Basis }; }
  };
  const top3Removed: Market = { ...market, bids: [...market.bids].sort((x, y) => y.price * y.amount - x.price * x.amount).slice(3) };
  const scenarios = [
    run('Baseline (as assessed)', 'none', cfg),
    run('Cap doubled', `cap ${cfg.cap} -> ${cfg.cap * 2}`, { ...cfg, cap: cfg.cap * 2 }),
    run('Cap halved', `cap ${cfg.cap} -> ${Math.floor(cfg.cap / 2)}`, { ...cfg, cap: Math.max(1, Math.floor(cfg.cap / 2)) }),
    run('c-factor raised to 0.95', `c ${cfg.cFactor} -> 0.95`, { ...cfg, cFactor: 0.95 }),
    run('c-factor cut to 0.5', `c ${cfg.cFactor} -> 0.5`, { ...cfg, cFactor: 0.5 }),
    run('Guard removed', `${cfg.guardType} -> none`, { ...cfg, guardType: 'none' }),
    run('Reference guard + multi-source oracle', 'oracle/guard hardened', { ...cfg, oracleType: 'multi-source', guardType: 'reference' }),
    run('Top-3 bid makers withdraw', 'exit depth minus top 3 bids', cfg, top3Removed, 'Concentrated depth is withdrawable; this is the YieldBlox-shaped condition.'),
    run('Oracle window empties', 'window volume -> 0', cfg, { ...market, windowVolume: 0, windowTrades: 0 }),
    run('Borrowing resumes at full borrowable', 'frozen/admin gate lifted, configuration unchanged', cfg, market,
      'Status transition scenario: numbers are the baseline configuration consequence if borrowing resumes; frozen today is not an active exploit.'),
  ];
  return { scenarios, limits: 'Defined simulations on observed market data under stated assumptions; not predictions and not verified exploits.' };
}

export function liquidationSimulation(a: any) {
  const snap = a?.marketSnapshot, cfg = a?.config || a?.before?.config, m = a?.before?.metrics;
  if (!snap || !cfg || !m) return { shocks: [], limits: 'No market snapshot; liquidation simulation unavailable for this target.' };
  const shocks = [0.1, 0.25, 0.5, 0.75, 0.9].map(drop => {
    const price = snap.oraclePrice * (1 - drop);
    const collateralValue = cfg.cap * price;
    const debt = m.honestBorrow; // honest capacity as debt proxy, labelled
    const exec = executableSell(snap.bids, cfg.cap);
    return { priceDropPct: drop * 100, shockedPrice: +price.toFixed(6),
      collateralValueUsd: Math.round(collateralValue), debtProxyUsd: Math.round(debt),
      healthProxy: debt > 0 ? +(collateralValue * cfg.cFactor / debt).toFixed(3) : null,
      executableProceedsUsd: Math.round(exec.proceeds), filledUnits: exec.filled,
      shortfallVsDebtUsd: Math.round(Math.max(0, debt - exec.proceeds)),
      basis: 'inferred' as Basis };
  });
  return { shocks, limits: 'Debt proxied by honest borrow capacity at cap; execution walks observed bids only (AMM excluded, bids withdrawable). Liquidation incentive/bonus not read from protocol; proceeds are gross of incentive.' };
}

export function enrichHunt(a: any) {
  if (!a || typeof a !== 'object') return a;
  // Pool-shaped results (Soroswap/Aquarius/classic AMM) are their own pool.
  const ctx = (a.kind === 'soroswap-pair' || a.kind === 'aquarius-pool' || a.kind === 'amm-pool')
    ? { ...a, pool: a.kind === 'amm-pool' ? a.pool : a, concentration: a.concentration } : a;
  const checks = bugHuntChecks(ctx);
  return { ...a, hunt: {
    connectedParts: connectedParts(ctx), checks,
    triggered: checks.filter(c => c.status === 'triggered').length,
    unknown: checks.filter(c => c.status === 'unknown').length,
    damageScenarios: damageScenarios(ctx), liquidation: liquidationSimulation(ctx),
    reading: 'Bug-hunt layer: little overlooked configurations that can spell doom, each with evidence, invalidation and remediation. Triggered is not a verified exploit; unknown is never a pass.',
  } };
}

export function compareReports(a: any, b: any) {
  const side = (x: any) => x ? { label: x.focus?.pool || x.pool || x.protocol || x.kind || 'report',
    verdict: x.before?.verdict ?? x.verdict ?? null, afterVerdict: x.after?.verdict ?? null,
    config: x.config || x.before?.config || null,
    headline: x.headline || null,
    findings: (x.before?.findings || []).map((f: any) => f.id),
    checksTriggered: (x.hunt?.checks || bugHuntChecks(x)).filter((c: Check) => c.status === 'triggered').map((c: Check) => c.id),
    hash: x.reportHashSha256 || null, fetchedAt: x.fetchedAt || null } : null;
  const A = side(a), B = side(b);
  const diff = (k: string) => ({ field: k, a: (A as any)?.headline?.[k] ?? null, b: (B as any)?.headline?.[k] ?? null,
    delta: (A as any)?.headline?.[k] != null && (B as any)?.headline?.[k] != null
      ? (B as any).headline[k] - (A as any).headline[k] : null });
  return { a: A, b: B,
    rows: ['netExtractionUsd','borrowableAtInflatedPriceUsd','costToMoveOracleUsd','honestBorrowUsd','attackerProfitUsd','availableBorrowingLiquidityUsd'].map(diff),
    findingsOnlyA: A && B ? A.findings.filter((f: string) => !B.findings.includes(f)) : [],
    findingsOnlyB: A && B ? B.findings.filter((f: string) => !A.findings.includes(f)) : [],
    checksOnlyA: A && B ? A.checksTriggered.filter((f: string) => !B.checksTriggered.includes(f)) : [],
    checksOnlyB: A && B ? B.checksTriggered.filter((f: string) => !A.checksTriggered.includes(f)) : [],
    reading: 'Side-by-side diff of verdict, exposure, findings and triggered bug-hunt checks. Potential net is after surrendered collateral, before unverified exit costs.' };
}

export async function issuerFlags(account: string, network: 'mainnet'|'testnet') {
  if (!/^G[A-Z2-7]{55}$/.test(account || '')) return null;
  const host = network === 'mainnet' ? 'horizon.stellar.org' : 'horizon-testnet.stellar.org';
  const r = await fetch(`https://${host}/accounts/${account}`, { cache: 'no-store' });
  if (!r.ok) return null;
  const j = await r.json(); const f = j.flags || {};
  return { account, authRequired: !!f.auth_required, authRevocable: !!f.auth_revocable,
    authImmutable: !!f.auth_immutable, authClawbackEnabled: !!f.auth_clawback_enabled,
    source: `Horizon ${network} /accounts flags, observed live` };
}
