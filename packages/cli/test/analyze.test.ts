// The analyzer on small heap snapshots built in Hermes' format (helpers/heap.ts):
// verdicts, leak types, culprit file:line from the source map, grouping, growth.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/lib/analyze.ts';
import { heap, sourceMap, meta } from './helpers/heap.ts';

const APP = '/app';
const run = (h: ReturnType<typeof heap>, metas: any[], { maps = [], visits = 1 }: { maps?: Array<[number,string,number]>; visits?: number; } = {}) =>
  analyze({ snapshot: h.build(), meta: metas, scripts: maps.map(([scriptId, file, line]) => ({ scriptId, sourceMap: sourceMap(file, line) })), visits, root: APP, appRoot: APP });

test('a fiber reachable only through the probe is not a leak', () => {
  const h = heap();
  h.probe([h.fiber()]);
  const r = run(h, [meta('Gone', 'App > Gone')]);
  assert.equal(r.leaks.length, 0);
  assert.deepEqual(r.notLeaks.keptByDevTools, [{ componentPath: 'App > Gone', fibers: 1 }]);
});

test('a fiber held only by React DevTools is reported as kept by DevTools, not as a leak', () => {
  const h = heap();
  const f = h.fiber();
  h.prop(h.prop(h.global, '__REACT_DEVTOOLS_GLOBAL_HOOK__', h.obj()), 'lastFiber', f);
  h.probe([f]);
  const r = run(h, [meta('Header', 'App > Header')]);
  assert.equal(r.leaks.length, 0);
  assert.equal(r.notLeaks.keptByDevTools[0].componentPath, 'App > Header');
});

test('a weak reference does not keep a fiber alive', () => {
  const h = heap();
  const f = h.fiber();
  h.weak(h.prop(h.global, 'cache', h.obj()), 'target', f);
  h.probe([f]);
  assert.equal(run(h, [meta('Weak', 'App > Weak')]).leaks.length, 0);
});

test('a setInterval callback that still holds the component is a timer leak with file:line', () => {
  const h = heap();
  const f = h.fiber();
  const timers = h.prop(h.global, 'timerTable', h.obj());
  const tick = h.el(timers, 0, h.closure('tick', { scriptId: 7 }));
  const scope = h.internal(tick, 'environment', h.env());
  h.internal(scope, 'parentEnvironment', h.env()); // a function scope, not the module's
  h.internal(scope, '0', f);
  h.el(h.prop(h.global, '__lt_timers', h.array()), 0, tick); // the runtime's interval registry
  h.probe([f]);
  const r = run(h, [meta('TimerScreen', 'App > TimerScreen')], { maps: [[7, `${APP}/src/TimerScreen.tsx`, 12]] });
  assert.equal(r.leaks.length, 1);
  const l = r.leaks[0];
  assert.equal(l.id, 'L1');
  assert.equal(l.type, 'timer');
  assert.equal(l.component, 'TimerScreen');
  assert.deepEqual([l.culprit.file, l.culprit.line], ['src/TimerScreen.tsx', 12]);
  assert.equal(l.signature, 'timer:TimerScreen@src/TimerScreen.tsx:12');
  assert.match(l.hint, /clearInterval/);
  // set for every leak (null only while the analyzer builds the group)
  assert.ok((l.path as any[]).some((d) => d.kind === 'closure' && d.line === 12));
  assert.equal(l.retainedBytes > 0, true);
});

test('a module-level variable holding the component is a global-reference leak', () => {
  const h = heap();
  const f = h.fiber();
  const fn = h.el(h.prop(h.global, 'modules', h.obj()), 0, h.closure('helper', { scriptId: 3 }));
  h.internal(h.internal(fn, 'environment', h.env()), '0', f); // module scope: no parentEnvironment
  h.probe([f]);
  const r = run(h, [meta('Profile', 'App > Profile')], { maps: [[3, `${APP}/src/store.ts`, 4]] });
  assert.equal(r.leaks.length, 1);
  assert.equal(r.leaks[0].type, 'global-reference');
  assert.equal(r.leaks[0].culprit.file, 'src/store.ts');
});

test('held only inside a navigation library: navigation leak naming the package', () => {
  const h = heap();
  const f = h.fiber();
  const fn = h.el(h.prop(h.global, 'listeners', h.obj()), 0, h.closure('onFocus', { scriptId: 5 }));
  const scope = h.internal(fn, 'environment', h.env());
  h.internal(scope, 'parentEnvironment', h.env());
  h.internal(scope, '0', f);
  h.probe([f]);
  const r = run(h, [meta('Details', 'App > Details')], { maps: [[5, `${APP}/node_modules/@react-navigation/core/src/useFocusEffect.tsx`, 40]] });
  assert.equal(r.leaks.length, 1);
  assert.equal(r.leaks[0].type, 'navigation');
  assert.equal(r.leaks[0].culprit.library, '@react-navigation/core');
  assert.match(r.leaks[0].hint, /newer @react-navigation\/core/);
});

