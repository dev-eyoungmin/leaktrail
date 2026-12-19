// F11 in-app notice: the text, and that the code run in the app shows nothing
// outside development builds (the second guard; the first is that release builds
// have no debugger for leaktrail to reach them through).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { toastText, androidToastJs, showToast } from '../src/lib/toast.ts';
import { formatReport } from '../src/lib/format.ts';

const L = (component: string, type: string, file: string, line: number) => ({ component, type, culprit: { file, line } });

test('one line for the first leak, and how many more', () => {
  assert.deepEqual(toastText([L('TickerBadge', 'timer', 'examples/fixture-app/App.tsx', 10)]), { name: 'TickerBadge', rest: ' is leaking (timer) · App.tsx:10' });
  assert.equal(toastText([L('A', 'timer', 'src/a.tsx', 3), L('B', 'subscription', 'src/b.tsx', 4), L('C', 'timer', 'src/c.tsx', 5)]).rest, ' is leaking (timer) · a.tsx:3 · +2 more');
});

/** Runs the expression as the app would, with a fake ToastAndroid. */
function runInApp(dev: boolean|undefined, withModule = true) {
  const calls: unknown[][] = [];
  const ctx: Record<string,unknown> = { __DEV__: dev };
  if (withModule) ctx.nativeModuleProxy = { ToastAndroid: { getConstants: () => ({ LONG: 1, BOTTOM: 80 }), showWithGravity: (...a: unknown[]) => calls.push(a) } };
  const out = vm.runInNewContext(androidToastJs('leaktrail: X is leaking (timer) · a.tsx:1'), ctx);
  return { out, calls };
}

test('Android: shows the system toast in a development build', () => {
  const { out, calls } = runInApp(true);
  assert.equal(out, 'shown');
  assert.deepEqual(calls, [['leaktrail: X is leaking (timer) · a.tsx:1', 1, 80]]);
});

test('Android: nothing when __DEV__ is false or missing (production code)', () => {
  for (const dev of [false, undefined]) {
    const { out, calls } = runInApp(dev);
    assert.equal(out, 'not-dev');
    assert.equal(calls.length, 0);
  }
});

test('Android: says so when the app has no ToastAndroid', () => {
  assert.equal(runInApp(true, false).out, 'no-toast');
});

test('showToast reports why it did not show (fake debugger connection)', async () => {
  const leaks = [L('TickerBadge', 'timer', 'app/App.tsx', 10)];
  const android = { target: { deviceName: 'sdk_gphone64_arm64 - 16 - API 36', appId: 'dev.x' }, evaluate: async () => 'not-dev' };
  assert.deepEqual(await showToast((android as any), leaks), { shown: false, text: 'leaktrail: TickerBadge is leaking (timer) · App.tsx:10', why: 'not a development build' });
  const shown = { ...android, evaluate: async () => 'shown' };
  assert.equal((await showToast((shown as any), leaks)).shown, true);
  // iOS: checks __DEV__ before anything else
  const ios = { target: { deviceName: 'iPhone 18 Pro', appId: 'dev.x' }, evaluate: async () => false };
  assert.equal((await showToast((ios as any), leaks)).why, 'not a development build');
  // a failing connection does not throw
  const broken = { ...android, evaluate: async () => { throw new Error('socket closed'); } };
  assert.deepEqual(await showToast((broken as any), leaks), { shown: false, text: 'leaktrail: TickerBadge is leaking (timer) · App.tsx:10', why: 'socket closed' });
});

test('the report says whether the notice was shown', () => {
  const base = { leaks: [], notLeaks: { keptByDevTools: [], reactTransient: [] }, stats: {} };
  assert.match(formatReport(({ ...base, toast: { shown: true, text: 'leaktrail: X' } } as any), { visits: 1, flowName: 'f' }), /in-app notice: shown \("leaktrail: X"\)/);
  assert.match(formatReport(({ ...base, toast: { shown: false, text: 't', why: 'not a development build' } } as any), { visits: 1, flowName: 'f' }), /in-app notice: not shown — not a development build/);
});
