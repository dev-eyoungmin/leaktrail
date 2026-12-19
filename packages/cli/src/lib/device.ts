// Which app on Metro to attach to, and what it is.
// Several devices can share one Metro (an iOS simulator and an Android emulator,
// say). Pick one by --device (part of its name), --serial (adb) or --udid
// (iOS simulator); with more than one app and no choice, stop and list them.
import { execFileSync } from 'node:child_process';
import type { CodedError, MetroTarget, PickOpts } from './types.ts';
import type { Cdp } from './cdp.ts';

export type AdbDevice = { serial: string, model: string, emulator: boolean };
/** What appInfo tells about the attached app. */
export type AppDetails = {
  platform: 'android' | 'ios',
  os: string,
  reactNative: string | null,
  device: string,
  appId: string | null,
  app: string,
  target: string | null,
  label?: string,
};

const run = (cmd: string, args: string[], timeout = 4000): string|null => {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
};

/** React Native pages on Metro's inspector. */
export async function rnTargets({ port = 8081, host = '127.0.0.1' }: { port?: number; host?: string; } = {}): Promise<MetroTarget[]> {
  const list = (await (await fetch(`http://${host}:${port}/json/list`)).json() as any[]);
  return list
    .filter((t) => t.webSocketDebuggerUrl && /react native|hermes/i.test(`${t.title} ${t.description} ${t.vm || ''}`))
    .map((t) => (t.appId != null && !SAFE_APP_ID.test(String(t.appId)) ? { ...t, appId: undefined } : t));
}
// An app id goes into adb shell commands (pidof, run-as, dumpsys), and anything on the
// network can register with Metro: only package / bundle id characters pass.
const SAFE_APP_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export const isAndroidTarget = (t: { deviceName?: string; appId?: string; }) => / - API \d+/.test(t.deviceName || '') || /^host\.exp\.exponent$/.test(t.appId || '');

/** adb devices in the "device" state: [{ serial, model, emulator }]. Empty without adb. */
export function adbDevices(): AdbDevice[] {
  const out = run('adb', ['devices', '-l']);
  if (!out) return [];
  return out
    .split('\n')
    .slice(1)
    .map((l) => l.trim().split(/\s+/))
    .filter((p) => p[1] === 'device')
    .map(([serial, , ...kv]) => {
      const model = (kv.find((x) => x.startsWith('model:')) || '').slice(6);
      return { serial, model, emulator: serial.startsWith('emulator-') };
    });
}

/**
 * Lets Android apps reach Metro on the Mac (`adb reverse tcp:port`), on the
 * chosen device or every connected one. Returns the serials it was added to.
 * Expo Go reaches it as exp://127.0.0.1:<port>: a LAN address breaks on reload.
 */
export function ensureReverse(port: number, serial?: string|null) {
  const added = [];
  for (const d of adbDevices()) {
    if (serial && d.serial !== serial) continue;
    const list = run('adb', ['-s', d.serial, 'reverse', '--list']) || '';
    if (new RegExp(`tcp:${port}\\s+tcp:${port}`).test(list)) continue;
    if (run('adb', ['-s', d.serial, 'reverse', `tcp:${port}`, `tcp:${port}`]) !== null) added.push(d.serial);
  }
  return added;
}

let simCache: Array<{ udid: string; name: string; }>|null = null;
function simulators() {
  if (simCache) return simCache;
  const out = run('xcrun', ['simctl', 'list', 'devices', 'booted', '-j']);
  const list = simCache = ([] as Array<{ udid: string, name: string }>);
  if (out)
    for (const devs of Object.values(JSON.parse(out).devices || {}) as any[][])
      for (const d of devs) if (d.state === 'Booted') list.push({ udid: d.udid, name: d.name });
  return simCache;
}

const describeTarget = (t: MetroTarget) => `"${t.deviceName || t.title}" (${isAndroidTarget(t) ? 'Android' : 'iOS'}, ${t.appId || t.title})`;

