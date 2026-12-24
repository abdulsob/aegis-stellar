# Vigil demo — 90 seconds, clearance live (record this version)
0:00 Home: "Before you resume, unfreeze or change a pool, get clearance — or get flagged. Vigil is pre-change clearance for the operator who must sign off first."
0:10 Watch walletless. Open Clearance and flags.
0:25 Clearance decision: not cleared. Read money line from screen: potential net, before unverified exit costs, pool frozen, conditional, not active exploit.
0:45 Operator sign-off: act, accept, or escalate. Tick decision, copy packet. Open distance to danger behind it, briefly.
1:00 Get flagged your way: choose channel, send test flag where configured; show RSS/API/MCP (`/api/mcp`) for agents.
1:15 Evidence: verify genuine fingerprint, tamper fails. "Advisory only. Vigil flags earlier across the whole configuration; it does not block transactions."
1:30 Close: "Get clearance — or get flagged, before risk becomes reality."
Accuracy: read live numbers, never specimen as current; simulated labelled.

---
# Vigil demo script — one story, 2:30

Structure: first explain capabilities briefly (watch, bug-hunt, flag, action packet, evidence), then use Vigil live in the video through to result — live pools, live check, flag produced, action packet, evidence receipt. The app itself is the live product, not a walkthrough; explanation belongs in this video.

Record production: https://vigil-stellar-abdulsobs-projects.vercel.app
Walletless, no account, Stellar testnet operating environment.
**Read every number live from the screen.** Never recite a fixed value:
say "approximately", keep the conditional wording, and if a live number
differs from this script, the screen wins. One continuous story:
open investigation → bug-hunt flags → evidence.

**0:00 — Overview (the problem).** Open the live app, let it load.
"YieldBlox lost about $10M to a pool configuration, not a contract bug.
Vigil checks the configuration before funds are exposed. No wallet, no
account — it is already investigating, on Stellar testnet."

**0:20 — Overview proof card (the finding, conditional).** Point at the
headline number and read it from screen.
"It found Blend's Orbit pool. The pool is Admin Frozen, so this is not
an active exploit. The exposure is conditional: if borrowing resumes
and the concentrated ask liquidity withdraws, potential net extraction
is approximately [read live number], before unverified oUSD exit costs.
Moving and sustaining the manipulated oracle price costs approximately
[read live sustain cost]."

**0:50 — Investigations (open investigation).** Click Investigations;
use the open search / a preset chip (e.g. "Find Blend lending pools"
or "Soroswap").
"Anyone can investigate anything: a protocol, pool, contract or asset.
Vigil discovers it live — Blend, Soroswap, Aquarius and Stellar classic
AMM on testnet, including all 220 Blend testnet pools from the factory
history. Phoenix has no published testnet deployment, so Vigil labels
it absent instead of inventing an adapter. Mainnet Orbit and YieldBlox
are labelled historical specimens, never passed off as testnet data."

**1:20 — Bug-hunt + Flags.** Show the connected-parts map and checks on
the investigation, then click Flags.
"Every investigation maps the connected parts — pool, reserves, oracle,
liquidity venues, issuers, dependencies — and runs an 18-check bug hunt
for overlooked configurations: stale oracle, thin VWAP window, caps
above executable liquidity, maker and LP concentration, admin-state
transitions, issuer freeze flags. LP concentration is only claimed
complete when holder balances sum exactly to on-chain supply; unknown
is never a pass. And you do not have to come looking: Vigil rechecks
watched pools on schedule and flags material changes only — verdict
changes, cap moves, coverage crossing two times. Walletless watchlist,
in-app feed."

**1:55 — Assessment Results + Verification (brief).** Click through.
"Observed, identified and simulated are separated, assumptions listed,
and the verdict answers one question: should this configuration be
accepted, resumed or unfrozen? Apply safeguards and the same scenario
is retested — FAIL becomes WARN, not PASS, because [read live
concentration / coverage from screen] remain. Vigil does not overclaim."

**2:15 — On-chain Evidence (prove it).** Click On-chain Evidence.
"The report hash is recorded on Soroban testnet, contract
CCNSA73PPIKJL4NTMLPZYAZIP2NRYQSXASOIWIFHMTHKSX7VEMNIELT2, record
transaction 428b5183…c1df. Verify the genuine report: valid. Tamper one
field: invalid. Anyone can check, no wallet needed."

**2:30 — Close (over the evidence screen or Overview).**
"For Stellar DeFi operators, issuers listing collateral, and risk and
governance teams — before accepting, resuming or unfreezing. Vigil:
check the configuration, before funds are exposed."

## Accuracy rules while recording
- $160,277 is the 22 Dec 2026 specimen only. On camera say the live
  screen number, "approximately", "potential net extraction", "before
  unverified oUSD exit costs", "conditional", "Admin Frozen — not an
  active exploit". Never "profit", never "vulnerability confirmed".
- Limits, if asked/shown: mainnet complete Blend history and mainnet LP
  concentration need a paid indexer and are not claimed; Aquarius
  concentrated positions are labelled not enumerable.
- PASS means implemented tests passed under stated assumptions, never
  universally safe. Advisory + verification only; Vigil does not block
  transactions on pools it does not operate.
- Full pre-flight: RECORDING_CHECKLIST.md.
