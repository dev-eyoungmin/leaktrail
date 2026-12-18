// A growth item made only of callbacks a worklet keeps (the leak check's
// heldByWorklets) is listed apart, not as growth to fix (docs/41 §2).
import test from 'node:test';
import assert from 'node:assert/strict';
import { workletHeldApart } from '../src/lib/core.ts';

const item = (fns: string[], holder = 'native code (timers, callbacks)') => ({ holder, fns, perVisit: 1 });
const wk = [{ file: 'src/app/onjs.tsx', line: 10 }];

test('worklet callbacks (plus leaktrail’s own probe) move apart', () => {
  const g = workletHeldApart({ grows: [item(['@leaktrail/runtime:4', '/p/src/app/onjs.tsx:10'])] }, wk);
  assert.equal(g.grows.length, 0);
  assert.equal(g.workletHeld.length, 1);
});
test('anything else stays growth', () => {
  for (const x of [item(['/p/src/app/onjs.tsx:10', '/p/src/other.ts:3']), item(['@leaktrail/runtime:4']), item(['/p/src/app/onjs.tsx:10'], 'module src/cache.ts')]) {
    const g = workletHeldApart({ grows: [x] }, wk);
    assert.equal(g.grows.length, 1);
    assert.equal(g.workletHeld, undefined);
  }
  assert.equal(workletHeldApart({ grows: [item(['/p/src/app/onjs.tsx:10'])] }, []).grows.length, 1);
});
