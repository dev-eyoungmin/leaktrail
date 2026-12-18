// Confirm's analysis in a worker thread (docs/33 §3) gives the same result as
// on the main thread, two jobs can run at once, and the snapshot's arrays move
// to the worker instead of being copied.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/lib/analyze.ts';
import { analyzeOff } from '../src/lib/analyze-pool.ts';
import { heap, sourceMap, meta } from './helpers/heap.ts';
import type { Snapshot } from '../src/lib/types.ts';

const APP = '/app';
function timerLeak(name: string) {
  const h = heap();
  const f = h.fiber();
  const timers = h.prop(h.global, 'timerTable', h.obj());
  const tick = h.el(timers, 0, h.closure('tick', { scriptId: 7 }));
  const scope = h.internal(tick, 'environment', h.env());
  h.internal(scope, 'parentEnvironment', h.env());
  h.internal(scope, '0', f);
  h.el(h.prop(h.global, '__lt_timers', h.array()), 0, tick);
  h.probe([f]);
  return { h, metas: [meta(name, `App > ${name}`)], map: sourceMap(`${APP}/src/${name}.tsx`, 12) };
}
const strip = (r: { leaks: unknown; notLeaks: unknown; }) => JSON.parse(JSON.stringify({ leaks: r.leaks, notLeaks: r.notLeaks }));

test('the worker finds the same leaks as the main thread, and two apps can be analyzed at once', async () => {
  const a = timerLeak('TimerScreen'), b = timerLeak('OtherScreen');
  const here = analyze({ snapshot: a.h.build(), meta: a.metas, scripts: [{ scriptId: 7, sourceMap: a.map }], visits: 1, root: APP, appRoot: APP });
  // as the streaming parser gives them: typed arrays
  const typed = (x: Snapshot) => Object.assign(x, { nodes: Uint32Array.from(x.nodes), edges: Uint32Array.from(x.edges) });
  const snapA = typed(a.h.build()), snapB = typed(b.h.build());
  const nodes = snapA.nodes;
  const [ra, rb] = await Promise.all([
    analyzeOff({ snapshot: snapA, meta: a.metas, scripts: [{ scriptId: 7, text: a.map }], visits: 1, root: APP, appRoot: APP }),
    analyzeOff({ snapshot: snapB, meta: b.metas, scripts: [{ scriptId: 7, text: b.map }], visits: 1, root: APP, appRoot: APP }),
  ]);
  assert.deepEqual(strip(ra.report), strip(here));
  assert.equal(ra.report.leaks[0].culprit.file, 'src/TimerScreen.tsx');
  assert.equal(rb.report.leaks[0].component, 'OtherScreen');
  assert.equal(typeof ra.analyzeMs, 'number');
  assert.equal(nodes.length, 0, 'the snapshot arrays moved to the worker, not copied');
});
