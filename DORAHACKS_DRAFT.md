# DoraHacks draft — Stellar Hacks: Full Orbit (DO NOT SUBMIT without founder)
Deadline 29 Dec 2026 21:00 WAT.

Title: Aegis — Preventive DeFi Security for Stellar
One-liner: Check the configuration before funds are exposed: Aegis
discovers live Blend pools, quantifies cross-layer oracle-to-liquidity
exposure, tests safeguards, and proves the assessment on Soroban.

Problem: YieldBlox lost ~$10M (Feb 2026) to a pool configuration, not a
contract bug. Audits check contracts, dashboards show prices, monitors
alert after. Nobody joins oracle mechanism, executable DEX liquidity,
collateral factors, caps and borrowing liquidity into one quantified
pre-decision check.

Solution / innovation: cross-layer oracle-to-liquidity exposure
analysis, live-first. Open Aegis: it discovers Blend pools on Stellar
mainnet, cross-checks oracle vs executable Horizon depth, simulates
cost to move+sustain a manipulated price vs realistically extractable
value, gives a policy verdict, retests safeguards before/after, records
the report hash on Soroban testnet. Advisory + verification only.

Live finding: conditional configuration exposure in Blend Orbit.
If borrowing resumes and concentrated USTRY ask liquidity withdraws,
model estimates ~$160,277 potential net extraction before unverified
oUSD exit costs. Pool currently Admin Frozen — not an active-exploit
claim. Safeguards move FAIL to WARN (99.94% top-3 bid concentration,
2.00x coverage remain). Reassessed live, never hardcoded.

Market: Stellar DeFi protocol/pool operators, asset issuers listing
collateral, risk/governance/audit teams; wallets/exchanges evaluating
exposure. Blend discovered live; any Stellar protocol/pool/asset issuer can check now (user-supplied configuration, live Horizon liquidity, labelled);
then chains. Current coverage labelled honestly; no customers claimed.

Links: Live https://aegis-stellar-abdulsobs-projects.vercel.app ·
Repo https://github.com/abdulsob/aegis-stellar · Soroban contract
CCNSA73PPIKJL4NTMLPZYAZIP2NRYQSXASOIWIFHMTHKSX7VEMNIELT2 · Record tx
428b51836bc3a5e2c770c027681cf2863f144f9a525b5eedb777f4473aa6c1df ·
Demo video: pending founder recording (script DEMO_SCRIPT.md).
Run: npm install && npm run build && npm run start; npm test (14).
