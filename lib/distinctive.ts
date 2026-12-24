// Vigil distinctive layer — the Stellar configuration flight recorder.
//
// Vigil flags how far each standing check sits from its danger line, across
// the connected parts, before a guard would have to block. Advisory only:
// Vigil blocks nothing and claims no prevention. Every number below is read
// from the live assessment handed in (Orbit focus snapshot on the live path),
// a defined simulation on that data, or labelled unknown. There is no
// composite/opaque score: each row shows current value, danger threshold and
// the signed margin between them, in plain words.
const num = (v: any): number | null => (v == null || !isFinite(Number(v)) ? null : Number(v));
const money = (v: any) => { const n = num(v); return n == null ? 'not read'
  : (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-GB',
      { maximumFractionDigits: Math.abs(n) < 1 ? 4 : Math.abs(n) < 100 ? 2 : 0 }); };
const round = (n: number | null, dp = 3) => n == null ? null : +n.toFixed(dp);

export interface DistanceRow { checkId: string; title: string; severity: string; status: string;
  current: number | string | null; currentLabel: string;
  dangerThreshold: number | string | null; thresholdLabel: string;
  margin: number | null; marginLabel: string; unit: string;
  state: 'past-danger-line' | 'close' | 'clear-margin' | 'categorical' | 'not-measurable';
  plainLabel: string; reading: string; evidence: string; invalidation: string; remediation: string }

function stateFor(margin: number | null, threshold: number | null): DistanceRow['state'] {
  if (margin == null) return 'categorical';
  if (margin < 0) return 'past-danger-line';
  const scale = Math.abs(threshold ?? 0);
  if (scale > 0 && margin < scale * 0.25) return 'close';
  return 'clear-margin';
}
const PLAIN: Record<string, string> = {
  'past-danger-line': 'Past the danger line',
  'close': 'Close to the danger line',
  'clear-margin': 'Clear margin',
  'categorical': 'One change from danger',
  'not-measurable': 'Not measurable yet — labelled, not guessed',
};

