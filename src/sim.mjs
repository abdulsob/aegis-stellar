// Aegis deterministic assessment engine. Methodology v1.
// Pure functions, no I/O. Every formula documented in METHODOLOGY.md.
// PASS = passed these implemented tests under stated assumptions. Never "safe".

export const METHOD_VERSION = 1;

// Blend scaling, verified against @blend-capital/blend-sdk source:
// c_factor/l_factor are 7-decimal fixed point (SCALAR_7 = 10^7);
// effective_collateral = amount * c_factor; effective_liability = amount / l_factor.
export const blendFactor = raw => Number(raw) / 1e7;
export const blendAmount = (raw, decimals = 7) => Number(raw) / 10 ** decimals;

// Max borrow (USD) against `cap` units of collateral at oracle price P:
// health constraint  borrowUSD / l_factor <= cap * P * c_factor
export const borrowCapacity = ({ cap, price, cFactor, lFactor }) =>
  cap * price * cFactor * lFactor;

// VWAP capture: window has honest volume V (asset units) at ~price P.
// Attacker self-trades volume a at price M*P. Resulting VWAP multiple
// T = (V + a*M) / (V + a)  =>  a = V*(T-1)/(M-T), requires M > T.
// If V = 0, any epsilon trade sets the VWAP: a -> 0 (YieldBlox condition).
// Self-trade notional a*M*P is capital cycled, not loss; estimated cost is
// notional * costRate (fees/spread assumption, labelled, sensitivity shown).
export function vwapCapture({ windowVolume, price, targetMultiple, tradeMultiple = targetMultiple * 2, costRate = 0.005 }) {
  if (tradeMultiple <= targetMultiple) throw new Error('tradeMultiple must exceed targetMultiple');
  const a = windowVolume === 0 ? 0 : windowVolume * (targetMultiple - 1) / (tradeMultiple - targetMultiple);
  const notional = a * tradeMultiple * price;
  return { attackerVolume: a, tradePrice: tradeMultiple * price, capitalCycled: notional, estCost: notional * costRate, costRate };
}

// Previous-window deviation guard (e.g. 10%): price can step at most
// (1+guard) per window, so reaching multiple T needs ceil(log T / log(1+guard))
// windows. A reference-anchored guard blocks beyond guard vs reference outright.
export function guardAnalysis({ targetMultiple, guard = 0.10, windowSeconds = 300 }) {
  const windows = Math.ceil(Math.log(targetMultiple) / Math.log(1 + guard));
  return { guard, windowSeconds, windowsToTarget: windows, secondsToTarget: windows * windowSeconds,
    referenceGuardBlocks: targetMultiple > 1 + guard };
}

// Executable liquidation: sell `amount` into bids [{price, amount}] best-first.
export function executableSell(bids, amount) {
  let rem = amount, proceeds = 0;
  for (const b of bids) {
    if (rem <= 0) break;
    const take = Math.min(rem, b.amount);
    proceeds += take * b.price; rem -= take;
  }
  const filled = amount - rem;
  return { amount, filled, unfilled: rem, proceeds, avgPrice: filled > 0 ? proceeds / filled : null };
}

export function depthStats(bids, oraclePrice) {
  const totalUsd = bids.reduce((s, b) => s + b.price * b.amount, 0);
  const within = pct => bids.filter(b => b.price >= oraclePrice * (1 - pct))
    .reduce((s, b) => s + b.price * b.amount, 0);
  const sorted = [...bids].sort((x, y) => y.price * y.amount - x.price * x.amount);
  const top3 = sorted.slice(0, 3).reduce((s, b) => s + b.price * b.amount, 0);
  return { totalUsd, within5pctUsd: within(0.05), within20pctUsd: within(0.20),
    top3Share: totalUsd > 0 ? top3 / totalUsd : null, levels: bids.length };
}

