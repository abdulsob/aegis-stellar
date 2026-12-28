# DoraHacks draft — Stellar Hacks: Full Orbit (DO NOT SUBMIT without founder)
Deadline 29 Dec 2026 21:00 WAT.

Title: Vigil — Get flagged before Stellar DeFi risk becomes reality
**Before you resume, unfreeze or change a pool, get clearance — or get flagged.** Vigil is pre-resume and pre-change clearance for Stellar DeFi operators: it checks the whole connected configuration, flags what blocks clearance wherever the operator is, and ends in one sign-off decision — act, accept the risk, or escalate. Investigation, bug-hunting and on-chain evidence sit behind that decision.

One-liner: Check the configuration before funds are exposed: Vigil
discovers live Stellar DeFi pools, quantifies cross-layer
oracle-to-liquidity exposure, hunts overlooked configurations, flags
material changes, tests safeguards, and proves the assessment on Soroban.

Problem: YieldBlox lost ~$10M (Feb 2026) to a pool configuration, not a
contract bug. Audits check contracts, dashboards show prices, monitors
alert after. Nobody joins oracle mechanism, executable DEX liquidity,
collateral factors, caps and borrowing liquidity into one quantified
pre-decision check.

Solution / innovation: cross-layer oracle-to-liquidity exposure
analysis, live-first, walletless on Stellar testnet. Open Vigil and
investigate any protocol, pool, contract or asset: Blend (all 220
testnet pools enumerated complete from factory deploy history),
Soroswap, Aquarius and Stellar classic AMM are discovered live, with LP
concentration claimed complete only when holder balances sum exactly to
on-chain supply. Phoenix has no published testnet deployment and is
labelled absent — no fabricated adapter. Vigil maps the connected
parts, runs an 18-check bug hunt, cross-checks oracle vs executable
depth, simulates cost to move+sustain a manipulated price vs
realistically extractable value, gives a policy verdict, retests
safeguards before/after, proactively flags material changes in watched
pools, and records the report hash on Soroban testnet. Mainnet
Orbit/YieldBlox are labelled historical regression specimens. Advisory
+ verification only; Vigil does not block transactions.

Live finding: conditional configuration exposure in Blend Orbit.
If borrowing resumes and concentrated USTRY ask liquidity withdraws,
the model estimates approximately $160,277 potential net extraction
before unverified oUSD exit costs (22 Dec 2026 specimen; reassessed
live on every load, never hardcoded — read the live number in the app).
Pool currently Admin Frozen — not an active-exploit claim. Safeguards
move FAIL to WARN (99.94% top-3 bid concentration and exactly 2.00x
coverage remained in the specimen).

Market: Stellar DeFi protocol/pool operators, asset issuers listing
collateral, risk/governance/audit teams; wallets/exchanges evaluating
exposure. Any Stellar protocol/pool/asset issuer can check now
(user-supplied configuration, live Horizon liquidity, labelled); then
other chains. Current coverage labelled honestly; no customers claimed.

Limits, stated plainly: mainnet complete Blend history and mainnet LP
concentration require a paid indexer and are not claimed; Aquarius
concentrated positions are labelled not enumerable; Telegram/email sending needs Vigil sender configured; PASS means implemented tests passed under stated assumptions,
never universally safe.

Judging alignment: Working product (30) live walletless app, open
investigation, 18-check bug hunt, flags, Soroban proof, 76 tests ·
Innovation (25) preventive cross-layer investigator, not dashboard/
audit/replay · Market fit (25) operators, issuers, risk/governance
teams above · Code quality (20) deterministic server-side engine,
methodology v1, honest limits, RLS storage.

Links: Live https://vigil-stellar-abdulsobs-projects.vercel.app ·

**Standard product, no friction.** First visit opens a short walkthrough
(dismissible, replayable from the ? help button). No account or wallet is ever
required: watch pools, get flagged and investigate walletless. Optional
email magic-link account (no password) saves your watchlist, delivery
subscriptions and flags across visits; an optional Freighter wallet can be
linked to the account as a label only — Vigil never asks for keys, signs,
or moves funds. Copy is gist first with detail separated behind expanders;
internal workings are not shown in the interface.

