// Native layer on the iOS simulator (F2 spike): the dylib is loaded into the
// app at launch with DYLD_INSERT_LIBRARIES. Nothing is added to the project.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

import { DYLIB, DYLIB_HINT } from './assets.ts';
export { DYLIB };
const simctl = (...a: string[]) => execFileSync('xcrun', ['simctl', ...a], { encoding: 'utf8' }).trim();

/** The one booted simulator. With several booted, never guess: ask for --udid. */
export function bootedSimulator() {
  const j = JSON.parse(simctl('list', 'devices', 'booted', '-j'));
  const booted = Object.values<Array<{ state: string; udid: string; name: string }>>(j.devices).flat().filter((d) => d.state === 'Booted');
  if (booted.length > 1) throw new Error(`${booted.length} simulators are booted; pass --udid:\n${booted.map((d) => `  ${d.udid}  ${d.name}`).join('\n')}`);
  return booted[0]?.udid || null;
}

/** Relaunches the app with the dylib; optional url (e.g. exp://127.0.0.1:8081 for Expo Go). */
export function launchWithNative({ udid, bundle, url, testRetain }: { udid: string; bundle: string; url?: string|null; testRetain?: string; }) {
  if (!fs.existsSync(DYLIB)) throw new Error(`the iOS dylib is missing; in a checkout of the repository, build it with ${DYLIB_HINT}`);
  const env: Record<string,string> = { ...process.env, SIMCTL_CHILD_DYLD_INSERT_LIBRARIES: DYLIB };
  if (testRetain) env.SIMCTL_CHILD_LEAKTRAIL_NATIVE_TEST_RETAIN = testRetain;
  execFileSync('xcrun', ['simctl', 'launch', '--terminate-running-process', udid, bundle], { env, encoding: 'utf8' });
  if (url) {
    execFileSync('sleep', ['3']);
    simctl('openurl', udid, url);
  }
}

/** The dylib's last report (written every 2 s), or null if the app was not launched with it.
 * @returns the dylib's JSON report
 */
export function readNative({ udid, bundle }: { udid: string; bundle: string; }): any {
  let dir;
  try {
    dir = simctl('get_app_container', udid, bundle, 'data');
  } catch {
    return null;
  }
  const f = `${dir}/tmp/leaktrail-native.json`;
  if (!fs.existsSync(f)) return null;
  const r = JSON.parse(fs.readFileSync(f, 'utf8'));
  r.ageS = +((Date.now() - r.t) / 1000).toFixed(1);
  // written every 2 s while the dylib runs: an old file is from an earlier launch
  if (r.ageS > 15) return null;
  return r;
}

/** Asks the simulator library to show the in-app notice (toast.ts). Only when the
 * library is running in the app (a fresh report): false otherwise. */
export function writeToast({ udid, bundle }: { udid: string; bundle: string; }, msg: { name: string; rest: string; }) {
  if (!readNative({ udid, bundle })) return false;
  const dir = simctl('get_app_container', udid, bundle, 'data');
  fs.writeFileSync(`${dir}/tmp/leaktrail-toast.json`, JSON.stringify(msg));
  return true;
}

/** @param r readNative's report */
export function formatNative(r: any) {
  if (!r) return 'native: not watching (launch the app with `leaktrail native --launch`)';
  const out = [`native (iOS simulator, ${r.bundle}): ${r.deleted} views deleted · ${r.pooled} pooled for reuse · ${r.freed} freed · ${r.aliveNotPooled} not freed yet`];
  if (!r.suspects.length) out.push(`  no native suspects (deleted, not pooled, alive after ${r.graceS} s)`);
  for (const s of r.suspects)
    out.push(`  NATIVE  ${s.class}${s.testID ? ` testID=${s.testID}` : ''}${s.nativeID ? ` nativeID=${s.nativeID}` : ''} — ${s.count} deleted by React Native but still alive (oldest ${s.oldestS} s)${s.hasSuperview ? ', still has a superview' : ''}`);
  out.push(`  cost: ${r.cost.hookMsTotal} ms in commits (max ${r.cost.hookMaxFrameMs} ms per frame), ${r.cost.scanMsTotal} ms scanning (max ${r.cost.scanMaxMs} ms)`);
  return out.join('\n');
}