function distanceRow(a: any, check: any): DistanceRow {
  const m = a?.before?.metrics || {}, cfg = a?.config || a?.before?.config || {};
  const focus = a?.focus || {}, obs = a?.observed || {};
  const pools = a?.pools || [];
  const focusPool = pools.find((p: any) => p.id === focus.poolId) || pools[0] || {};
  const reserves = focusPool.reserves || [];
  const base = { checkId: check.id, title: check.title, severity: check.severity, status: check.status,
    evidence: check.evidence, invalidation: check.invalidation, remediation: check.remediation };
  const row = (current: number | string | null, currentLabel: string,
      dangerThreshold: number | string | null, thresholdLabel: string,
      margin: number | null, marginLabel: string, unit: string, reading: string,
      plainLabel?: string): DistanceRow => {
    const state = current == null && margin == null ? 'not-measurable'
      : stateFor(margin, typeof dangerThreshold === 'number' ? dangerThreshold : null);
    return { ...base, current, currentLabel, dangerThreshold, thresholdLabel,
      margin: round(margin), marginLabel, unit, state,
      plainLabel: plainLabel || PLAIN[state], reading };
  };
  switch (check.id) {
    case 'cap-exceeds-liquidity': {
      const cov = num(m.coverage);
      return row(round(cov, 2), cov == null ? 'not computed' : `${cov.toFixed(2)}× coverage`,
        2, '2.00× coverage (preventive line)',
        cov == null ? null : cov - 2,
        cov == null ? 'unknown' : `${(cov - 2).toFixed(2)}× ${cov >= 2 ? 'of headroom' : 'short of the line'}`,
        'coverage ×',
        `Executable bid depth within 20% of oracle is ${money(m.depth?.within20pctUsd)} against honest borrow capacity ${money(m.honestBorrow)}. Margin = coverage − 2.00×.`);
    }
    case 'thin-vwap-window': {
      const winUsd = obs.windowVolume != null && m.oraclePrice != null
        ? obs.windowVolume * m.oraclePrice : null;
      return row(round(winUsd, 2), winUsd == null ? 'window not read' : `${money(winUsd)} in the trailing 300s window`,
        1000, '$1,000 honest window volume',
        winUsd == null ? null : winUsd - 1000,
        winUsd == null ? 'unknown' : `${money(Math.abs(winUsd - 1000))} ${winUsd >= 1000 ? 'above' : 'below'} the line`,
        'USD / 300s window',
        'A near-empty VWAP window can be set by a negligible self-trade. Margin = window volume − $1,000.');
    }
    case 'profitable-manipulation': {
      const profit = num(m.attackerProfit);
      return row(round(profit, 2), profit == null ? 'not simulated' : `${money(profit)} simulated attacker profit`,
        0, '$0 profit (manipulation stops paying)',
        profit == null ? null : -profit,
        profit == null ? 'unknown' : profit > 0
          ? `${money(profit)} past break-even, conditional on borrowing resuming`
          : `${money(-profit)} of headroom before it pays`,
        'USD simulated',
        `Potential net extraction ${money(m.netExtractionUsd)} after surrendered collateral, before unverified exit costs, minus sustaining cost ${money(m.sustainingCost)}. Margin = −profit. Conditional simulation, not an active exploit.`);
    }
    case 'liquidation-incentive-depth': {
      const proceeds = num(m.liquidation?.proceeds), honest = num(m.honestBorrow);
      const margin = proceeds != null && honest != null ? proceeds - honest : null;
      return row(round(proceeds, 2), proceeds == null ? 'not simulated' : `${money(proceeds)} executable proceeds at full cap`,
        round(honest, 2), `${money(honest)} honest borrow capacity to cover`,
        margin, margin == null ? 'unknown' : `${money(Math.abs(margin))} ${margin >= 0 ? 'of cover' : 'shortfall'}`,
        'USD executable',
        'Walking observed bids only; AMM depth excluded and bids can be withdrawn. Margin = proceeds − honest capacity.');
    }
    case 'borrowable-exceeds-exit': {
      const borrowable = num(a?.headline?.availableBorrowingLiquidityUsd ?? m.poolBorrowableUsd);
      const exit = num(m.depth?.within20pctUsd);
      const margin = borrowable != null && exit != null ? exit - borrowable : null;
      return row(round(borrowable, 2), borrowable == null ? 'not read' : `${money(borrowable)} borrowable now`,
        round(exit, 2), `${money(exit)} collateral exit depth within 20%`,
        margin, margin == null ? 'unknown' : `${money(Math.abs(margin))} ${margin >= 0 ? 'of exit headroom' : 'more borrowable than exit depth'}`,
        'USD',
        'Gross extraction is capped by borrowable liquidity; realising it also needs the borrowed asset’s own exit, which is unverified. Margin = exit depth − borrowable.');
    }
    case 'depth-concentration': {
      const top3 = num(m.depth?.top3Share);
      const cur = top3 == null ? null : top3 * 100;
      return row(round(cur, 2), cur == null ? 'not read' : `top 3 bids = ${cur.toFixed(2)}% of depth`,
        80, '80% in the top 3 bids',
        cur == null ? null : 80 - cur,
        cur == null ? 'unknown' : `${Math.abs(80 - cur).toFixed(2)} points ${cur <= 80 ? 'of headroom' : 'past the line'}`,
        '% of bid depth',
        `${obs.bidLevels ?? m.depth?.levels ?? '—'} bid levels seen live. Concentrated depth is withdrawable depth. Margin = 80 − top-3 share.`);
    }
    case 'oracle-divergence': {
      const div = num(m.divergence); const cur = div == null ? null : div * 100;
      return row(round(cur, 2), cur == null ? 'no reference read' : `${cur.toFixed(2)}% from best executable bid`,
        5, '5% divergence',
        cur == null ? null : 5 - cur,
        cur == null ? 'unknown' : `${Math.abs(5 - cur).toFixed(2)} points ${cur <= 5 ? 'of headroom' : 'past the line'}`,
        '% divergence',
        'Oracle price against the best executable bid on Horizon. Margin = 5 − divergence.');
    }
    case 'stale-oracle-market': {
      const age = num(obs.latestTradeAgeSec);
      return row(age, age == null ? 'latest trade not read' : `latest honest trade ${age.toLocaleString('en-GB')}s ago`,
        3600, '3,600s (1 hour) without an honest trade',
        age == null ? null : 3600 - age,
        age == null ? 'unknown' : age <= 3600
          ? `${(3600 - age).toLocaleString('en-GB')}s of freshness left`
          : `${(age - 3600).toLocaleString('en-GB')}s past the staleness line`,
        'seconds',
        'A stale market means the oracle window may hold no honest volume. Margin = 3,600s − trade age.');
    }
    case 'deviation-guard-gap': {
      const windows = num(m.guard?.windowsToTarget);
      const maxDev = num(a?.oracleGuard?.maxDevPct);
      return row(windows, windows == null ? 'guard not modelled'
          : `${windows} windows (~${Math.round((m.guard?.secondsToTarget || 0) / 60)} min) to walk the price 10×${maxDev != null ? `; live max_dev ${maxDev}%` : '; max_dev not read live, guard is a labelled assumption'}`,
        1, '1 window — a reference-anchored guard stops a >10% jump at once',
        windows == null ? null : 1 - windows,
        windows == null ? 'unknown' : `a previous-window guard only delays: ${windows - 1} extra windows, it does not stop the move`,
        '300s windows',
        'Distance here is time, not safety: each window the guard lets the price step again. Margin = 1 − windows to target, so a walkable guard is always past the line.');
    }
    case 'factor-anomaly': {
      const product = cfg.cFactor != null && cfg.lFactor != null ? cfg.cFactor * cfg.lFactor : null;
      return row(round(product), product == null ? 'factors not read'
          : `c-factor ${cfg.cFactor} × l-factor ${cfg.lFactor} = ${product.toFixed(3)}`,
        0.85, '0.85 combined factor product',
        product == null ? null : 0.85 - product,
        product == null ? 'unknown' : `${Math.abs(0.85 - product).toFixed(3)} ${product <= 0.85 ? 'of headroom' : 'past the line'}`,
        'factor product',
        'The higher the product, the less collateral is surrendered per unit extracted. Margin = 0.85 − c×l.');
    }
    case 'utilisation-near-cap': {
      const utils = reserves.map((r: any) => ({ asset: r.asset,
        util: r.supplied > 0 ? r.borrowed / r.supplied : null, maxUtil: num(r.maxUtil) }))
        .filter((u: any) => u.util != null);
      const hot = utils.sort((x: any, y: any) => y.util - x.util)[0];
      if (!hot) return row(null, 'utilisation not read', 90, '90% utilised', null, 'unknown', '% utilised',
        'Reserve utilisation was not read for this target.');
      const line = Math.min(90, hot.maxUtil != null ? hot.maxUtil * 100 - 5 : 90);
      const cur = hot.util * 100;
      return row(round(cur, 2), `${hot.asset} ${cur.toFixed(1)}% utilised (max ${hot.maxUtil != null ? (hot.maxUtil * 100).toFixed(0) + '%' : 'unread'})`,
        round(line, 2), `${line.toFixed(1)}% — squeeze line for ${hot.asset}`,
        line - cur, `${Math.abs(line - cur).toFixed(1)} points ${cur <= line ? 'of headroom' : 'past the line'}`,
        '% utilised',
        'Near max utilisation, withdrawals and liquidations squeeze. Margin = squeeze line − hottest reserve utilisation.');
    }
    case 'lp-concentration': {
      const top1 = num(a?.concentration?.top1Pct);
      return row(top1, top1 == null ? 'holder concentration not read' : `top LP holder ${top1}%`,
        50, '50% in one holder',
        top1 == null ? null : 50 - top1,
        top1 == null ? 'unknown' : `${Math.abs(50 - top1)} points ${top1 <= 50 ? 'of headroom' : 'past the line'}`,
        '% of LP supply',
        'A dominant LP can withdraw the depth other checks rely on. Margin = 50 − top holder share.');
    }
    case 'admin-state-transition': {
      const status = focus.statusLabel || focusPool.statusLabel || null;
      const frozen = /frozen|ice/i.test(status || '');
      return row(status, status ? `pool is ${status}` : 'admin status not read',
        'Admin Active', 'borrowing can resume (Admin Active)',
        null, frozen ? 'one admin action — unfreeze/resume — makes the configuration verdict live'
          : 'borrowing state already live; re-verify configuration now',
        'admin state',
        'This distance is a single governed action, not a number. Frozen today is conditional exposure, not an active exploit.',
        frozen ? 'One admin action from live' : 'Already live — verify now');
    }
    case 'issuer-freeze-clawback': {
      const iss = a?.issuerFlags;
      const cur = iss ? `revocable=${iss.authRevocable}, clawback=${iss.authClawbackEnabled}, immutable=${iss.authImmutable}` : null;
      return row(cur, cur || 'issuer flags not read',
        'immutable, no clawback', 'issuer cannot freeze or claw back collateral',
        null, iss ? 'issuer authority stands today; collateral depends on it' : 'unknown',
        'issuer authority',
        'Categorical distance: either the issuer can freeze/claw back the collateral or it cannot. No numeric margin is invented.');
    }
    case 'single-dependency': {
      const sources = cfg.oracleType === 'multi-source' ? 2 : cfg.oracleType ? 1 : null;
      return row(sources, sources == null ? 'oracle type not read'
          : sources === 1 ? '1 price source (single Stellar DEX VWAP)' : 'multiple independent sources',
        2, 'at least 2 independent price sources',
        sources == null ? null : sources - 2,
        sources == null ? 'unknown' : sources < 2 ? '1 independent source short' : 'independent sources in place',
        'independent sources',
        'One DEX, one issuer or one maker failing changes the valuation. Margin = independent sources − 2.');
    }
    case 'unknown-dependencies': {
      const unmapped = reserves.filter((r: any) => /…/.test(String(r.asset || ''))).length;
      return row(reserves.length ? unmapped : null,
        reserves.length ? `${unmapped} of ${reserves.length} reserves unmapped to a known asset` : 'reserve set not read',
        0, '0 unmapped reserves',
        reserves.length ? -unmapped : null,
        reserves.length ? (unmapped ? `${unmapped} reserve(s) past the line` : 'every reserve mapped') : 'unknown',
        'unmapped reserves',
        'Unmapped contract IDs are labelled, never guessed. Margin = −unmapped count.');
    }
    case 'reserve-anomaly': {
      const overCap = reserves.filter((r: any) => r.supplyCap > 0 && r.supplied > r.supplyCap).length;
      const zeroC = reserves.filter((r: any) => r.cFactor === 0).length;
      const total = overCap + zeroC;
      return row(reserves.length ? total : null,
        reserves.length ? `${overCap} supplied over cap · ${zeroC} listed at zero c-factor` : 'reserves not read',
        0, '0 anomalous reserves',
        reserves.length ? -total : null,
        reserves.length ? `${total} reserve(s) to gate before re-enable` : 'unknown',
        'anomalous reserves',
        'Zero c-factor is safe today and dangerous if re-enabled without a re-check. Margin = −anomaly count.');
    }
    case 'contract-ttl-admin': {
      const admin = a?.admin || focusPool.admin || null;
      return row(admin ? `admin ${String(admin).slice(0, 10)}…` : null,
        admin ? `single admin read live (${String(admin).slice(0, 10)}…)` : 'admin/TTL not read',
        'multisig or renounced, TTL monitored', 'no single key can change configuration or semantics',
        null, admin ? 'one key stands between this configuration and a different one' : 'unknown',
        'admin authority',
        'Categorical distance: a single admin can change configuration (and semantics, if an upgrade path exists) under the same address.');
    }
    default:
      return row(check.evidence ? 'see evidence' : null, check.evidence || 'not read',
        check.invalidation || 'cleared on fresh data', check.invalidation || 'cleared on fresh data',
        null, 'no numeric margin defined for this check — evidence shown, nothing invented',
        '—', 'Standing check without a defined numeric danger line; Vigil shows the evidence and what clears it instead of inventing a margin.');
  }
}

