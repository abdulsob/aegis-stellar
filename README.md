# Vigil — Get flagged before Stellar DeFi risk becomes reality

*Formerly Aegis; renamed to avoid confusion with another Stellar hackathon project of that name. Internal identifiers, repository and contract names are unchanged.*

**Before you resume, unfreeze or change a pool, get clearance — or get flagged.** Vigil is pre-resume and pre-change clearance for Stellar DeFi operators: it checks the whole connected configuration, flags what blocks clearance wherever the operator is, and ends in one sign-off decision — act, accept the risk, or escalate. Investigation, bug-hunting and on-chain evidence sit behind that decision.

**Live app: https://vigil-stellar-abdulsobs-projects.vercel.app**

**Standard product, no friction.** First visit opens a short walkthrough
(dismissible, replayable from the ? help button). No account or wallet is ever
required: watch pools, get flagged and investigate walletless. Optional
email magic-link account (no password) saves your watchlist, delivery
subscriptions and flags across visits; an optional Freighter wallet can be
linked to the account as a label only — Vigil never asks for keys, signs,
or moves funds. Copy is gist first with detail separated behind expanders;
internal workings are not shown in the interface.

**Repository: https://github.com/abdulsob/aegis-stellar**

**Discover / Assess and verify / Prove.** Vigil is preventive DeFi security
for Stellar: it answers, before funds are exposed, "should this collateral
configuration be accepted, resumed or unfrozen — and what must change first?"

**Who it is for.** Stellar DeFi protocol and pool operators, asset issuers
listing collateral, and risk, governance and audit teams. Wallets and
exchanges can use the same evidence to evaluate exposure before supporting
an asset. Vigil is multi-protocol from the product boundary, not a Blend-only tool. Blend, Soroswap, Aquarius and Stellar classic AMMs have separate Testnet discovery/read adapters and pool-appropriate checks; Phoenix is explicitly marked absent/unverified. Support depth differs by adapter and is shown rather than hidden. Expansion beyond Stellar comes only after these adapters are validated —
the cross-layer method is chain-agnostic, Blend pools are discovered live; any other Stellar protocol, pool operator or asset issuer can check a configuration now in New Assessment — user-supplied parameters assessed against live Horizon order-book liquidity, labelled honestly where no live adapter exists (in that generic check,
AMM liquidity is excluded and disclosed; dedicated Blend/Soroswap/
Aquarius/classic-AMM adapters read AMM state directly). Why now: YieldBlox lost ~$10M in
Feb 2026 to a configuration, not a contract bug; every new collateral
listing, cap raise, oracle change or pool unfreeze re-opens the same
question, and today it is answered by spreadsheets and audits that do not
cross-check oracle price against executable market liquidity.

**Innovation, plainly:** preventive configuration verification across protocol types. Vigil investigates the connected components and semantics of a lending pool, AMM, asset issuer or contract; identifies what can be observed, what remains unknown, and which financial/technical risks apply to that protocol type. It does not apply lending/oracle/liquidation assumptions to AMMs. Where supported, it quantifies cross-layer economic exposure, tests safeguards against the same scenario, and records verifiable evidence. Vigil's operating network is Stellar Testnet. The former Mainnet Blend assessment is retained only as a historical regression specimen and is no longer served by the live endpoint. The live Blend economic assessment is not yet wired to verified Testnet pool and market data. Multi-protocol discovery and adapter-specific Testnet inspection remain available; discovery is not a full economic assessment.

YieldBlox (Feb 2026, ~$10M lost to a pool configuration, not a contract bug)
is the research foundation and an engine test case/replay — supporting
validation, not the main experience.

## Run (one command)
```bash
npm install && npm run build && npm run start   # http://localhost:3000
npm test                                        # 60 tests
npm run demo                                    # YieldBlox replay, offline CLI
npm run demo:live                               # live Blend + Horizon CLI snapshot
```
No wallet or visitor account is needed for read-only Testnet discovery and supported adapter investigations. The full Blend cross-layer economic assessment is currently unavailable on Testnet; the app must not substitute Mainnet data. AMM adapters provide AMM-specific reserve/share analysis, not the Blend lending model.

## Live application
Production: https://vigil-stellar-abdulsobs-projects.vercel.app
(public, walletless Testnet discovery; full live economic assessment currently unavailable).

