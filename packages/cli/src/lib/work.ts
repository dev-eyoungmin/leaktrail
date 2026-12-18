// Work after close: what closed screens keep doing.
//  - setState calls still delivered to unmounted components (counted in the app,
//    pointer checks only), per component and screen, with a rate per minute;
//  - repeating timers (setInterval) still running, grouped by where their
//    callback is written (file:line, from the debugger's function location and
//    the source map). Several copies at one place = created on every visit and
//    never cleared.
// Nothing is wrapped: callbacks run exactly as the app wrote them.
import { AnyMap, originalPositionFor } from '@jridgewell/trace-mapping';
import { bundleInfo } from './cdp.ts';
import { loadSourceMap } from './core.ts';
import type { BundleInfo, Cdp } from './cdp.ts';
import type { TraceMap } from '@jridgewell/trace-mapping';

/** Where a timer's callback is written (null line: the map had none). */
export type TimerLoc = { file: string, line: number | null };
/** The caller's per-app cache; work.ts uses these fields. */
export type WorkCache = {
  loc?: Map<string, TimerLoc | null>,
  bundle?: BundleInfo | null,
  map?: TraceMap,
  [k: string]: any,
};

/** `cache` keeps the source map and timer locations between calls (same app). */
export async function workOn(cdp: Cdp, { root = process.cwd(), cache = {} }: { root?: string; cache?: WorkCache; } = {}) {
  // work() runs a pass in slices of <= 0.4 ms inside the app; wait for the one just started
  let w = await cdp.evaluate('typeof __leaktrail__ === "object" && __leaktrail__.work ? __leaktrail__.work() : null');
  if (!w) return null;
  const want = w.running ? w.pass + 1 : w.pass;
  for (let i = 0; i < 40 && w.pass < want; i++) {
    await new Promise((r) => setTimeout(r, 25));
    w = await cdp.evaluate('__leaktrail__.work(false)');
  }
  const timers = await locateTimers(cdp, root, cache).catch(() => []);
  // group components by the screen they closed with
  const screens = new Map();
  for (const p of w.paths) {
    const key = p.screen || p.name;
    let s = screens.get(key);
    if (!s) screens.set(key, (s = { screen: key, updates: 0, perMin: 0, receiving: 0, components: [] }));
    s.updates += p.updates;
    s.perMin += p.perMin;
    s.receiving += p.receiving;
    s.components.push({ name: p.name, path: p.path, updates: p.updates, perMin: p.perMin, receiving: p.receiving, closedAt: p.closedAt || null });
  }
  return {
    at: w.at,
    screens: [...screens.values()].sort((a, b) => b.perMin - a.perMin || b.updates - a.updates),
    timers, // [{ file, line, running, oldestAt, newestAt }]
    intervalsRunning: w.intervals,
  };
}

async function locateTimers(cdp: Cdp, root: string, cache: WorkCache) {
  const list = await cdp.evaluate('__leaktrail__.intervals ? __leaktrail__.intervals() : []');
  if (!list.length) return [];
  if (!cache.loc) cache.loc = new Map();
  const by = new Map();
  for (const t of list) {
    const key = `${t.id}@${t.at}`;
    let loc = cache.loc.get(key);
    if (loc === undefined) {
      loc = await fromStack(cdp, t.stack, root, cache);
      cache.loc.set(key, loc);
    }
    const k = loc ? `${loc.file}:${loc.line}` : '?';
    const g = by.get(k) || { file: loc ? loc.file : null, line: loc ? loc.line : null, running: 0, oldestAt: t.at, newestAt: t.at };
    g.running++;
    g.oldestAt = Math.min(g.oldestAt, t.at);
    g.newestAt = Math.max(g.newestAt, t.at);
    by.set(k, g);
  }
  return [...by.values()].sort((a, b) => b.running - a.running);
}

/**
 * First frame of the creation stack that is in the app bundle and not
 * React Native's own timer code → project file:line.
 * Hermes frames look like "    at name (http://host/index.bundle?...:LINE:COL)".
 */
async function fromStack(cdp: Cdp, stack: string|null|undefined, root: string, cache: WorkCache): Promise<TimerLoc|null> {
  if (!stack) return null;
  if (!cache.bundle) cache.bundle = await bundleInfo(cdp);
  const b = cache.bundle;
  if (!b) return null;
  const bundlePath = b.url.split('?')[0].replace('localhost', '127.0.0.1');
  for (const line of stack.split('\n').slice(1)) {
    const m = line.match(/\(?((?:https?:)?[^()\s]+):(\d+):(\d+)\)?\s*$/);
    if (!m || m[1].split('?')[0].replace('localhost', '127.0.0.1') !== bundlePath) continue;
    if (!cache.map) cache.map = new AnyMap(await loadSourceMap(b.mapUrl));
    const p = originalPositionFor(cache.map, { line: Number(m[2]), column: Math.max(0, Number(m[3]) - 1) });
    if (!p.source) continue;
    if (/node_modules\/react-native\/Libraries\/Core\/Timers\//.test(p.source)) continue;
    const file = p.source.startsWith(root + '/') ? p.source.slice(root.length + 1) : p.source.replace(/.*node_modules\//, '');
    return { file, line: p.line };
  }
  return null;
}
