# Vigil methodology v1 — validation notes
Formulas independently checked 22 Dec 2026.
- Blend scaling: c_factor/l_factor 7-decimal fixed point. Verified in installed
  @blend-capital/blend-sdk source (SCALAR_7=10^7; effective_collateral=amount*c_factor,
  effective_liability=amount/l_factor) and live values (USDC 9500000 -> 0.95).
  supply_cap raw / 10^decimals (USTRY 2.5e12/1e7 = 250,000).
- Borrow capacity: health constraint borrowUSD/l_factor <= cap*P*c_factor
  => borrowUSD <= cap*P*c_factor*l_factor. Unit-tested vs proof figure $82,310.
- VWAP capture: T=(V+aM)/(V+a) => a=V(T-1)/(M-T). Unit test reconstructs VWAP=10x.
  Empty window => a=0: any epsilon self-trade sets price (YieldBlox condition).
  Self-trade notional is capital cycled, not loss; cost = notional*costRate
  (default 0.5%, labelled assumption; verdicts do not hinge on it when window ~empty).
- Deviation guard: previous-window 10% delays 10x by ceil(log10/log1.1)=25 windows
  (~125 min at 300s); reference-anchored guard caps oracle at reference*1.10.
- Liquidation: executable sell walks real bids best-first; shortfall vs honest
  borrow. Depth-within-20% coverage >=2x is the preventive threshold (stated, tunable).
- Limits: AMM LP depth excluded; oracle wrapper underlying feed untraced;
  poolBorrowableUsd is a labelled scenario assumption; multi-source capture cost
  modelled as not-cheap (null), not proven impossible; depth can be withdrawn.
- Verdicts: FAIL any critical, WARN any finding, else PASS. PASS = implemented
  tests under stated assumptions only. Never "safe".
- Live-first (22 Dec 2026): pools discovered from curated registry, verified
  live via Blend SDK/RPC each request; focus = collateral-enabled USTRY ranked
  by cap value. Extractable value capped by available borrowing liquidity
  (supplied-borrowed per reserve x oracle price), supply cap, c/l factors.
  Sustaining cost repeats VWAP capture per 300s window under previous-window
  guard. Pool status disclosed (frozen/on-ice may limit borrowing today).
- SDF mapping source: SDF Stellar DeFi Security Standards (Jul 2026); mapping
  states what Vigil verifies, never implies SDF certification/endorsement.
- Report hash: canonical JSON (sorted keys) SHA-256; tamper fails verify.

## Orbit validation correction (22 Dec 2026, independent review)
- Headline pair is conditional, not a live exploit claim: Orbit is Admin Frozen
  (supply+borrow blocked) and the USTRY ask book is deep (~$265,621 to clear
  asks below 10x); printing a manipulated price requires ask withdrawal
  (YieldBlox condition) or clearing that book. FAIL = configuration verdict.
- Borrow asset is oUSD, l-factor 1.0 (not assumed 0.95), max-util 0.95 caps
  extraction at ~$180,311 vs $189,811 cash. Gross extraction is oUSD at oracle
  price; no Horizon oUSD/USDC bids observed, cash realisation unproven.
- Attacker profit = gross extraction - market value of collateral surrendered
  - sustaining cost (rational attacker supplies only needed collateral).
- Sustaining cost = 25 windows x capture; capture a=0.9V, notional=a*20*P,
  cost=0.5% notional (labelled assumption). At T=10 it equals $2.4368 x V.
  Window volume is volatile; quote with timestamp and V, never as a constant.
- Orbit aggregator StellarOracle verified = Reflector DEX VWAP; per-asset
  max_dev not read, 10% previous-window guard is a modelling assumption.
- Reproduce: node scripts/validate-orbit.mjs (stored specimen fixture).
