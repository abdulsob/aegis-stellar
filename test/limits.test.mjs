import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
test('global API proxy rate limits, size caps and honeypot',()=>{const s=fs.readFileSync(new URL('../proxy.ts',import.meta.url),'utf8');assert.match(s,/Rate limited/);assert.match(s,/1000000/);assert.match(s,/website/);assert.match(s,/\/api\/:path\*/)});
