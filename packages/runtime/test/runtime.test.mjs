// The runtime inside a real React renderer (react-test-renderer, development
// build), with Hermes' GC counter stood in for. Checks what the app-side code
// decides: which closed components stay held after a GC, and that it never
// keeps a component alive by itself. Run with --expose-gc.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let gcs = 0;
globalThis.HermesInternal = { getInstrumentedStats: () => ({ js_numGCs: gcs, js_gcSpecific: { js_numOGCollections: gcs }, js_totalAllocatedBytes: 0 }) };
globalThis.IS_REACT_ACT_ENVIRONMENT = false;
const api = require('../dist/index.js').install(); // before React, as in an app: React finds the hook when it loads
const React = require('react');
const TR = require('react-test-renderer');
const h = React.createElement;

const kept = [];
function LeakyTimer() {
  const [n, setN] = React.useState(0);
  React.useEffect(() => { setInterval(() => setN((x) => x + 1), 30); }, []); // never cleared
  return h('t', null, n);
}
function KeptSetter() {
  const [, setN] = React.useState(0);
  React.useEffect(() => { kept.push(setN); }, []); // a module array keeps the setter
  return h('k');
}
function CleanTimer() {
  const [n, setN] = React.useState(0);
  React.useEffect(() => { const id = setInterval(() => setN((x) => x + 1), 30); return () => clearInterval(id); }, []);
  return h('c', null, n);
}
const App = ({ show }) => h('root', null, show ? [h(LeakyTimer, { key: 1 }), h(KeptSetter, { key: 2 }), h(CleanTimer, { key: 3 })] : h('empty'));

test('requires a GC hook to run (node --expose-gc)', () => {
  assert.equal(typeof global.gc, 'function');
});

test('install() is idempotent and puts the API on globalThis', () => {
  assert.equal(require('../dist/index.js').install(), api);
  assert.equal(globalThis.__leaktrail__, api);
});

test('after unmount and a GC: the two leaking components are suspects, the clean one is freed', async () => {
  let root;
  await TR.act(async () => { root = TR.create(h(App, { show: true })); });
  await sleep(100);
  await TR.act(async () => { root.update(h(App, { show: false })); });
  await sleep(100); // the runtime records closed components after the commit, off React's path

  const before = Object.fromEntries(api.stats().map((s) => [s.name, s]));
  for (const n of ['LeakyTimer', 'KeptSetter', 'CleanTimer']) assert.equal(before[n]?.unmounted, 1, n);
  assert.deepEqual(api.suspects(), [], 'nothing is judged before a GC ran');

  global.gc();
  gcs++;
  await sleep(50);
  const q = api.quick();
  assert.equal(q.held, 2);
  const s = Object.fromEntries(api.stats().map((x) => [x.name, x]));
  assert.equal(s.LeakyTimer.suspect, 1);
  assert.equal(s.KeptSetter.suspect, 1);
  assert.equal(s.CleanTimer.suspect, 0);
  assert.equal(s.CleanTimer.collected, 1); // the runtime itself held it only weakly
  assert.deepEqual(api.suspects().map((x) => x.name).sort(), ['KeptSetter', 'LeakyTimer']);
  root.unmount();
});

test('collect() pins what is still alive for the heap snapshot, release() clears it', () => {
  const meta = api.collect();
  assert.deepEqual([...new Set(meta.map((m) => m.name))].sort(), ['KeptSetter', 'LeakyTimer']);
  assert.ok(Array.isArray(globalThis.__lt_probe) && globalThis.__lt_probe.length === meta.length);
  api.release();
  assert.equal(globalThis.__lt_probe, undefined);
});

test('collect() reports what Confirm\'s GCs freed to the GUI (live mode)', async () => {
  const sent = [];
  globalThis.__leaktrail_emit = (json) => sent.push(...JSON.parse(json));
  api.live(true);
  function Plain() { const [v] = React.useState(() => ({ big: new Array(100).fill(0) })); return h('p', null, v.big.length); }
  let root;
  await TR.act(async () => { root = TR.create(h('r', null, [1, 2, 3].map((k) => h(Plain, { key: k })))); });
  await TR.act(async () => { root.update(h('r')); });
  await TR.act(async () => { root.update(h('r', null, 'next')); }); // React drops its last pointers to deleted fibers on the next commit
  await TR.act(async () => { root.update(h('r', null, 'again')); });
  await sleep(100);
  global.gc(); // no tick ran since: only collect() can see they are gone
  await sleep(0);
  global.gc();
  const before = api.stats().find((x) => x.name === 'Plain');
  assert.equal(before.unmounted, 3);
  api.collect();
  api.release();
  await sleep(20); // events go out in their own task
  const freed = sent.filter((e) => e.e === 'freed').flatMap((e) => e.items).filter((it) => /Plain/.test(it.path)).reduce((n, it) => n + it.n, 0);
  assert.equal(freed, 3, 'the GUI hears about all three');
  assert.equal(api.stats().find((x) => x.name === 'Plain').collected, 3);
  api.live(false);
  delete globalThis.__leaktrail_emit;
  root.unmount();
});

test.after(() => setImmediate(() => process.exit(0))); // the leaking interval would keep the process alive
