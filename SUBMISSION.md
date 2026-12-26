# DoraHacks submission prep — Stellar Hacks: Full Orbit
Deadline 29 Dec 2026 21:00 WAT, submit prep 28 Dec. No submission without founder.
Title: Vigil — Get flagged before Stellar DeFi risk becomes reality
**Before you resume, unfreeze or change a pool, get clearance — or get flagged.** Vigil is pre-resume and pre-change clearance for Stellar DeFi operators: it checks the whole connected configuration, flags what blocks clearance wherever the operator is, and ends in one sign-off decision — act, accept the risk, or escalate. Investigation, bug-hunting and on-chain evidence sit behind that decision.

One-liner: Vigil discovers live Stellar DeFi configurations, finds
oracle-to-liquidity exposures before they are exploited, tests safeguards,
flags material changes, and proves the assessment on Soroban.
Story: YieldBlox lost ~$10M to a configuration, not a contract bug. Vigil is
live-first and walletless on Stellar testnet: open it, investigate any
protocol, pool, contract or asset — Blend, Soroswap, Aquarius and Stellar
classic AMM discovered live (all 220 Blend testnet pools enumerated from
factory deploy history; Phoenix has no published testnet deployment and is
labelled absent). It maps connected parts, runs an 18-check bug hunt,
quantifies cost-to-move-and-sustain a manipulated oracle price vs
realistically extractable value, gives a policy verdict, retests safeguards
before/after, proactively flags material changes in watched pools, and
records the report hash on Soroban testnet. Mainnet Orbit/YieldBlox are
labelled historical regression specimens; YieldBlox replay is supporting
validation only.
Judging alignment:
- Working product (30): live app, walletless testnet, one-command run,
  60 tests, open investigation + bug-hunt + flags, deployed Soroban
  registry with recorded hash (contract/tx below).
- Innovation (25): preventive cross-layer investigator — connected-parts
  map, 18-check bug hunt, LP concentration verified sum==supply,
  manipulation economics, safeguard retest, verifiable proof; not a
  dashboard/audit/incident replay.
- Market fit (25): Stellar DeFi protocol/pool operators, asset issuers
  listing collateral, risk/governance/audit teams, wallets/exchanges
  evaluating exposure; any Stellar protocol/pool/asset issuer can check
  now via user-supplied configuration against live Horizon liquidity
  (labelled, no fabricated adapter); SDF security standards mapping.
  No customers claimed.
- Code quality (20): deterministic server-side engine, methodology v1,
  honest limits, RLS storage foundation.
Links: live https://vigil-stellar-abdulsobs-projects.vercel.app,

**Standard product, no friction.** First visit opens a short walkthrough
(dismissible, replayable from the ? help button). No account or wallet is ever
required: watch pools, get flagged and investigate walletless. Optional
email magic-link account (no password) saves your watchlist, delivery
subscriptions and flags across visits; an optional Freighter wallet can be
linked to the account as a label only — Vigil never asks for keys, signs,
or moves funds. Copy is gist first with detail separated behind expanders;
internal workings are not shown in the interface.

public GitHub https://github.com/abdulsob/aegis-stellar, Soroban contract
CCNSA73PPIKJL4NTMLPZYAZIP2NRYQSXASOIWIFHMTHKSX7VEMNIELT2, record tx
428b51836bc3a5e2c770c027681cf2863f144f9a525b5eedb777f4473aa6c1df, demo video pending founder recording (DEMO_SCRIPT.md + RECORDING_CHECKLIST.md).
Audit: ALIGNMENT_AUDIT.md. Draft copy: DORAHACKS_DRAFT.md.
Live finding (22 Dec 2026 specimen, reassessed live, never hardcoded):
conditional configuration exposure in Blend Orbit — if borrowing resumes
and concentrated USTRY ask liquidity withdraws, approximately $160,277
potential net extraction before unverified oUSD exit costs; pool Admin
Frozen, not an active-exploit claim; FAIL before safeguards, WARN after
(99.94% top-3 bid concentration, exactly 2.00x coverage in the specimen).
On camera / in the form, read the live screen number, not the specimen.
Limits, stated plainly: mainnet complete Blend history and mainnet LP
concentration require a paid indexer and are not claimed; Aquarius
concentrated positions labelled not enumerable; Phoenix testnet absent;
Telegram/email alerts only once the Vigil bot/Resend sender in DELIVERY_SETUP.md are configured and test-sent; advisory + verification only, no transaction
blocking; PASS = implemented tests passed under stated assumptions.
Checklist: repo public, Vercel production, README one-command, contract/tx in
submission, replay labelled, PASS language honest, demo recorded per
RECORDING_CHECKLIST.md, ID/W-8BEN if win (14 days).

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
pass. LP concentration is complete only when holder balances sum exactly
to on-chain supply/shares, otherwise Partial. Configuration damage
scenarios and liquidation price-shock stress quantify what combinations
cause damage. A compare workspace diffs two configurations/reports side
by side. Follow-up questions answer from computed evidence (deterministic;
optional Groq reasoning only if a server-side key already exists, labelled).

Proactive flagging: Vigil watches discovered/registered pools and rechecks
configuration, liquidity, oracle, concentration and admin state on a
cron-compatible schedule (`/api/flags/recheck`, daily Vercel cron), flagging
material changes only in a walletless in-app flags feed with severity,
what changed, evidence and invalidation. Watchlist subscribe needs no
wallet or account. Get flagged wherever you want: in-app, https webhook, Discord, Slack, RSS and API live with subscriber-supplied targets; Telegram needs a Vigil bot token and email needs a Resend sender (see DELIVERY_SETUP.md) — neither is claimed live until configured and test-sent.
Flag history persists via Supabase migration `202612230003_aegis_flags.sql`
when configured, otherwise a labelled in-memory feed.

## Flag API (walletless)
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
