# Resolving indexer limits — evidence (23 Dec 2026, $0 keyless)

## Implemented (lib/indexer.ts)
- **Blend testnet complete enumeration**: stellar.expert testnet
  `GET /explorer/testnet/contract/{factory}/events?limit=200&order=asc`,
  cursor-paginated (cap 50 pages), topic `deploy`, bodyXdr decoded to pool
  address. Live specimen: **220 events scanned, 220 pools deployed, complete**.
  Unioned with reward_zone + RPC retention events; detail-load bounded to
  reward/retention subset. Coverage accounting: eventsScanned, pages,
  poolsDeployed, complete flag, completenessLabel.
- **Soroswap LP concentration**: stellar.expert testnet
  `asset/{pair}/holders` (cap 25 pages), complete only when
  sum(holders) == on-chain total_supply. Specimen pair CDSQONFE…5ZO:
  3 holders, complete, top1 99.0133%.
- **Aquarius LP concentration**: share token resolved via
  amm-api-testnet.aqua.network/pools/{pool}/ (keyless), holders as above,
  denominator pool get_total_shares(). Specimen CAYBMZYJ…UT5DJN5B:
  27 holders, complete, top1 99.0241%. Concentrated pools excluded/labelled
  (positions are not fungible LP tokens).
- **Classic AMM LP concentration**: Horizon testnet
  `accounts?liquidity_pool={id}` paginated (cap 50), complete only when
  sum == total_shares. Specimen fffe41b7…: 1 holder, complete, top1 100%.
- Every concentration result carries holdersObserved, sumObserved,
  denominator, coveragePct, complete, top1/top3/top10 %, source, fetchedAt;
  truncation or sum mismatch fails closed to Partial.

## Proven impossible / excluded keyless (tested 23 Dec 2026)
- Soroban RPC getEvents: 120,960-ledger (~7d) retention testnet+mainnet;
  older startLedger rejected. Event reconstruction therefore partial:
  sampled Soroswap supply ~100% pre-window.
- stellar.expert mainnet: HTTP 402 paid (testnet keyless). Mainnet Blend
  complete history and mainnet LP holders therefore not claimed.
- Horizon mainnet: ~1y truncation, no per-contract filter (C… account 400).
- Hubble/BigQuery: GCP project + billing. Mercury: paid. Goldsky/SubQuery:
  account or self-host infra. Soroswap API: 401 bearer key. SorobanScan:
  401/Turnstile. StellarChain catalog proven incomplete (145/220 testnet
  factory pools missing).
- Archive getLedgers / AWS public data lake: complete in principle, keyless,
  but unbounded (~14.6M ledgers, ~2.2TB compressed mainnet Blend era) —
  not a runtime route; one-off offline backfill is a founder decision.
- Factory storage: persistent Contracts(pool) entries, ~120d TTL, no key
  enumeration in RPC; is_pool probing needs candidates and expires.

## Remaining limits
Mainnet complete Blend history + mainnet LP concentration (paid indexer or
offline data-lake backfill); Aquarius concentrated-position concentration;
third-party indexer trust on testnet mitigated by sum==supply verification,
not eliminated. No merge/deploy.
