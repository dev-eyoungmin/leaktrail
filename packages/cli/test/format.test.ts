// What the CLI prints for a report.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heldText, formatReport } from '../src/lib/format.ts';
import type { Leak } from '../src/lib/format.ts';

const leak = { id: 'L1', type: 'timer', component: 'TimerScreen', componentPath: 'App > TimerScreen', held: 'several', heldOnScreen: 3, closed: 3, screen: 'TimerScreen', instances: 3, visits: 3, grows: true, retainedBytes: 3072, bytesPerVisit: 1024, culprit: { file: 'src/TimerScreen.tsx', line: 12, what: 'setInterval callback is still scheduled (never cleared)' }, signature: 'timer:TimerScreen@src/TimerScreen.tsx:12', path: [{ kind: 'closure', name: 'tick', file: 'src/TimerScreen.tsx', line: 12 }, { kind: 'object', name: 'FiberNode' }], hint: 'Clear the interval in the effect cleanup (return () => clearInterval(id)).' };
const report = (leaks: Leak[]) => ({ leaks, notLeaks: { keptByDevTools: [], reactTransient: [], devBuildOnly: [] }, ignored: [], stats: { analyzeMs: 10, nodes: 100, targets: 3 } });

test('heldText states facts per case', () => {
  assert.match(heldText(leak), /3\/3 visits — grows every visit/);
  assert.match(heldText({ ...leak, visits: 1, grows: false }), /^3 of 3 closed still held$/);
  assert.match(heldText({ ...leak, visits: 1, grows: false, held: 'latest-only', closed: 4 }), /only the last of 4 closed/);
  assert.match(heldText({ ...leak, visits: 1, grows: false, held: 'single' }), /closed once/);
});

test('a report with a leak prints its id, component, culprit and signature', () => {
  const out = formatReport(report([leak]), { visits: 3 });
  for (const s of ['L1', 'TimerScreen', 'src/TimerScreen.tsx:12', 'never cleared', 'timer:TimerScreen@src/TimerScreen.tsx:12']) assert.ok(out.includes(s), `missing ${s}\n${out}`);
});

test('a clean report says so', () => {
  const out = formatReport(report([]), { visits: 1 });
  assert.match(out, /no leak/i);
});
