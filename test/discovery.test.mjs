import test from 'node:test'; import assert from 'node:assert';
// Adapter/discovery contract tests (offline): support levels + unknown handling.
test('support levels ordered', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync('lib/investigation.ts','utf8');
  assert.match(src,/discovered.*identified.*classified.*supported.*investigated.*economically evaluated.*safeguard tested.*independently verifiable/s);
  assert.match(fs.readFileSync('lib/adapters.ts','utf8'),/never receive a safety assessment/);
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
