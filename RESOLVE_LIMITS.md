# Resolving Aegis limits — evidence (23 Dec 2026)

## 1. Blend enumeration
Verified routes, keyless: backstop `reward_zone()` and pool-factory `deploy`
events (topic ["deploy"], value = pool address; blend-contracts-v2
pool-factory/src/events.rs). Live 23 Dec 2026: testnet reward_zone returned
4 pools including TestnetV2 CCEBVDYM…HGF; testnet factory deploy events in
RPC retention returned 2 pools. Mainnet reward_zone returned [] and factory
deploy events in retention returned 0. Conclusion: enumeration is partial by
construction (emissions subset + retention window); no complete historical
on-chain registry exists. Implemented: `blendDiscovery()` refresh from both
sources; mainnet curated registry remains and is auto-verified live on every
assessment. Factory/backstop IDs: mainnet v1/v2/v2.1 all polled (v2 CDSYOAVX…QSU /
CAQQR5SW…IM7; Blend docs mainnet-deployments + blend-utils registry).
No factory list method (only deploy/is_pool) and no official pool-list API; testnet CDV6RX4C…NTF6 / CBDVWXT4…CLZA
(blend-utils/testnet.contracts.json).

## 2. Testnet presence
- Blend: present. Factory, backstop, TestnetV2 pool verified live; pool
  get_config and Blend SDK load (name TestnetV2, status 0, 4 reserves).
- Soroswap: present. Factory CDP3HMUH…JTBY / router CCJUD55A…7BRD
  (soroswap/core public/testnet.contracts.json); all_pairs_length live.
- Aquarius: present. Router CBCFTQSP…5A6GD (docs.aqua.network) answers
  contract_name "AMMRouter"; get_pools(sorted tokens) returns pools.
- Phoenix: absent/unverified on testnet. No official deployment addresses
  published; integrator docs state no published testnet deployment. No
  adapter claimed.

## 3. Soroban AMM adapters beyond classic Horizon
- Soroswap pair: token_0/token_1/get_reserves/total_supply/name live.
- Aquarius pool: get_tokens/get_reserves/get_total_shares live.
- LP concentration: per-named-holder share readable (balance/total);
  top-holder enumeration is not exposed by pair/pool contracts and requires
  an indexer — disclosed, not claimed. Classic AMM trustline proxy retained.

Walletless, testnet operating environment, advisory only. No merge/deploy.