test('three visits, three instances held at one place: one group that grows every visit', () => {
  const h = heap();
  const fibers = [h.fiber(), h.fiber(), h.fiber()];
  const list = h.prop(h.global, 'subscribers', h.array());
  fibers.forEach((f, k) => {
    const cb = h.el(list, k, h.closure('onMessage', { scriptId: 9 }));
    const scope = h.internal(cb, 'environment', h.env());
    h.internal(scope, 'parentEnvironment', h.env());
    h.internal(scope, '0', f);
  });
  h.probe(fibers);
  const metas = fibers.map((_, k) => meta('Chat', 'App > Chat', { id: k + 1, closed: 3, closedOnScreen: 3 }));
  const r = run(h, metas, { maps: [[9, `${APP}/src/Chat.tsx`, 30]], visits: 3 });
  assert.equal(r.leaks.length, 1);
  const l = r.leaks[0];
  assert.equal(l.instances, 3);
  assert.equal(l.held, 'several');
  assert.equal(l.grows, true);
  assert.equal(l.bytesPerVisit, Math.round(l.retainedBytes / 3));
});

test('a snapshot without the probe marker is rejected with a clear message', () => {
  const h = heap();
  h.fiber();
  assert.throws(() => run(h, []), /no __lt_probe marker/);
});

// A callback a library handed to a worklet (react-navigation's Drawer does it inside
// react-native-drawer-layout): native code holds it, and react-native-worklets keeps
// it as a key of a WeakMap in one of its own modules. No scheduleOnRN in app code.
const handedToWorkletByLibrary = (h: ReturnType<typeof heap>, f: any) => {
  const custom = h.node('synthetic', '(Custom)', 0);
  h.el(h.root, 1, custom);
  const cb = h.el(custom, 0, h.closure('latestCallback', { scriptId: 5 }));
  const scope = h.internal(cb, 'environment', h.env());
  h.internal(scope, 'parentEnvironment', h.env());
  h.internal(scope, '0', f);
  // react-native-worklets' unpacker module: its scope holds the WeakMap of handed functions
  const unpacker = h.prop(h.global, '__shareableHostUnpacker', h.closure('shareableHostUnpacker', { scriptId: 6 }));
  const mod = h.internal(unpacker, 'environment', h.env());
  h.weak(h.internal(mod, '3', h.obj('JSWeakMap')), 'key', cb);
  return [[5, `${APP}/node_modules/use-latest-callback/lib/src/index.js`, 9], [6, `${APP}/node_modules/react-native-worklets/src/memory/shareableHostUnpacker.native.ts`, 20]];
};

test('a callback a library handed to a worklet, no longer called: kept by the worklet runtime, not a leak', () => {
  const h = heap();
  const f = h.fiber();
  // React's update list after processing: [fiber, queue, update, lane] slots set back to null
  const nul = h.obj('null');
  h.prop(f, 'alternate', nul);
  const list = h.prop(h.global, 'concurrentQueues', h.array());
  const upd = h.obj('Object');
  h.prop(upd, 'hasEagerState', h.obj('boolean'));
  h.el(list, 2, upd);
  for (let k = 0; k < 12; k++) h.el(list, 4 * (k + 1), nul);
  const maps = handedToWorkletByLibrary(h, f);
  h.probe([f]);
  const r = run(h, [meta('DrawerNavigator', 'App > DrawerNavigator')], { maps: (maps as any) });
  assert.equal(r.leaks.length, 0);
  assert.equal(r.notLeaks.heldByWorklets.length, 1);
  assert.equal(r.notLeaks.heldByWorklets[0].componentPath, 'App > DrawerNavigator');
  assert.match(r.notLeaks.heldByWorklets[0].what, /handed to a worklet.*nothing for your code to clean up/);
});

test('a callback a library handed to a worklet that is still being called: animation leak', () => {
  const h = heap();
  const f = h.fiber();
  // a state hook with 12 updates waiting in its ring
  const hook = h.prop(f, 'memoizedState', h.obj());
  const q = h.prop(hook, 'queue', h.obj());
  const ring = Array.from({ length: 12 }, () => h.obj('Object'));
  ring.forEach((u, k) => h.prop(u, 'next', ring[(k + 1) % ring.length]));
  h.prop(q, 'pending', ring[0]);
  const maps = handedToWorkletByLibrary(h, f);
  h.probe([f]);
  const r = run(h, [meta('Spinner', 'App > Spinner')], { maps: (maps as any) });
  assert.equal(r.leaks.length, 1);
  assert.equal(r.leaks[0].type, 'animation');
  assert.match(r.leaks[0].culprit.what, /still being called/);
  assert.equal(r.notLeaks.heldByWorklets.length, 0);
});