## What it does
1. **Discover** — open investigation of any protocol, pool, contract or
   asset, walletless on Stellar Testnet. Blend Testnet enumeration is
   complete: factory `deploy` event history (220 events scanned, 220 pools
   deployed, cursor-paginated, unioned with backstop `reward_zone()` + RPC
   retention events; detail-load bounded to the reward/retention subset,
   coverage labelled). Soroswap pairs enumerated via factory
   `all_pairs_length/all_pairs(i)`; Aquarius pools via router
   `get_pools(sorted tokens)`; Stellar classic AMM pools via Horizon
   `/liquidity_pools` — all keyless. LP concentration (Soroswap, Aquarius,
   classic AMM) is claimed complete only when holder balances sum exactly
   to on-chain total supply/shares, otherwise labelled Partial; Aquarius
   concentrated positions are not fungible LP tokens and are labelled not
   enumerable. Phoenix has no published testnet deployment — labelled
   absent/unverified, no adapter claimed. Mainnet Blend curated registry
   (YieldBlox, Fixed, Fixed v2.1, Orbit) is auto-verified live per request
   and labelled a historical regression specimen: complete mainnet Blend
   history and mainnet LP concentration require a paid indexer and are
   **not claimed** (stellar.expert mainnet is paid; RPC retention ~7 days).
   Evidence: RESOLVE_LIMITS.md, RESOLVE_INDEXER.md.
2. **Inspect** — each adapter reads only the fields supported by its protocol: Blend reserve/oracle/admin configuration; Soroswap pair tokens/reserves/LP supply; Aquarius pool tokens/reserves/shares; Stellar classic AMM reserves/fees/shares/trustlines; unknown contracts get existence/WASM classification only.
3. **Cross-check** — supported generic configurations can be compared with Testnet Horizon order-book depth and recent trades; user-supplied values remain labelled and are not confused with protocol-native state.
4. **Stress-test** — AMM-specific checks cover reserve depth, imbalance and LP concentration; the Blend economic engine exists and is tested against fixtures/historical specimens, but is not currently wired to live Testnet Blend pools.
5. **Expose** — adapter findings and unknowns are reported with protocol-appropriate limits. Quantified Blend exploit economics are not claimed as live Testnet results.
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
universally safe. Advisory + verification only; Vigil does not block
transactions on pools it does not operate.

