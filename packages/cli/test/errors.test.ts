import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asError } from '../src/lib/errors.ts';

test('asError: an Error stays the same object; anything else becomes one with a readable message', () => {
  const e = Object.assign(new Error('boom'), { code: 'NO_APP' });
  assert.equal(asError(e), e);
  assert.equal(asError('plain text').message, 'plain text');
  const o = asError({ code: 'AMBIGUOUS', targets: [1] });
  assert.equal(o.code, 'AMBIGUOUS');
  assert.deepEqual(o.targets, [1]);
  assert.match(o.message, /AMBIGUOUS/);
  assert.equal(asError(undefined).message, 'undefined');
  const cyclic: any = {}; cyclic.self = cyclic;
  assert.equal(asError(cyclic).message, '[object Object]');
});