/** Pages of one app on one device: Expo Go keeps a project opened before alive in the
 * background and lists its page next to the current one (ids "<device>-1", "<device>-2",
 * same app id). Their numbers do not say which one is on screen.
 * @returns groups with more than one page
 */
export function samePageGroups(targets: MetroTarget[]): MetroTarget[][] {
  const groups: Map<string,MetroTarget[]> = new Map();
  for (const t of targets) {
    const m = /^(.*)-\d+$/.exec(t.id);
    if (!m) continue;
    const key = `${m[1]}\n${t.appId || t.title}`;
    groups.set(key, [...(groups.get(key) || []), t]);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}

/** Of several pages of one app, the ones whose JS bundle came from this Metro. `bundles`:
 * page id → script URLs that page loaded. Returns null when that does not single any out.
 */
export function pagesOfThisMetro(group: MetroTarget[], bundles: Map<string,string[]>, port: number) {
  const ours = group.filter((t) => (bundles.get(t.id) || []).some((u) => new RegExp(`^https?://[^/]+:${port}/`).test(u)));
  return ours.length && ours.length < group.length ? ours : null;
}

/** The targets that match one filter: an exact page id or app id, an adb serial or AVD
 * name, a simulator UDID, or part of the device name. null when the filter names an adb
 * device or a simulator that has no page on this Metro (the caller falls back to names).
 */
function narrow(targets: MetroTarget[], want: string): MetroTarget[] {
  const lc = want.toLowerCase();
  const byId = targets.filter((t) => t.id === want || t.reactNative?.logicalDeviceId === want);
  if (byId.length) return byId;
  const byApp = targets.filter((t) => t.appId === want); // exact app id (Expo Go is host.exp.exponent on Android, host.exp.Exponent on iOS)
  if (byApp.length) return byApp;
  // an emulator is also known by its AVD name (Metro only sees the model, e.g. sdk_gphone64_arm64)
  const devs = adbDevices();
  const avd = (d: AdbDevice) => (d.emulator ? (run('adb', ['-s', d.serial, 'emu', 'avd', 'name']) || '').split('\n')[0].trim() : '');
  const adb = devs.find((d) => d.serial === want) || devs.filter((d) => avd(d).toLowerCase().includes(lc)).reduce((a, d, i, all) => (all.length === 1 ? d : a), (null as AdbDevice | null));
  if (adb) {
    const model = run('adb', ['-s', adb.serial, 'shell', 'getprop', 'ro.product.model'])?.trim() || adb.model.replace(/_/g, ' ');
    const hits = targets.filter((t) => isAndroidTarget(t) && ((t.deviceName || '').startsWith(model) || (t.title || '').includes(model)));
    if (hits.length) return hits;
  }
  const sim = simulators().find((x) => x.udid === want);
  if (sim) {
    const hits = targets.filter((t) => !isAndroidTarget(t) && (t.deviceName === sim.name || (t.title || '').includes(`(${sim.name})`)));
    if (hits.length) return hits;
  }
  return targets.filter((t) => `${t.deviceName || ''} ${t.title || ''}`.toLowerCase().includes(lc));
}

/** The one target to attach to. `device` = serial, simulator UDID, Metro device id, app id, or
 * part of the device name; several filters joined by " & " narrow one after another
 * (the CLI joins --serial / --udid and --device that way: a device, then an app on it).
 */
export function pickTarget(targets: MetroTarget[], { device, port }: PickOpts = {}) {
  if (!targets.length) {
    const e = (new Error(`no debuggable app on Metro :${port}`) as CodedError);
    e.code = 'NO_APP';
    throw e;
  }
  if (!device) {
    if (targets.length === 1) return targets[0];
    const e = (new Error(
      `${targets.length} apps on Metro :${port}: ${targets.map(describeTarget).join(', ')}.\n` +
        `Pick one: device "<part of the name>" (CLI: --device, or --serial for adb, --udid for an iOS simulator; MCP: the device argument).`,
    ) as CodedError);
    e.code = 'AMBIGUOUS';
    e.targets = targets;
    throw e;
  }
  const want = String(device);
  let hits = targets;
  for (const part of want.split(' & ').map((x) => x.trim()).filter(Boolean)) hits = narrow(hits, part);
  if (hits.length === 1) return hits[0];
  // one device, several apps on it (Expo Go keeps an earlier project's page): name the app too
  const sameDevice = hits.length > 1 && new Set(hits.map((t) => t.deviceName || t.title)).size === 1;
  const apps = [...new Set(hits.map((t) => t.appId || ""))];
  const e = (new Error(
    !hits.length
      ? `no app on Metro :${port} matches "${want}". Apps: ${targets.map(describeTarget).join(', ')}`
      : sameDevice && apps.length > 1 && !want.includes(' & ')
        ? `${hits.length} apps on that device use Metro :${port}: ${apps.join(', ')}. Name the app too: device "${want} & ${apps.find((a) => !/^host\.exp\./i.test(a)) || apps[0]}" (CLI: add --device <app id>)`
        : `"${want}" matches ${hits.length} apps on Metro :${port}: ${hits.map(describeTarget).join(', ')}`,
  ) as CodedError);
  e.code = hits.length ? 'AMBIGUOUS' : 'NO_MATCH';
  e.targets = hits.length ? hits : targets;
  throw e;
}

/** What the attached app is: platform, OS, RN version, Expo Go or a dev build, simulator or device. */
// Metro names an Android device by its build ("sdk_gphone64_arm64 - 16 - API 36").
// Ask adb for a name a person recognizes: the AVD name of an emulator
// ("Pixel 9 Pro Fold"), the model of a phone. null when adb cannot tell which device.
/** @param c PlatformConstants */
function androidName(c: any) {
  const devs = adbDevices();
  const model = String((c && c.Model) || '').replace(/\s+/g, '_');
  const hits = devs.filter((d) => model && d.model === model);
  const d = hits.length === 1 ? hits[0] : devs.length === 1 ? devs[0] : null;
  if (!d) return null;
  const avd = d.emulator ? (run('adb', ['-s', d.serial, 'shell', 'getprop', 'ro.boot.qemu.avd_name'], 2000) || '').trim() : '';
  return (avd || d.model || '').replace(/_/g, ' ') || null;
}

export async function appInfo(cdp: Cdp): Promise<AppDetails> {
  const t = cdp.target;
  let c: any = null;
  try {
    c = await cdp.evaluate(
      `(function(){ var p = globalThis.nativeModuleProxy && nativeModuleProxy.PlatformConstants; var c = p && (p.getConstants ? p.getConstants() : p); return c ? JSON.parse(JSON.stringify(c)) : null; })()`,
    );
  } catch {}
  const android = c ? 'Release' in c || 'Fingerprint' in c : isAndroidTarget(t);
  const rnv = c?.reactNativeVersion;
  const info: AppDetails = {
    platform: android ? 'android' : 'ios',
    os: android ? (c ? `Android ${c.Release} (API ${c.Version})` : 'Android') : c ? `${c.systemName || 'iOS'} ${c.osVersion}` : 'iOS',
    reactNative: rnv ? `${rnv.major}.${rnv.minor}.${rnv.patch}` : null,
    device: (android && androidName(c)) || t.deviceName || t.title || '',
    appId: t.appId || null,
    app: /^host\.exp\.exponent$/i.test(t.appId || '') ? 'Expo Go' : 'development build',
    target: android
      ? c && /sdk_gphone|emulator|emu64|generic|vbox/i.test(`${c.Fingerprint} ${c.Model}`) ? 'emulator' : c ? 'device' : null
      : simulators().some((s) => s.name === t.deviceName) ? 'simulator' : 'device',
  };
  info.label = `${info.device} · ${info.os} · ${info.target || '?'} · ${info.app}${info.reactNative ? ` · RN ${info.reactNative}` : ''}`;
  return info;
}

/** The simulator UDID behind an iOS target (for the native layer). */
export function simulatorFor(target: { deviceName?: string; }, udid?: string|null): string|null {
  if (udid) return udid;
  const hits = simulators().filter((s) => s.name === target.deviceName);
  return hits.length === 1 ? hits[0].udid : null;
}