## Live finding (22 Dec 2026, corrected after independent review)
Vigil identified a conditional configuration exposure in Blend's Orbit
pool. If borrowing resumes and the concentrated USTRY ask liquidity
withdraws, the model estimates approximately $160,277 in potential net
extraction before unverified oUSD exit costs. The pool is currently
Admin Frozen, so this is not a claim of an active exploit. Vigil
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
Supabase PostgreSQL + Storage (Vigil project, separate from any other
product's): migrations in `supabase/migrations/`
(protocols, pools, assessments, observations, findings, scenarios, safeguards,
verifications, evidence, methodologies; indexes; RLS public-read published,
service-role writes; buckets for reports/snapshots). Provisioned and live-verified 23 Dec 2026 (migrations applied, private
buckets, report persistence retrieved across fresh requests). If storage
is unavailable the app labels its fallback honestly; engine calculations
never depend on the DB.
Structured JSON export is the report format and hash input. Historical
comparison (previous assessment, exposure change) is in Reports.

## Architecture
Next.js + TypeScript · Vercel Functions (engine server-side only) ·
Blend SDK + Stellar RPC + Horizon · Supabase Postgres/Storage ·
Soroban testnet evidence. Env: see `.env.example` (no secrets in repo).

Methodology: METHODOLOGY.md. Submission prep: SUBMISSION.md.
Demo: DEMO_SCRIPT.md (90 seconds, live numbers read from screen) +
RECORDING_CHECKLIST.md.

## Judging alignment (Stellar Hacks: Full Orbit)
- **Working product (30)** — live production app above, walletless testnet
  operating environment, one-command run, 60 tests, open investigation
  across Blend (220 testnet pools enumerated complete) / Soroswap /
  Aquarius / classic AMM with LP concentration, 18-check bug hunt,
  proactive flags, deployed Soroban evidence registry with recorded hash.
- **Innovation (25)** — preventive cross-layer oracle-to-liquidity
  investigator: connected-parts map, quantified manipulation economics,
  safeguard before/after retest, verifiable proof — not a dashboard,
  audit, or incident replay.
- **Market fit (25)** — Stellar DeFi protocol/pool operators, asset
  issuers listing collateral, risk/governance/audit teams,
  wallets/exchanges evaluating exposure; any Stellar protocol, pool or
  issuer can check a configuration now. No customers claimed.
- **Code quality (20)** — deterministic server-side engine, methodology
  v1, honest limits (Phoenix absent; mainnet complete history/LP
  concentration need a paid indexer, not claimed), RLS storage.


## Network configuration (explicit)
- Operating environment: **Stellar Testnet**, walletless (no Freighter, no user signing).
- Investigation data layer: Testnet Horizon + Soroban RPC testnet (contracts, assets, AMM liquidity pools discovered live).
- Evidence layer: Soroban testnet contract `CCNSA73PPIKJL4NTMLPZYAZIP2NRYQSXASOIWIFHMTHKSX7VEMNIELT2`; backend-controlled signer server-side only, secret never in browser/repo.
- Mainnet Orbit/YieldBlox findings are **labelled mainnet historical regression specimens**, not testnet demo data. Where a protocol is absent on testnet, Vigil says so; mainnet data is never quietly substituted.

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

Proactive flagging: Vigil watches discovered/registered pools and rechecks
configuration, liquidity, oracle, concentration and admin state on a
cron-compatible schedule (`/api/flags/recheck`, daily Vercel cron), flagging
material changes only in a walletless in-app flags feed with severity,
what changed, evidence and invalidation. Watchlist subscribe needs no
wallet or account. Get flagged wherever you want: in-app, https webhook, Discord, Slack, RSS and API live with subscriber-supplied targets; Telegram needs a Vigil bot token and email needs a Resend sender (see DELIVERY_SETUP.md) — neither is claimed live until configured and test-sent.
Flag history persists via Supabase migration `202612230003_aegis_flags.sql`
when configured, otherwise a labelled in-memory feed.

Clearance centre: on Flags and at `GET /api/distinctive`, the live snapshot
opens with the clearance decision and operator sign-off packet — act, accept
or escalate, copy/download for governance. Behind it, separated: distance to
danger per standing check (no opaque score), blast radius across connected
parts, and what-changed timeline. Advisory only:
Vigil blocks nothing and claims no prevention; a frozen pool is conditional
configuration exposure, not an active exploit.

## Flag API (walletless)
- `GET /api/distinctive` — clearance decision and operator sign-off packet, with distance to danger, blast radius and what-changed behind it (also embedded in `GET /api/live` when a supported live assessment is available).
- `GET /api/flags` — feed, public scoreboard, proof counters, action packets, baseline, share cards.
- `POST /api/flags/watch` `{target}` — watch a pool, protocol or contract.
- `POST /api/flags/subscribe` `{channel,target,pool,minSeverity}` — channels in-app, webhook, discord, slack, telegram, email, rss; `POST /api/flags/test` sends a labelled test flag; `DELETE /api/flags/subscribe` unsubscribes by token; `GET /api/flags/rss` RSS feed. Delivery attempts logged. Setup and honest limits: DELIVERY_SETUP.md.
- `POST /api/flags/recheck` — scheduled recheck (daily cron), material changes only.
Flags are hash pre-committed at raise time and graded confirmed/false only after the outcome; ungraded flags are never counted as hits.

## Judges start here — 60 seconds
Open https://vigil-stellar-abdulsobs-projects.vercel.app (no wallet, no account):
1. Walkthrough (first visit, replayable). 2. Clearance: not-cleared decision, money, operator sign-off packet.
3. Recheck now: live recheck flags material changes. 4. Get flagged your way:
webhook, Discord, Slack, Telegram, email, RSS, API, or MCP for agents (`POST /api/mcp`,
tools `vigil_flags`, `vigil_scoreboard`, `vigil_flag_card`, `vigil_watch`, `vigil_recheck`).
5. Evidence: verify the recorded fingerprint yourself.
Named user: the Blend pool operator who must sign off before resuming, unfreezing or changing a configuration. Money outcome: clearance, or a flag with the exact change to test, before the configuration can be used.

## Real, simulated, not yet
| Real and live | Simulated, labelled | Not yet / not claimed |
|---|---|---|
| Pools, prices, liquidity, admin state, standing flags, scoreboard, delivery subscriptions, Soroban Testnet evidence fingerprint | Attacker profit, potential net extraction (before unverified exit costs), safeguard before/after; frozen pool = conditional, not active exploit | No transaction blocking; Telegram/email sending needs Vigil sender configured; complete mainnet history/LP concentration not claimed; scoreboard grading starts now |

Enforcement boundary: price guards and circuit breakers block inside one pool.
Vigil watches the whole connected configuration across protocols and flags earlier,
with an operator action packet. Advisory and verification only, never prevention.

Full Orbit mapping: Blend collateral configurations; Reflector/other price sources
vs executable liquidity; Soroban Testnet evidence; MCP/API/RSS flag feed for agents
and operators; walletless first, optional email account and Freighter label.
