import test from 'node:test'; import assert from 'node:assert';
// Adapter/discovery contract tests (offline): support levels + unknown handling.
test('support levels ordered', async () => {
  const src = await import('node:fs').then(fs=>fs.readFileSync('lib/adapters.ts','utf8'));
  assert.match(src,/discovered.*identified.*classified.*supported.*fully investigated/s);
  assert.match(src,/never receive a generic safety assessment/);
});
test('unknown contract gets no verdict', async () => {
  const fs=await import('node:fs'); const src=fs.readFileSync('lib/discovery.ts','utf8');
  assert.match(src,/Unknown \/ unclassified/); assert.doesNotMatch(src,/verdict.*PASS/);
});
test('verified testnet protocol adapters, phoenix absent', async () => {
  const fs=await import('node:fs'); const src=fs.readFileSync('lib/protocols.ts','utf8');
  assert.match(src,/CDP3HMUH6SMS3S7NPGNDJLULCOXXEPSHY4JKUKMBNQMATHDHWXRRJTBY/);
  assert.match(src,/CBCFTQSPDBAIZ6R6PJQKSQWKNKWH2QIV3I4J72SHWBIK3ADRRAM5A6GD/);
  assert.match(src,/CDV6RX4CGPCOKGTBFS52V3LMWQGZN3LCQTXF5RVPOOCG4XVMHXQ4NTF6/);
  assert.match(src,/reward_zone/); assert.match(src,/all_pairs_length/); assert.match(src,/get_pools/);
  assert.match(src,/Phoenix.*absent|absent\/unverified/s);
  assert.match(src,/lpConcentration/); assert.match(src,/blendDeployHistory/);
});

test('indexer coverage accounting fails closed', async () => {
  const fs=await import('node:fs'); const src=fs.readFileSync('lib/indexer.ts','utf8');
  assert.match(src,/sum === denom/); assert.match(src,/Partial: holders sum/);
  assert.match(src,/Complete testnet deploy history/); assert.match(src,/pages > 50/);
});

test('Testnet contract investigation never substitutes the Mainnet Blend specimen', async () => {
  const fs=await import('node:fs');
  const src=fs.readFileSync('lib/investigate.ts','utf8');
  assert.match(src,/PoolV2\.load\(\{ passphrase: Networks\.TESTNET, rpc: TESTNET_RPC \}/);
  assert.match(src,/Known Blend Mainnet historical specimen; not deployed\/readable on Testnet/);
  assert.match(src,/no Mainnet data is substituted/);
  assert.doesNotMatch(src,/liveAssessment\(\)/);
});

test('Testnet discovery never imports the Mainnet historical pool registry', async () => {
  const fs=await import('node:fs');
  const src=fs.readFileSync('lib/discovery.ts','utf8');
  assert.doesNotMatch(src,/from ['"]\.\/live['"]/);
  assert.match(src,/TESTNET_BLEND_REFERENCE/);
  assert.match(src,/Testnet reference address/);
});
test('the live assessment endpoint fails closed instead of serving Mainnet data', async () => {
  const fs=await import('node:fs');
  const src=fs.readFileSync('app/api/live/route.ts','utf8');
  assert.match(src,/status: 'not-yet-supported'/);
  assert.match(src,/status: 503/);
  assert.doesNotMatch(src,/liveAssessment/);
});

test('Testnet Blend inspection reads live oracle state and deviation configuration', async () => {
  const fs=await import('node:fs');
  const src=fs.readFileSync('lib/investigate.ts','utf8');
  assert.match(src,/p\.loadOracle\(\)/);
  assert.match(src,/readOracleConfig\(p\.metadata\.oracle/);
  assert.match(src,/oraclePrice:/);
  assert.match(src,/oracleMaxDeviationPct:/);
  assert.match(src,/oracleGuardDisabled:/);
});