export function distanceToDanger(a: any) {
  const checks = a?.hunt?.checks || [];
  const standing = checks.filter((c: any) => c.status === 'triggered');
  const rows = standing.map((c: any) => distanceRow(a, c));
  const order: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
  rows.sort((x: DistanceRow, y: DistanceRow) =>
    (order[x.severity] ?? 9) - (order[y.severity] ?? 9) || x.title.localeCompare(y.title));
  return { rows, standingCount: rows.length,
    pastDangerLine: rows.filter((r: DistanceRow) => r.state === 'past-danger-line').length,
    checksConsidered: checks.length,
    unknownCount: checks.filter((c: any) => c.status === 'unknown').length,
    method: 'One row per standing (triggered) check: current value read or simulated from the live snapshot, the danger threshold that check already uses, and the signed margin between them. Negative margin = past the line. Categorical checks show the single change that closes the distance. No composite score is computed.' };
}

export function blastRadius(a: any) {
  const focus = a?.focus || {}, pools = a?.pools || [], headline = a?.headline || {};
  const focusPool = pools.find((p: any) => p.id === focus.poolId) || pools[0] || {};
  const reserves = focusPool.reserves || [];
  const affected: any[] = [];
  const add = (part: string, kind: string, howAffected: string,
      moneyExposedUsd: number | null, moneyBasis: string) =>
    affected.push({ part, kind, howAffected, moneyExposedUsd: round(moneyExposedUsd, 2), moneyBasis });
  add(`${focus.pool || focusPool.name || 'Focus pool'} (Blend) — ${focus.statusLabel || focusPool.statusLabel || 'status unread'}`,
    'pool',
    'If borrowing resumes with this configuration unchanged, the simulated extraction runs against this pool. Conditional while frozen/on ice — not an active exploit.',
    num(headline.netExtractionUsd),
    'Potential net extraction after surrendered collateral, before unverified exit costs (simulated).');
  if (a?.borrowAsset) add(`${a.borrowAsset.asset} borrow reserve`, 'borrow-asset',
    'The asset that would be borrowed out at an inflated collateral price; realising cash depends on its own exit liquidity, which is unverified.',
    num(headline.borrowableAtInflatedPriceUsd),
    'Gross extractable at the simulated inflated price, capped by cash and max utilisation.');
  for (const r of reserves) {
    const suppliedValue = r.supplied != null && r.oraclePrice != null ? r.supplied * r.oraclePrice : null;
    add(`${r.asset} reserve in ${focusPool.name || 'focus pool'}`, 'reserve',
      r.asset === 'USTRY'
        ? 'The collateral leg: supplied up to cap, valued by the oracle, surrendered on default in the simulation.'
        : 'Suppliers of this reserve share the pool whose configuration is flagged; a shortfall is socialised across the pool, not contained to one reserve.',
      suppliedValue,
      suppliedValue == null ? 'Supplied value not read (oracle price missing) — labelled, not estimated.'
        : 'Supplied amount × oracle price, read live. Context for who is connected, not a loss estimate.');
  }
  for (const c of (a?.conditions || []).filter((x: any) => x.poolId !== focus.poolId)) {
    add(`${c.pool} (Blend) — ${c.statusLabel}`, 'connected-pool',
      c.collateralEnabled
        ? 'Also lists USTRY as collateral today, so the same oracle/liquidity weakness is connected here too.'
        : 'Lists USTRY at zero c-factor today; connected if collateral is re-enabled without a re-check.',
      num(c.capValueUsd), 'Supply cap × oracle price — the most collateral value this pool could accept, read live.');
  }
  if (focusPool.oracle) add(`Oracle ${String(focusPool.oracle).slice(0, 10)}…`, 'oracle',
    'Prices every reserve in the focus pool; a manipulated or stale feed revalues all of them at once.',
    num(focus.capValueUsd), 'Focus collateral cap value priced by this oracle (cap × oracle price).');
  add('Stellar DEX USTRY/USDC order book (Horizon)', 'liquidity-venue',
    'Modelled VWAP source for the oracle and the liquidation exit; concentrated, withdrawable depth is the condition the simulation depends on.',
    num(a?.before?.metrics?.depth?.within20pctUsd),
    'Executable bid depth within 20% of oracle, observed live. AMM depth excluded.');
  if (a?.issuerFlags) add(`USTRY issuer ${String(a.issuerFlags.account).slice(0, 10)}…`, 'issuer',
    `Issuer authority (revocable=${a.issuerFlags.authRevocable}, clawback=${a.issuerFlags.authClawbackEnabled}) can freeze or claw back the collateral asset itself.`,
    num(focus.capValueUsd), 'Collateral cap value dependent on this issuer (cap × oracle price).');
  if (focusPool.admin) add(`Pool admin ${String(focusPool.admin).slice(0, 10)}…`, 'admin',
    'Controls status and configuration: unfreeze/resume or a parameter change is the action that makes the conditional exposure live.',
    null, 'Authority, not money — no dollar figure is invented for a key.');
  if (focusPool.backstop) add(`Backstop ${String(focusPool.backstop).slice(0, 10)}…`, 'backstop',
    'Blend backstop connected to this pool; bad debt beyond reserves reaches backstop depositors. Relationship registry-labelled, not traversed live per pool.',
    null, 'Backstop balance not read in this snapshot — labelled unknown, not estimated.');
  const suppliedInFocus = reserves.reduce((s: number, r: any) =>
    s + (r.supplied != null && r.oraclePrice != null ? r.supplied * r.oraclePrice : 0), 0);
  return { affected,
    map: { nodes: a?.hunt?.connectedParts?.nodes || [], edges: a?.hunt?.connectedParts?.edges || [],
      unknowns: a?.hunt?.connectedParts?.unknowns || [] },
    money: { potentialNetUsd: round(num(headline.netExtractionUsd), 2),
      grossExtractableUsd: round(num(headline.borrowableAtInflatedPriceUsd), 2),
      borrowableLiquidityUsd: round(num(headline.availableBorrowingLiquidityUsd), 2),
      suppliedValueInFocusReservesUsd: round(suppliedInFocus, 2),
      reading: 'Potential net and gross are conditional simulations (borrowing resumed, ask liquidity withdrawn), before unverified exit costs. Supplied reserve value is who is connected, not a predicted loss. Figures overlap by construction and must not be summed into one loss number.' },
    reading: 'Every connected part Vigil could verify in this snapshot, how the flagged configuration reaches it, and the money attached to that part. Parts Vigil cannot read stay in unknowns, never assumed safe.' };
}

