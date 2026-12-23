# DoraHacks submission prep — Stellar Hacks: Full Orbit
Deadline 29 Dec 2026 21:00 WAT, submit prep 28 Dec. No submission without founder.
Title: Aegis — Preventive DeFi Security for Stellar
One-liner: Aegis discovers live Blend pools, finds oracle-to-liquidity
exposures before they are exploited, tests safeguards, and proves the
assessment on Soroban.
Story: YieldBlox lost ~$10M to a configuration, not a contract bug. Aegis is
live-first: open it, it discovers Blend pools on Stellar mainnet, ranks
conditions worth examining, quantifies cost-to-move-oracle vs realistically
extractable value, gives a policy verdict with safeguards, reverifies
before/after, records the report hash on Soroban testnet. YieldBlox replay
is supporting validation only.
Judging map: Working product (30) live app, one-command run, 14 tests,
deployed Soroban registry with recorded hash. Innovation (25) preventive
cross-layer investigator, not dashboard/audit/incident replay. Market fit
(25) Stellar DeFi protocol/pool operators, asset issuers listing
collateral, risk/governance/audit teams, wallets/exchanges evaluating
exposure; Blend discovered live; any Stellar protocol/pool/asset issuer can check now via user-supplied configuration against live Horizon liquidity (labelled, no fabricated adapter);
SDF security standards mapping. No customers claimed. Code quality (20) deterministic server-side engine,
methodology v1, honest limits, RLS storage foundation.
Links: live https://aegis-stellar-abdulsobs-projects.vercel.app,
public GitHub https://github.com/abdulsob/aegis-stellar, Soroban contract
CCNSA73PPIKJL4NTMLPZYAZIP2NRYQSXASOIWIFHMTHKSX7VEMNIELT2, record tx
428b51836bc3a5e2c770c027681cf2863f144f9a525b5eedb777f4473aa6c1df, demo video pending founder recording (DEMO_SCRIPT.md).
Audit: ALIGNMENT_AUDIT.md. Draft copy: DORAHACKS_DRAFT.md.
Live finding (22 Dec 2026): conditional configuration exposure in
Blend Orbit, ~$160,277 potential net extraction before unverified oUSD
exit costs if borrowing resumes and ask liquidity withdraws; pool Admin
Frozen, not an active-exploit claim; FAIL before safeguards, WARN after
(99.94% top-3 bid concentration, 2.00x coverage). Reassessed live, never
hardcoded.
Checklist: repo public, Vercel production, README one-command, contract/tx in
submission, replay labelled, PASS language honest, ID/W-8BEN if win (14 days).

## Bug-hunt layer and proactive flagging

Every investigation now maps its connected parts (pool, reserves/assets,
oracle, liquidity venues, factory/router/backstop, issuers, dependencies)
with live evidence and named unknowns, then runs an 18-check bug-hunt
library for overlooked configurations: stale oracle market, deviation-guard
gaps, thin VWAP window, cap/borrowable exceeding executable liquidity,
maker/LP concentration, admin-state transitions, factor anomalies,
utilisation near max, reserve anomalies, liquidation incentive vs depth,
oracle divergence, issuer freeze/clawback flags, single dependencies,
contract TTL/upgrade/admin unknowns, duplicate/unknown dependencies and
profitable manipulation. Each check carries basis (observed/inferred/
assumption), evidence, invalidation and remediation; unknown is never a
pass. Configuration damage scenarios and liquidation price-shock stress
quantify what combinations cause damage. A compare workspace diffs two
configurations/reports side by side. Follow-up questions answer from
computed evidence (deterministic; optional Groq reasoning only if a
server-side key already exists, labelled).

Proactive flagging: Aegis watches discovered/registered pools and rechecks
configuration, liquidity, oracle, concentration and admin state on a
cron-compatible schedule (`/api/flags/recheck`, daily Vercel cron), flagging
material changes only in a walletless in-app flags feed with severity,
what changed, evidence and invalidation. Watchlist subscribe needs no
wallet or account. No email/Telegram integration exists; none is claimed.
Flag history persists via Supabase migration `202612230003_aegis_flags.sql`
when configured, otherwise a labelled in-memory feed.
