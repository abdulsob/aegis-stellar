import { test } from 'node:test';
import assert from 'node:assert';
import { blendFactor, borrowCapacity, vwapCapture, guardAnalysis, executableSell, assess, recommend } from '../src/sim.mjs';

test('Blend scaling: 9500000 -> 0.95 (SDK SCALAR_7)', () => assert.equal(blendFactor(9500000), 0.95));
test('borrow capacity = cap*P*c*l', () =>
  assert.equal(borrowCapacity({ cap: 100000, price: 1.0830257, cFactor: 0.8, lFactor: 0.95 }).toFixed(0), '82310'));
test('VWAP capture: V=100,T=10,M=20 => a=100*9/10=90, check VWAP', () => {
  const r = vwapCapture({ windowVolume: 100, price: 1, targetMultiple: 10, tradeMultiple: 20 });
  assert.equal(r.attackerVolume, 90);
  assert.equal((100 * 1 + 90 * 20) / 190, 10);
});
test('VWAP capture: empty window => zero volume sets price (YieldBlox)', () =>
  assert.equal(vwapCapture({ windowVolume: 0, price: 1.05, targetMultiple: 100 }).attackerVolume, 0));
test('guard: 10x at 10%/window needs 25 windows', () =>
  assert.equal(guardAnalysis({ targetMultiple: 10 }).windowsToTarget, 25));
test('executable sell walks bids, reports unfilled', () => {
  const r = executableSell([{ price: 1, amount: 10 }, { price: 0.5, amount: 10 }], 30);
  assert.equal(r.proceeds, 15); assert.equal(r.unfilled, 10);
});
const thin = { oraclePrice: 1.05, referencePrice: 1.05, windowVolume: 0.05, windowTrades: 1,
  poolBorrowableUsd: 11_000_000, bids: [{ price: 1.04, amount: 1000 }, { price: 0.5, amount: 5000 }] };
const risky = { cap: 250000, cFactor: 0.8, lFactor: 0.95, oracleType: 'dex-vwap', guardType: 'previous-window' };
test('YieldBlox-shaped config FAILs with profitable manipulation', () => {
  const r = assess(thin, risky);
  assert.equal(r.verdict, 'FAIL'); assert.ok(r.metrics.attackerProfit > 1_000_000);
});
test('prevention demonstrated: revised config removes critical findings', () => {
  const before = assess(thin, risky);
  const { revised } = recommend(thin, risky, before);
  const after = assess(thin, revised);
  assert.notEqual(after.verdict, 'FAIL');
  assert.ok(after.metrics.attackerProfit < before.metrics.attackerProfit);
  assert.ok(after.metrics.coverage >= 2 || after.metrics.honestBorrow === 0);
});
test('healthy deep market, multi-source, reference guard => PASS (tests only)', () => {
  const deep = { oraclePrice: 1, referencePrice: 1, windowVolume: 500000, windowTrades: 900,
    poolBorrowableUsd: 5_000_000,
    bids: Array.from({ length: 50 }, (_, i) => ({ price: 0.99 - i * 0.001, amount: 20000 })) };
  const r = assess(deep, { cap: 100000, cFactor: 0.7, lFactor: 0.95, oracleType: 'multi-source', guardType: 'reference' });
  assert.equal(r.verdict, 'PASS');
});