// Full assessment of a proposed configuration against a market snapshot.
// snapshot: { oraclePrice, referencePrice, bids, windowVolume, windowTrades, poolBorrowableUsd }
// config:   { cap, cFactor, lFactor, oracleType: 'dex-vwap'|'multi-source', guardType: 'previous-window'|'reference'|'none' }
export function assess(snapshot, config, scenario = {}) {
  const T = scenario.targetMultiple ?? 10;         // attacker inflates oracle 10x
  const costRate = scenario.costRate ?? 0.005;
  const P = snapshot.oraclePrice;
  const depth = depthStats(snapshot.bids, P);
  const honestBorrow = borrowCapacity({ cap: config.cap, price: P, cFactor: config.cFactor, lFactor: config.lFactor });
  const manipulatedPrice = P * T;
  const attackBorrow = Math.min(snapshot.poolBorrowableUsd ?? Infinity,
    borrowCapacity({ cap: config.cap, price: manipulatedPrice, cFactor: config.cFactor, lFactor: config.lFactor }));
  // With a reference-anchored guard the oracle cannot exceed reference*(1+guard).
  const guard = guardAnalysis({ targetMultiple: T });
  const effectiveMultiple = config.guardType === 'reference' ? Math.min(T, 1 + guard.guard) : T;
  const effectiveBorrow = Math.min(snapshot.poolBorrowableUsd ?? Infinity,
    borrowCapacity({ cap: config.cap, price: P * effectiveMultiple, cFactor: config.cFactor, lFactor: config.lFactor }));
  const capture = config.oracleType === 'dex-vwap'
    ? vwapCapture({ windowVolume: snapshot.windowVolume, price: P, targetMultiple: T, costRate })
    : null; // multi-source: DEX self-trade does not set the price; capture cost not modelled as cheap
  const manipulationCost = capture ? capture.estCost : Infinity;
  const attackerProfit = effectiveBorrow - honestBorrow - (Number.isFinite(manipulationCost) ? manipulationCost : 0);
  const liquidation = executableSell(snapshot.bids, config.cap);
  const liquidationShortfall = Math.max(0, honestBorrow - liquidation.proceeds);
  const coverage = honestBorrow > 0 ? depth.within20pctUsd / honestBorrow : Infinity;
  const divergence = snapshot.referencePrice ? Math.abs(P / snapshot.referencePrice - 1) : null;

  const findings = [];
  if (config.oracleType === 'dex-vwap' && snapshot.windowVolume * P < 1000)
    findings.push({ id: 'thin-vwap-window', severity: 'critical',
      text: `DEX VWAP window volume is $${(snapshot.windowVolume * P).toFixed(2)}; a negligible self-trade can set the oracle price.` });
  if (attackerProfit > 0 && config.oracleType === 'dex-vwap')
    findings.push({ id: 'profitable-manipulation', severity: 'critical',
      text: `Inflating the oracle ${T}x extracts $${Math.round(effectiveBorrow).toLocaleString()} vs honest $${Math.round(honestBorrow).toLocaleString()}; estimated manipulation cost $${manipulationCost.toFixed(2)}.` });
  if (config.guardType === 'previous-window')
    findings.push({ id: 'guard-bypassable', severity: 'high',
      text: `Previous-window 10% guard only delays a ${T}x move by ~${guard.windowsToTarget} windows (${Math.round(guard.secondsToTarget / 60)} min); a reference-anchored guard blocks it.` });
  if (coverage < 1)
    findings.push({ id: 'liquidation-shortfall', severity: 'critical',
      text: `Bid depth within 20% of oracle ($${Math.round(depth.within20pctUsd).toLocaleString()}) covers ${(coverage * 100).toFixed(0)}% of honest borrow capacity; liquidation shortfall $${Math.round(liquidationShortfall).toLocaleString()}.` });
  else if (coverage < 2)
    findings.push({ id: 'thin-coverage', severity: 'medium',
      text: `Liquidity coverage ${coverage.toFixed(2)}x is below the 2x preventive threshold.` });
  if (depth.top3Share > 0.8)
    findings.push({ id: 'depth-concentration', severity: 'medium',
      text: `Top 3 bids are ${(depth.top3Share * 100).toFixed(0)}% of depth; withdrawal of a few makers removes the exit.` });
  if (divergence !== null && divergence > 0.05)
    findings.push({ id: 'oracle-divergence', severity: 'high',
      text: `Oracle diverges ${(divergence * 100).toFixed(1)}% from independent reference.` });

  const verdict = findings.some(f => f.severity === 'critical') ? 'FAIL'
    : findings.length ? 'WARN' : 'PASS';
  return { methodVersion: METHOD_VERSION, verdict, config, scenario: { targetMultiple: T, costRate },
    metrics: { oraclePrice: P, honestBorrow, attackBorrow, effectiveBorrow, effectiveMultiple,
      capture, manipulationCost: Number.isFinite(manipulationCost) ? manipulationCost : null,
      attackerProfit, liquidation, liquidationShortfall, coverage, depth, divergence, guard },
    findings,
    verdictMeaning: 'PASS/WARN/FAIL describe only the implemented tests under the stated assumptions; PASS does not mean universally safe.' };
}

// Preventive recommendations derived from the assessment, then reverified.
export function recommend(snapshot, config, result) {
  const P = snapshot.oraclePrice;
  const depth20 = result.metrics.depth.within20pctUsd;
  // Cap so honest borrow <= depth20 / 2 (coverage >= 2)
  const safeCap = Math.floor((depth20 / 2) / (P * config.cFactor * config.lFactor));
  const revised = { ...config,
    cap: Math.min(config.cap, Math.max(safeCap, 0)),
    oracleType: 'multi-source', guardType: 'reference' };
  return { revised,
    actions: [
      `Cap supply at ${revised.cap.toLocaleString()} units so borrow capacity keeps >=2x coverage of bid depth within 20% of oracle.`,
      'Use a multi-source oracle (not single-DEX VWAP) so a self-trade cannot set the price.',
      'Anchor the deviation guard to an independent reference price, not the previous window.',
      'Pause collateral onboarding if the VWAP window has near-zero honest volume.'] };
}
