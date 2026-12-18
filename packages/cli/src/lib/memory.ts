// The app's whole memory, read from outside the app (docs/31 §2): native
// libraries, images and the JS heap together. Nothing runs in the app and no
// GC is forced. Android (emulator or phone, any build): `dumpsys meminfo`.
// iOS simulator: `footprint` on the app's Mac process. A physical iPhone:
// not available.
//
// It cannot say who holds the memory. It says whether it keeps growing while
// the same screen is opened and closed again (memTrend), which points at
// native code or images when the JS heap stays flat.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { isAndroidTarget, simulatorFor } from './device.ts';
import { serialFor } from './native-android.ts';
import type { DeviceIds, MemReader, MemSample } from './types.ts';

/** A metric that grew on every visit to one screen (memTrend). */
export type MemGrowth = { screen: string, metric: string, label: string, visits: number, perVisitKB: number, fromKB: number, toKB: number, jsAlsoGrows?: boolean };

const run = promisify(execFile);
const sh = (cmd: string, args: string[]) => run(cmd, args, { timeout: 8000, maxBuffer: 1 << 24 }).then((r) => r.stdout, () => '');

/** dumpsys meminfo → KB per kind. Exported for tests. */
export function parseMeminfo(text: string) {
  const kb = (re: RegExp) => { const m = text.match(re); return m ? Number(m[1]) : null; };
  const total = kb(/TOTAL PSS:\s+(\d+)/) ?? kb(/^\s*TOTAL\s+(\d+)/m);
  if (total == null) return null;
  const bm = [...text.matchAll(/Bitmap \((?:non)?malloced\):\s+(\d+)\s+(\d+)/g)];
  return {
    totalKB: total,
    javaKB: kb(/Java Heap:\s+(\d+)/),
    nativeKB: kb(/Native Heap:\s+(\d+)/),
    graphicsKB: kb(/Graphics:\s+(\d+)/),
    codeKB: kb(/Code:\s+(\d+)/),
    bitmaps: bm.length ? bm.reduce((a, m) => a + Number(m[1]), 0) : null,
    bitmapsKB: bm.length ? bm.reduce((a, m) => a + Number(m[2]), 0) : null,
  };
}

const UNIT: Record<string,number> = { B: 1 / 1024, KB: 1, MB: 1024, GB: 1024 * 1024 };
const size = (s: string) => { const m = String(s).match(/([\d.]+)\s*(B|KB|MB|GB)/); return m ? Number(m[1]) * UNIT[m[2]] : 0; };
const GRAPHICS = /^(IOSurface|IOAccelerator|IOKit|CG image|CG Raster Data|CoreAnimation|CoreUI image data|Image IO|Metal)/;

/** footprint -p <pid> → KB per kind (dirty memory, what counts against the app). Exported for tests. */
export function parseFootprint(text: string) {
  const t = text.match(/Footprint:\s+([\d.]+\s*(?:B|KB|MB|GB))/);
  if (!t) return null;
  let nativeKB = 0, graphicsKB = 0;
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*([\d.]+\s*(?:B|KB|MB|GB))\s+([\d.]+\s*(?:B|KB|MB|GB))\s+([\d.]+\s*(?:B|KB|MB|GB))\s+\d+\s+(.+?)\s*$/);
    if (!m) continue;
    const dirty = size(m[1]), cat = m[4];
    if (/^Malloc/.test(cat)) nativeKB += dirty;
    else if (GRAPHICS.test(cat)) graphicsKB += dirty;
  }
  return { totalKB: Math.round(size(t[1])), nativeKB: Math.round(nativeKB), graphicsKB: Math.round(graphicsKB), javaKB: null, codeKB: null, bitmaps: null, bitmapsKB: null };
}

/**
 * A reader for this app's memory, or null when it cannot be read here (a
 * physical iPhone, a simulator that cannot be told apart). sample() costs
 * about 0.1 s (iOS) to 0.5 s (Android) of the Mac's time; the app is not paused.
 */