export function whatChanged(a: any, opts: { flags?: any[]; snapshots?: any[] } = {}) {
  const events: any[] = [];
  const focus = a?.focus || {};
  if (a?.fetchedAt) events.push({ at: a.fetchedAt, kind: 'snapshot', simulated: false,
    title: `Live snapshot recorded — ${focus.pool || 'focus pool'} ${focus.statusLabel || ''}`.trim(),
    detail: `Verdict ${a?.before?.verdict || '—'} (conditional while borrowing is unavailable), coverage ${a?.before?.metrics?.coverage != null && isFinite(a.before.metrics.coverage) ? a.before.metrics.coverage.toFixed(2) + '×' : '—'}, potential net ${money(a?.headline?.netExtractionUsd)} before unverified exit costs, ${(a?.hunt?.checks || []).filter((c: any) => c.status === 'triggered').length} standing checks. Flight-recorder entry: configuration as read live at this moment.` });
  const history = a?.history;
  if (history?.available && history.previousFetchedAt) events.push({
    at: history.previousFetchedAt, kind: 'previous-snapshot', simulated: false,
    title: `Previous snapshot — verdict ${history.previousVerdict} → ${history.currentVerdict}`,
    detail: `Since then: simulated attacker profit moved ${money(history.exposureChange?.attackerProfitUsd)}, coverage moved ${history.exposureChange?.coverage != null ? Number(history.exposureChange.coverage).toFixed(2) + '×' : '—'}, extractable moved ${money(history.exposureChange?.extractableUsd)}. ${history.safeguardsImplemented || ''}` });
  for (const s of opts.snapshots || []) {
    if (!s?.at || s.at === a?.fetchedAt) continue;
    events.push({ at: s.at, kind: 'snapshot', simulated: false,
      title: `Snapshot — ${s.target}${s.statusLabel ? ' · ' + s.statusLabel : ''}`,
      detail: `Verdict ${s.verdict || '—'}, coverage ${s.coverage != null ? s.coverage + '×' : '—'}, cap ${s.cap ?? '—'}, c-factor ${s.cFactor ?? '—'}, oracle ${s.oraclePrice != null ? '$' + s.oraclePrice : '—'}, potential net ${money(s.netExtractionUsd)} before unverified exit costs, standing checks: ${(s.checksTriggered || []).join(', ') || 'none recorded'}.` });
  }
  for (const f of opts.flags || []) {
    if (!f?.at) continue;
    events.push({ at: f.at, kind: 'flag', simulated: !!f.simulated,
      title: `${f.simulated ? '[SIMULATED specimen] ' : ''}${f.severity ? String(f.severity).toUpperCase() + ' flag' : 'Flag'} — ${f.title} (${f.target})`,
      detail: `${f.whatChanged || ''} Evidence: ${f.evidence || '—'} Cleared by: ${f.invalidation || '—'}` });
  }
  events.sort((x, y) => String(y.at).localeCompare(String(x.at)));
  const seen = new Set<string>();
  const timeline = events.filter(e => { const k = `${e.at}|${e.kind}|${e.title}`;
    if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 30);
  return { timeline,
    baselineNote: timeline.length <= 1
      ? 'Only this snapshot is recorded so far in this instance, so there is no earlier entry to diff against yet. This entry is the baseline; the next recheck or assessment becomes the first change on the recorder.'
      : 'Newest first, from recorded snapshots and material flags only. Simulated specimen flags are labelled and are not live events.',
    method: 'Flight-recorder timeline built from snapshots and flags Vigil actually recorded (in-app feed / Supabase when configured). No event is backdated or invented; gaps are stated.' };
}

export function signOffPacket(a: any, distance: ReturnType<typeof distanceToDanger>,
    blast: ReturnType<typeof blastRadius>) {
  const focus = a?.focus || {}, headline = a?.headline || {};
  const frozen = /frozen|ice/i.test(focus.statusLabel || '');
  const actItems = distance.rows.map((r: DistanceRow, i: number) => ({ id: `act-${i + 1}`, kind: 'act',
    checkId: r.checkId,
    text: `${r.title}: now ${r.currentLabel}; danger line ${r.thresholdLabel}; margin ${r.marginLabel}. Action: ${r.remediation} Cleared by: ${r.invalidation}` }));
  const acceptItems = [
    { id: 'accept-1', kind: 'accept', checkId: null,
      text: `I accept the conditional exposure as stated: potential net ${money(headline.netExtractionUsd)} after surrendered collateral, before unverified exit costs, if borrowing resumes and concentrated ask liquidity withdraws. This is not an active exploit while the pool is ${focus.statusLabel || 'in its current state'}, and accepting it is my decision, not Vigil’s.` },
    { id: 'accept-2', kind: 'accept', checkId: null,
      text: `I accept the connected parts and money in the blast radius (${blast.affected.length} parts; gross extractable ${money(blast.money.grossExtractableUsd)} simulated; supplied value in focus reserves ${money(blast.money.suppliedValueInFocusReservesUsd)} as context, not a loss estimate), including the unknowns Vigil labelled rather than guessed.` },
    { id: 'accept-3', kind: 'accept', checkId: null,
      text: 'I accept that Vigil is advisory only: it flags and records, it does not block transactions, prevent loss, or certify universal safety. PASS would mean implemented tests passed under stated assumptions only.' },
    { id: 'accept-4', kind: 'accept', checkId: null,
      text: 'I will re-verify from fresh live data before any unfreeze, resume, cap raise, c-factor re-enable or oracle change, and treat this packet as stale after any of those changes.' },
  ];
  const decisions = [
    { id: 'act-before-resuming', label: frozen
        ? 'Act before resuming — keep borrowing unavailable until the act items pass re-verification'
        : 'Act now — apply the act items and re-verify before relying on this configuration' },
    { id: 'accept-risk', label: 'Accept the risk as stated above, with a named owner and recheck date' },
    { id: 'escalate', label: 'Escalate — decision sits with governance / risk committee, packet attached' },
  ];
  const packet: any = { title: `Operator sign-off packet — ${focus.pool || 'focus pool'} (${focus.statusLabel || 'status unread'})`,
    generatedAt: a?.fetchedAt || null, focus: { pool: focus.pool || null, poolId: focus.poolId || null,
      statusLabel: focus.statusLabel || null, verdict: a?.before?.verdict || null,
      conditional: frozen, potentialNetUsd: round(num(headline.netExtractionUsd), 2) },
    decisions, actItems, acceptItems,
    signOff: { name: '', role: '', decision: '', date: '', recheckDate: '' },
    wording: 'Conditional configuration exposure. Not a claim of an active exploit, verified vulnerability, prevention, or universal safety. Potential net is after surrendered collateral, before unverified exit costs.' };
  packet.text = packetText(packet, distance, blast);
  return packet;
}

function packetText(packet: any, distance: ReturnType<typeof distanceToDanger>,
    blast: ReturnType<typeof blastRadius>): string {
  const lines = [
    `# ${packet.title}`,
    `Snapshot: ${packet.generatedAt || 'live'} · Verdict: ${packet.focus.verdict || '—'}${packet.focus.conditional ? ' (conditional — borrowing currently unavailable)' : ''}`,
    `Potential net extraction (simulated, conditional): ${money(packet.focus.potentialNetUsd)} after surrendered collateral, before unverified exit costs.`,
    '', packet.wording, '',
    '## Distance to danger (standing checks)',
    ...distance.rows.map((r: DistanceRow) => `- [${r.severity.toUpperCase()}] ${r.title} — now: ${r.currentLabel}; danger line: ${r.thresholdLabel}; margin: ${r.marginLabel} (${r.plainLabel}).`),
    '', '## Blast radius (connected parts)',
    ...blast.affected.map((x: any) => `- ${x.part} (${x.kind}): ${x.howAffected} Money: ${x.moneyExposedUsd == null ? 'not read / authority' : money(x.moneyExposedUsd)} — ${x.moneyBasis}`),
    '', '## Decision (tick one)',
    ...packet.decisions.map((d: any) => `- [ ] ${d.label}`),
    '', '## Act checklist',
    ...packet.actItems.map((i: any) => `- [ ] ${i.text}`),
    '', '## Accept checklist (only if accepting the risk)',
    ...packet.acceptItems.map((i: any) => `- [ ] ${i.text}`),
    '', '## Sign-off',
    'Name: ____________________  Role: ____________________',
    'Decision: ____________________  Date: ____________________  Recheck date: ____________________',
    '', 'Vigil — Stellar configuration flight recorder. Advisory and verification only; Vigil does not block transactions or claim prevention or universal safety.',
  ];
  return lines.join('\n');
}

export function buildDistinctive(a: any, opts: { flags?: any[]; snapshots?: any[] } = {}) {
  const distance = distanceToDanger(a);
  const blast = blastRadius(a);
  const changed = whatChanged(a, opts);
  const packet = signOffPacket(a, distance, blast);
  const focus = a?.focus || {};
  const frozen = /frozen|ice/i.test(focus.statusLabel || '');
  return {
    position: 'Vigil is the Stellar configuration flight recorder: it flags distance-to-danger across connected parts before guards must block.',
    boundary: 'Advisory and verification only. Vigil itself blocks nothing, claims no prevention, and this conditional configuration exposure is not a claim of an active exploit.',
    snapshot: { fetchedAt: a?.fetchedAt || null, pool: focus.pool || null, poolId: focus.poolId || null,
      statusLabel: focus.statusLabel || null, verdict: a?.before?.verdict || null, conditional: frozen,
      oraclePrice: focus.oraclePrice ?? null, cFactor: focus.cFactor ?? null,
      supplyCap: focus.supplyCap ?? null,
      source: 'Live Orbit focus snapshot: Blend SDK + Soroban RPC + Horizon order book/trades, read on this request. Reassessed from fresh data whenever configuration, status or liquidity changes — never hardcoded.' },
    distanceToDanger: distance,
    blastRadius: blast,
    whatChanged: changed,
    signOffPacket: packet,
    api: 'GET /api/distinctive',
  };
}
