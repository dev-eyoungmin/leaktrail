// Pure helpers of the check path (no app, no device).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pauseEstimateMs } from '../src/lib/core.ts';

test('pause estimate: grows with the heap, matches the two measured apps, unknown without a size', () => {
  assert.equal(pauseEstimateMs(null), null);
  assert.equal(pauseEstimateMs(0), null);
  const mb = (n: number) => n * 1048576;
  // numbers here: the size is given
  const small = (pauseEstimateMs(mb(21)) as number), big = (pauseEstimateMs(mb(72)) as number);
  assert.ok(small >= 1000 && small <= 2000, `~21 MB measured 1–2 s, estimated ${small}`);
  assert.ok(Math.abs(big - 4500) <= 500, `~72 MB measured 4.5 s, estimated ${big}`);
  assert.ok((pauseEstimateMs(mb(150)) as number) > big);
});
