# Aegis audit — open investigation (23 Dec 2026)
Reusable: engine.ts (cross-layer model), report/hash/evidence, repository persistence, generic Horizon market read, UI shell/views.
Blend-specific: lib/live.ts curated registry (4 pools), USTRY focus selection, Orbit oracle mechanism text.
Hardcoded: registry IDs, asset SAC map, USTRY/USDC pair in live path, recorded evidence constants (labelled historical).
Discovery sources verified keyless: Horizon (order_book, trades, assets, liquidity_pools), Soroban RPC (contract instance/wasm). stellar.expert API 402 — not used. Soroswap aggregator API requires key — not used.
Layers now: lib/discovery.ts, lib/adapters.ts (+ stellar-amm in lib/amm.ts, Blend in lib/live.ts, generic in lib/generic.ts, unknown in discovery), lib/investigate.ts, engine independent of pool type.
Support levels: discovered/identified/classified/supported/fully investigated. Unknown = classified only, no safety verdict.

Update 23 Dec 2026 (resolve-limits): Blend enumeration via reward_zone + factory deploy events (partial, documented); Soroswap/Aquarius testnet adapters live; Phoenix testnet absent/unverified. Evidence RESOLVE_LIMITS.md.
