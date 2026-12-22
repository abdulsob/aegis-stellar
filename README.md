# Aegis — Preventive DeFi Security for Stellar

**Discover / Assess and verify / Prove.** Aegis is a live Stellar security
investigator. Open it and it connects to Stellar mainnet (read-only),
discovers Blend pools itself, identifies potential exposures, explains the
evidence and financial implications, tests safeguards before/after, and
records the assessment hash on Soroban testnet. The judge does not need to
know which pool to examine.

YieldBlox (Feb 2026, ~$10M lost to a pool configuration, not a contract bug)
is the research foundation and an engine test case/replay — supporting
validation, not the main experience.

## Run (one command)
```bash
npm install && npm run build && npm run start   # http://localhost:3000
npm test                                        # 14 tests
npm run demo                                    # YieldBlox replay, offline CLI
npm run demo:live                               # live Blend + Horizon CLI snapshot
```
No wallet, account or API key needed. Live assessment runs on open.

## Live application
Vercel production URL: _pending deployment by founder/parent (Vercel team
`abdulsobs-projects` connected 22 Dec 2026; project creation after GitHub
repo exists)._ Deploy-ready: `vercel.json`, Next.js, env in `.env.example`.

## What it does
1. **Discover** — curated Blend pool registry, each pool verified live via
   Blend SDK + Soroban RPC on every request (SDK exposes no enumeration;
   source labelled in-app). YieldBlox, Fixed, Fixed v2.1, Orbit.
2. **Inspect** — collateral/liquidation factors, supply caps, oracle prices,
   pool status, available borrowing liquidity.
3. **Cross-check** — oracle vs executable Horizon bid depth, trade window.
4. **Stress-test** — VWAP capture + sustaining cost, extraction capped by
   borrowing liquidity/supply cap/factors, liquidation exit, deviation guard.
5. **Expose** — dangerous combinations with quantified consequences.
   Headline: estimated cost to move+sustain oracle price vs realistically
   extractable value, assumptions/confidence disclosed. Not a score.
6. **Policy verdict** — "Should this configuration be accepted, and what
   needs to change before it is safe enough to proceed?"
7. **Verify** — safeguards applied, same scenario retested, before/after.
8. **Prove** — canonical SHA-256 report hash; tampering fails verification;
   hash recorded on Soroban testnet.

Honesty separation on every report: Observed condition / Identified exposure /
Simulated consequence / Verified vulnerability (not claimed without sufficient
evidence). PASS = implemented tests passed under stated assumptions, never
universally safe. Advisory + verification only; Aegis does not block
transactions on pools it does not operate.

## Live finding (22 Dec 2026, corrected after independent review)
Aegis identified a conditional configuration exposure in Blend's Orbit
pool. If borrowing resumes and the concentrated USTRY ask liquidity
withdraws, the model estimates approximately $160,277 in potential net
extraction before unverified oUSD exit costs. The pool is currently
Admin Frozen, so this is not a claim of an active exploit. Aegis
identifies the exposure at the configuration level and tests safeguards
before borrowing can resume. After safeguards the verdict is WARN, not
PASS: top-3 bids are 99.94% of depth and coverage is exactly 2.00x.
Orbit is reassessed from fresh live data on every load; the finding is
not hardcoded. Sustaining cost is live-derived and volatile (minimum
print $0.1354 in the 22 Dec specimen); see METHODOLOGY.md.

## On-chain evidence (Soroban testnet)
- Contract: `CCNSA73PPIKJL4NTMLPZYAZIP2NRYQSXASOIWIFHMTHKSX7VEMNIELT2`
- Deploy tx: `369921b9c6b986f942ffcbcc41c4b41177f89ede972f7c8ba3fcc6d25e64e9f4`
- Recorded live report hash `826e13174c0629f024ac22a448b43cecd2ece6dfcdcf1a3cb6f073f108aa4f1a`
  (verdict FAIL=2, methodology v1), tx
  `428b51836bc3a5e2c770c027681cf2863f144f9a525b5eedb777f4473aa6c1df`, read back via `get`.
- Wasm hash: `f5c09031ab224b026e596ca00a1bb5013d4f21c1a51c8270adc5b8d33ef79622`
- Source: `contracts/aegis-evidence/` (`record(hash,verdict,method_version,timestamp)`, `get(hash)`).

## Storage
Supabase PostgreSQL + Storage foundation: migrations in `supabase/migrations/`
(protocols, pools, assessments, observations, findings, scenarios, safeguards,
verifications, evidence, methodologies; indexes; RLS public-read published,
service-role writes; buckets for reports/snapshots). Aegis needs its OWN
Supabase project (free tier) — never Scout (product)'s. Until provisioned,
the app runs with a clearly labelled in-memory/JSON repository and reports
persistence status honestly; engine calculations never depend on the DB.
Structured JSON export is the report format and hash input. Historical
comparison (previous assessment, exposure change) is in Reports.

## Architecture
Next.js + TypeScript · Vercel Functions (engine server-side only) ·
Blend SDK + Stellar RPC + Horizon · Supabase Postgres/Storage ·
Soroban testnet evidence. Env: see `.env.example` (no secrets in repo).

Methodology: METHODOLOGY.md. Submission prep: SUBMISSION.md.
