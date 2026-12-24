import test from 'node:test';
import assert from 'node:assert/strict';
// Account layer is TypeScript; exercise it through tsx-free dynamic import of
// the compiled-free source via Node type stripping (Node 22+).
const acct = await import('../lib/account.ts').catch(() => null);

test('email and Stellar address validation', async (t) => {
  if (!acct) return t.skip('account module needs TypeScript loader');
  assert.equal(acct.validEmail('you@example.com'), true);
  assert.equal(acct.validEmail('not-an-email'), false);
  assert.equal(acct.validStellarAddress('G' + 'A'.repeat(55)), false);
  assert.equal(acct.validStellarAddress('not a wallet'), false);
  assert.equal(acct.shortAddress('GABCDEFGHIJKLMNOP'), 'GABCDE…MNOP');
});

test('magic link: invalid email rejected, unconfigured accounts honest', async (t) => {
  if (!acct) return t.skip('account module needs TypeScript loader');
  await assert.rejects(() => acct.sendMagicLink('nope', 'https://example.com'), /valid email/);
  const savedUrl = process.env.SUPABASE_URL, savedKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  await assert.rejects(() => acct.sendMagicLink('you@example.com', 'https://example.com'),
    /not switched on yet.*without an account/);
  if (savedUrl) process.env.SUPABASE_URL = savedUrl;
  if (savedKey) process.env.SUPABASE_SERVICE_ROLE_KEY = savedKey;
});

test('magic link specimen: payload shape, no secret returned', async (t) => {
  if (!acct) return t.skip('account module needs TypeScript loader');
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key-not-real';
  let seen = null;
  const fakeFetch = async (url, init) => { seen = { url, init };
    return { ok: true, status: 200, text: async () => '{}', json: async () => ({}) }; };
  const out = await acct.sendMagicLink('You@Example.com', 'https://vigil.example/?view=flags', fakeFetch);
  assert.equal(out.sent, true);
  assert.equal(out.email, 'you@example.com');
  assert.match(seen.url, /\/auth\/v1\/otp\?redirect_to=/);
  assert.deepEqual(JSON.parse(seen.init.body), { email: 'you@example.com', create_user: true });
  assert.ok(!JSON.stringify(out).includes('test-service-key'));
  delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_ROLE_KEY;
});

test('verify token: bad token is guest, good token is account', async (t) => {
  if (!acct) return t.skip('account module needs TypeScript loader');
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key-not-real';
  const bad = async () => ({ ok: false, status: 401, json: async () => ({}) });
  assert.equal(await acct.verifyAccessToken('bad', bad), null);
  const good = async () => ({ ok: true, status: 200,
    json: async () => ({ id: 'user-1', email: 'you@example.com' }) });
  assert.deepEqual(await acct.verifyAccessToken('good', good),
    { id: 'user-1', email: 'you@example.com' });
  const req = { headers: { get: () => null } };
  assert.equal(await acct.ownerFromRequest(req, good), null); // walletless guest
  delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_ROLE_KEY;
});

test('account items save and list per user', async (t) => {
  if (!acct) return t.skip('account module needs TypeScript loader');
  acct.resetAccountForTests();
  const user = { id: 'user-1', email: 'you@example.com' };
  await acct.saveAccountItem(user, 'watch', 'Orbit', { kind: 'blend-pool' });
  await acct.saveAccountItem(user, 'watch', 'Orbit', { kind: 'blend-pool' });
  await acct.saveAccountItem(user, 'delivery', 'sub1', { channel: 'discord' });
  const items = await acct.listAccountItems(user);
  assert.equal(items.length, 2);
  assert.equal((await acct.listAccountItems({ id: 'other', email: 'x@y.z' })).length, 0);
});
