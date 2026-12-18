// Growth check (docs/31 §1) on synthetic Hermes snapshots: two snapshots of one
// heap, the second after more "visits". Object ids stay the same between them
// (as in Hermes), so new objects are exact. No device is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heap } from './helpers/heap.ts';
import { growth, growthBaseline } from '../src/lib/growth.ts';

const entry = (h: ReturnType<typeof heap>, k: number) => { const o = h.obj('JSObject(at, payload)'); h.prop(o, 'at', h.node('number', 'number', 16)); h.prop(o, 'payload', h.node('object', 'JSArray', 200 + k)); return o; };

function scene() {
  const h = heap();
  // an array that only grows (the app's)
  const grow = h.prop(h.global, 'cache', h.array());
  h.el(grow, 0, entry(h, 0));
  // a Map capped at 3 entries: its storage keeps 6 slots (key, value) and replaces them
  const capped = h.prop(h.global, 'recent', h.node('object', 'JSMap'));
  const table = h.internal(capped, 'dataTable', h.node('array', 'ArrayStorageSmall'));
  for (let k = 0; k < 6; k++) h.internal(table, String(k), k % 2 ? entry(h, k) : h.node('number', 'number', 16));
  // React DevTools keeps a list that grows in development builds
  const hook = h.prop(h.global, '__REACT_DEVTOOLS_GLOBAL_HOOK__', h.obj('JSObject(renderers)'));
  const dt = h.prop(hook, 'pending', h.array());
  // Hermes' own identifier table (engine) and leaktrail's runtime: never reported
  const ids = h.node('synthetic', '(IdentifierTable)', 0);
  h.root.edges.push(['element', 1, ids]);
  const tool = h.prop(h.global, '__leaktrail__', h.obj('JSObject(events)'));
  const tl = h.prop(tool, 'events', h.array());
  return { h, grow, table, dt, ids, tl };
}

function visit(s: ReturnType<typeof scene>, k: number) {
  const { h } = s;
  h.el(s.grow, s.grow.edges.filter((e) => e[0] === 'element').length, entry(h, 10 + k));
  // the capped Map drops its oldest entry and adds one: same size
  const slot = (k * 2 + 1) % 6;
  s.table.edges[slot] = ['internal', String(slot), entry(h, 20 + k)];
  h.el(s.dt, k, h.node('object', 'JSObject(id)', 200));
  h.el(s.dt, 100 + k, h.node('object', 'JSObject(id)', 200));
  s.ids.edges.push(['element', 10 + k, h.node('string', 'k' + k, 600)]);
  h.el(s.tl, k, h.node('object', 'JSObject(t)', 400));
}

test('reports what gains an entry on every visit, with its kind, size and a sample entry', () => {
  const s = scene();
  const base = growthBaseline(s.h.build());
  for (let k = 0; k < 3; k++) visit(s, k);
  const r = growth(base, s.h.build(), { steps: 3 });
  assert.equal(r.grows.length, 1, JSON.stringify(r.grows.map((g) => g.path)));
  const g = r.grows[0];
  assert.equal(g.kind, 'array');
  assert.deepEqual([g.entriesBefore, g.entriesAfter, g.perVisit], [1, 4, 1]);
  assert.equal(g.sample, '{ at, payload }');
  assert.ok(g.bytesPerVisit > 200, `bytes per visit ${g.bytesPerVisit}`);
  assert.equal(g.wasEmpty, false);
});

test('a cache that keeps its size, React DevTools, Hermes itself and leaktrail are not app growth', () => {
  const s = scene();
  const base = growthBaseline(s.h.build());
  for (let k = 0; k < 3; k++) visit(s, k);
  const r = growth(base, s.h.build(), { steps: 3 });
  assert.ok(!r.grows.some((g) => g.kind === 'map'), 'capped Map reported');
  assert.equal(r.devOnly.length, 1);
  assert.equal(r.devOnly[0].devOnly, 'React DevTools');
  assert.equal(r.engine.length, 1);
  assert.ok(!JSON.stringify(r.grows).includes('__leaktrail__'));
});

test('fewer new entries than visits is not "grows every visit"', () => {
  const s = scene();
  const base = growthBaseline(s.h.build());
  visit(s, 0); // one entry in three "visits"
  const r = growth(base, s.h.build(), { steps: 3 });
  assert.equal(r.grows.length, 0);
});

test('nothing new: nothing reported', () => {
  const s = scene();
  const r = growth(growthBaseline(s.h.build()), s.h.build(), { steps: 3 });
  assert.deepEqual([r.newObjects, r.grows.length, r.devOnly.length], [0, 0, 0]);
});