Repo https://github.com/abdulsob/aegis-stellar · Soroban contract
CCNSA73PPIKJL4NTMLPZYAZIP2NRYQSXASOIWIFHMTHKSX7VEMNIELT2 · Record tx
428b51836bc3a5e2c770c027681cf2863f144f9a525b5eedb777f4473aa6c1df ·
Demo video: pending founder recording. 90-second product story
(problem → investigation → evidence → safeguard test → verification),
one live Blend Testnet investigation throughout; script and rehearsed
click-through in DEMO_SCRIPT.md and RECORDING_CHECKLIST.md.
Run: npm install && npm run build && npm run start; npm test (76 tests).

## Bug-hunt layer and proactive flagging

Every investigation maps its connected parts (pool, reserves/assets,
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
wallet or account. Telegram needs a Vigil bot token and email needs a sender domain; neither is claimed live until configured and test-sent.
Flag history persists via Supabase migration `202612230003_aegis_flags.sql`
when configured, otherwise a labelled in-memory feed.

## Flag API (walletless)
- `GET /api/flags` — feed, public scoreboard, proof counters, action packets, baseline, share cards.
- `POST /api/flags/watch` `{target}` — watch a pool, protocol or contract.
- `POST /api/flags/webhook, Discord, Slack, Telegram, email, RSS` `{url, target}` — https webhook; new material flags POST as JSON with packet + pre-commit hash. Delivery attempts logged in the feed.
- `POST /api/flags/recheck` — scheduled recheck (daily cron), material changes only.
Flags are hash pre-committed at raise time and graded confirmed/false only after the outcome; ungraded flags are never counted as hits.

## Judges start here — 60 seconds
Open https://vigil-stellar-abdulsobs-projects.vercel.app (no wallet, no account).
Central innovation: Vigil investigates DeFi risks before they become
exploitable, then lets you test whether proposed safeguards actually
reduce those risks — same exposure, same scenario, safeguard changed,
investigation rerun, results compared.
1. Check now — free: protocol landscape (Blend, Soroswap, Aquarius,
classic Stellar pools). 2. Check Blend now: one live Blend Testnet
investigation — findings, economic model, unknowns labelled.
3. Safeguard rerun: before/after table under preserved assumptions
(simulated, not observed on-chain; CLEAR under this scenario is not a
safety claim). 4. Reports: live report fingerprint and stored copy.
5. Proof: verify the genuine report yourself (hash proves integrity,
not that the finding is correct); tampered report must fail.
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

## FINAL paste-ready fields (founder submits early)
Project name: Vigil
Tagline: Get flagged before Stellar DeFi risk becomes reality.
Description: Before you resume, unfreeze or change a Stellar DeFi configuration, get clearance — or get flagged. Vigil rechecks caps, collateral factors, oracles, executable liquidity, admin and issuer controls together across Blend, Soroswap, Aquarius and Stellar classic markets, flags what blocks clearance wherever the operator is, and ends in one sign-off decision: act, accept the risk, or escalate. Live finding, conditional: Blend Orbit is Admin Frozen; if borrowing resumes and concentrated ask liquidity withdraws, potential net extraction is read live in the app, before unverified oUSD exit costs — not an active-exploit claim. Advisory and verification only; Vigil does not block transactions.
Live: https://vigil-stellar-abdulsobs-projects.vercel.app
Repo: https://github.com/abdulsob/aegis-stellar
Soroban testnet contract: CCNSA73PPIKJL4NTMLPZYAZIP2NRYQSXASOIWIFHMTHKSX7VEMNIELT2
Record tx: 428b51836bc3a5e2c770c027681cf2863f144f9a525b5eedb777f4473aa6c1df
Demo video: [paste founder recording link]
Run: npm install && npm run build && npm run start; npm test (76 tests)