export function memoryReader(target: any, { udid, serial }: DeviceIds = {}): MemReader|null {
  if (!target) return null;
  if (isAndroidTarget(target)) {
    const pkg = target.appId;
    if (!pkg) return null;
    let s = serial || null;
    return {
      platform: 'android',
      source: 'dumpsys meminfo (PSS)',
      async sample() {
        s ||= serialFor(target);
        if (!s) return null;
        const r = parseMeminfo(await sh('adb', ['-s', s, 'shell', 'dumpsys', 'meminfo', pkg]));
        return r && { at: Date.now(), ...r };
      },
    };
  }
  let u;
  try { u = simulatorFor(target, udid); } catch { u = null; }
  if (!u) return null; // physical iPhone: no reader from the Mac
  const bundle = target.appId;
  let pid: number|null = null;
  const findPid = async () => {
    const out = await sh('xcrun', ['simctl', 'spawn', u, 'launchctl', 'list']);
    const line = out.split('\n').find((l) => l.includes(`UIKitApplication:${bundle}[`));
    const p = line ? Number(line.trim().split(/\s+/)[0]) : NaN;
    return p > 0 ? p : null;
  };
  return {
    platform: 'ios',
    source: 'footprint (dirty memory)',
    async sample() {
      pid ||= await findPid();
      if (!pid) return null;
      let r = parseFootprint(await sh('footprint', ['-p', String(pid)]));
      if (!r) { pid = await findPid(); if (pid) r = parseFootprint(await sh('footprint', ['-p', String(pid)])); } // relaunched
      return r && { at: Date.now(), ...r };
    },
  };
}

/** A reading as memTrend reads it: the time and any of the metric keys (a missing one is skipped like null). */
export type MemPoint = { at: number } & Partial<MemSample>;
const METRICS: Array<[keyof MemSample,string]> = [['totalKB', 'whole app'], ['nativeKB', 'native heap'], ['graphicsKB', 'graphics'], ['bitmapsKB', 'bitmaps'], ['jsKB', 'JS heap']];

/**
 * Does memory keep growing while the same screen is opened and closed again?
 * samples: [{ at, totalKB, nativeKB, ... , jsKB? }] in time order.
 * closes: [{ at, screen }] when each screen was closed.
 * For every screen closed at least `minVisits` times: the sample taken after
 * each close (the first one within `withinMs`); a metric "grows" when it went
 * up after every one of the last `minVisits` closes and by at least
 * `minKB` per visit on average. An observation, not a proof: caches can
 * still be filling up, so it is reported apart from leaks.
 */
export function memTrend(samples: MemPoint[], closes: Array<{ at: number; screen: string; }>, { minVisits = 4, withinMs = 15000, minKB = 256 }: { minVisits?: number; withinMs?: number; minKB?: number; } = {}): MemGrowth[] {
  const byScreen: Map<string,MemPoint[]> = new Map();
  for (const c of closes) {
    const s = samples.find((x) => x.at >= c.at && x.at - c.at <= withinMs);
    if (!s) continue;
    if (!byScreen.has(c.screen)) byScreen.set(c.screen, []);
    const list = (byScreen.get(c.screen) as MemPoint[]);
    if (list.length && list[list.length - 1].at === s.at) continue; // two closes, one sample
    list.push(s);
  }
  const out: MemGrowth[] = [];
  for (const [screen, pts] of byScreen) {
    if (pts.length < minVisits) continue;
    const last = pts.slice(-minVisits);
    for (const [k, label] of METRICS) {
      // nulls are skipped on the next line
      const v = (last.map((p) => p[k]) as number[]);
      if (v.some((x) => x == null)) continue;
      let up = true;
      for (let i = 1; i < v.length; i++) if (!(v[i] > v[i - 1])) up = false;
      const perVisit = (v[v.length - 1] - v[0]) / (v.length - 1);
      if (up && perVisit >= minKB) out.push({ screen, metric: k, label, visits: pts.length, perVisitKB: Math.round(perVisit), fromKB: v[0], toKB: v[v.length - 1] });
    }
  }
  // the JS heap growing too means the JS side explains it: say so
  for (const g of out) g.jsAlsoGrows = out.some((x) => x.screen === g.screen && x.metric === 'jsKB');
  return out.sort((a, b) => b.perVisitKB - a.perVisitKB);
}
