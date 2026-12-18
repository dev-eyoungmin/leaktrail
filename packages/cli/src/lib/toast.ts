// In-app notice (F11, opt-in with --toast): one short line in the app when a
// Confirm finds leaks. Nothing is added to the app's project:
//   Android  the system toast, called from the debugger connection (dev builds only)
//   iOS      the simulator library (leaktrail native --launch) draws it; a file in the
//            app's tmp folder tells it what to show
// Production builds never show it: leaktrail reaches the app only through Metro's
// debugger (release builds have none), and the call also checks __DEV__ in the app.
import { isAndroidTarget, simulatorFor } from './device.ts';
import type { Cdp } from './cdp.ts';

/** The line for the first leak (the report's order), and how many more. */
export function toastText(leaks: Array<{ component: string; type: string; culprit: { file: string; line?: number|null; }; }>) {
  const l = leaks[0];
  const where = `${l.culprit.file.split('/').pop()}${l.culprit.line ? ':' + l.culprit.line : ''}`;
  const more = leaks.length > 1 ? ` · +${leaks.length - 1} more` : '';
  return { name: l.component, rest: ` is leaking (${l.type}) · ${where}${more}` };
}

/** The expression run in the app on Android: shows the system toast in development builds only. */
export function androidToastJs(text: string) {
  return `(() => {
  if (typeof __DEV__ === 'undefined' || !__DEV__) return 'not-dev';
  const m = typeof nativeModuleProxy === 'object' && nativeModuleProxy ? nativeModuleProxy.ToastAndroid : null;
  if (!m) return 'no-toast';
  const c = m.getConstants ? m.getConstants() : m;
  m.showWithGravity(${JSON.stringify(text)}, c.LONG, c.BOTTOM);
  return 'shown';
})()`;
}

const WHY = {
  'not-dev': 'not a development build',
  'no-toast': 'the app has no ToastAndroid module',
  'no-library': 'iOS: launch the app with `leaktrail native --launch` (simulator only)',
  'no-simulator': 'iOS: physical iPhones are not supported',
};

/** Shows the notice for these leaks. Never throws: the result says what happened. */
export async function showToast(cdp: Cdp, leaks: Parameters<typeof toastText>[0], { udid = null }: { udid?: string|null; } = {}): Promise<{ shown: boolean; text: string; why?: string; }> {
  const t = toastText(leaks);
  const text = `leaktrail: ${t.name}${t.rest}`;
  const res = (k: string) => (k === 'shown' ? { shown: true, text } : { shown: false, text, why: (WHY as Record<string, string>)[k] || k });
  try {
    if (isAndroidTarget(cdp.target)) return res(String(await cdp.evaluate(androidToastJs(text))));
    const dev = await cdp.evaluate("typeof __DEV__ !== 'undefined' && __DEV__");
    if (!dev) return res('not-dev');
    const u = simulatorFor(cdp.target, udid);
    if (!u) return res('no-simulator');
    const n = await import('./native-ios.ts');
    return res(n.writeToast({ udid: u, bundle: (cdp.target.appId as string) }, t) ? 'shown' : 'no-library');
  } catch (e) {
    return res((e as Error).message);
  }
}
