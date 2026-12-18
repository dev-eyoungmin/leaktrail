// What the CLI and the MCP server both do. Every function connects to the app
// on the given Metro port, makes sure the runtime is in it (sent over the
// debugger connection, nothing installed in the app) and closes again.
import fs from 'node:fs';
import path from 'node:path';
import { connect, bundleInfo, takeSnapshot, scriptSources } from './cdp.ts';
import { findHermesc, createDevOnly } from './devonly.ts';
import { appInfo, simulatorFor, isAndroidTarget } from './device.ts';
import { showToast } from './toast.ts';
import { workOn } from './work.ts';
import { androidNative, androidNativeTarget, serialFor } from './native-android.ts';
import { ensureRuntime } from './inject.ts';
import { analyze } from './analyze.ts';
import { analyzeOff } from './analyze-pool.ts';
import { AnyMap } from '@jridgewell/trace-mapping';
import { loadConfig, applyIgnore } from './config.ts';
import { growth, growthBaseline } from './growth.ts';
import { nativeHeapStart, nativeHeapStop, nativeHeapAbort } from './native-heap.ts';
import { memoryReader, memTrend } from './memory.ts';
import type { Cdp } from './cdp.ts';
import type { DevOnly, MemReader, MemSample, MetroTarget, WithAppOpts } from './types.ts';

/** The app's bundle from bundleInfo (null there when no bundle was found). */
export type Bundle = NonNullable<Awaited<ReturnType<typeof bundleInfo>>>;
/** What Confirm reads ahead and keeps per loaded bundle (the GUI keeps it until the app reloads). */
export type ConfirmCache = { maps?: Map<string, { text: string, map: any } | null>, appRoot?: string | null, hermesc?: any,
  sources?: Map<number | string, string>, serial?: string | null, warm?: Promise<any> };
/** Sent to onPause before the snapshot: the heap after GC and the estimated pause. */
export type PauseInfo = { heapBytes: number | null, estMs: number | null };
/** A flow step: JS to run in the app, then a wait in ms. */
export type Step = { eval?: string, wait?: number };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function withApp(port: number, fn: (cdp: any,target: any) => any, { idle = false, device }: WithAppOpts = {}) {
  const cdp = await connect({ port, device });
  try {
    const how = await ensureRuntime(cdp, { idle });
    return await fn(cdp, how);
  } finally {
    cdp.close();
  }
}

async function step(cdp: Cdp, s: Step) {
  if (s.eval) await cdp.evaluate(`(${s.eval}), 1`);
  if (s.wait) await sleep(s.wait);
}

// Settle before judging: wait while watched components are still being let
// go, or a one-shot timer (e.g. a late setState) is about to fire. Ends as
// soon as nothing is pending, at most `maxMs`. Test instance only (forces GC).
async function settle(cdp: Cdp, maxMs: number) {
  const t0 = Date.now();
  let prev = -1, stable = 0, info = { alive: 0, dueIn: 0 };
  for (;;) {
    await cdp.send('HeapProfiler.collectGarbage');
    info = await cdp.evaluate(`__leaktrail__.settleInfo(${maxMs})`);
    const left = maxMs - (Date.now() - t0);
    if (info.alive === 0 || left <= 0) break;
    if (info.dueIn > 0 && info.dueIn < left) {
      await sleep(info.dueIn + 50); // let the timer fire, then look again
      prev = -1;
      continue;
    }
    stable = info.alive === prev ? stable + 1 : 0;
    if (stable >= 1) break; // same count twice in a row, nothing due
    prev = info.alive;
    await sleep(Math.min(250, left));
  }
  return { ms: Date.now() - t0, ...info };
}

async function proveAndAnalyze(cdp: Cdp, { visits, maxSettle, root, keepSnapshot, cache = null, afterSnapshot = null, onPause = null, grow = null }: { visits: number; maxSettle: number; root: string; keepSnapshot?: string|null; cache?: any; afterSnapshot?: (() => void)|null; onPause?: ((p: PauseInfo) => void)|null; grow?: any; }) {
  // where Confirm spends its time, and how long the app's JS was really blocked
  const ph: Record<string,number> = {};
  let tp = performance.now();
  const lap = (k: string) => { const t = performance.now(); ph[k] = Math.round(t - tp); tp = t; };
  const probe = await cdp.evaluate('__leaktrail__.pauseProbe ? __leaktrail__.pauseProbe(true) : 0').catch(() => 0);
  const stopProbe = () => (probe ? cdp.evaluate('__leaktrail__.pauseProbe(false)').catch(() => null) : null);
  const st = await settle(cdp, maxSettle);
  lap('settle');
  // The debugger keeps every object passed to console.log (to replay it to a
  // DevTools window opened later): in an app that logs state, that alone keeps
  // closed screens alive (React Navigation example: 264 of 272 reports). Clear
  // that history before judging; a DevTools window already open keeps what it shows.
  const consoleCleared = await cdp.send('Runtime.discardConsoleEntries').then(() => true, () => false);
  await cdp.send('HeapProfiler.collectGarbage');
  await cdp.send('HeapProfiler.collectGarbage');
  const meta = await cdp.evaluate('__leaktrail__.collect()');
  if (!meta.length && grow) {
    // nothing closed is still alive, but the growth check still needs its second snapshot
    await cdp.evaluate('__leaktrail__.release()');
    const snapshot = await takeSnapshot(cdp);
    const appPause = await stopProbe();
    lap('snapshot');
    const bundle = await appBundle(cdp);
    const scripts = await mapsFor(bundle, cache);
    const off = await analyzeOff({ snapshot, scripts, toolScriptIds: bundle.toolScriptIds, grow });
    return { schemaVersion: 1, leaks: [], notLeaks: { keptByDevTools: [], reactTransient: [] }, growth: off.grown, stats: { snapshotBytes: snapshot.bytes, analyzeMs: 0, targets: 0, settleMs: st.ms, consoleCleared, appPause, phasesMs: ph } };
  }
  if (!meta.length) {
    await cdp.evaluate('__leaktrail__.release()');
    const appPause = await stopProbe();
    lap('prepare');
    return { schemaVersion: 1, leaks: [], notLeaks: { keptByDevTools: [], reactTransient: [] }, stats: { snapshotBytes: 0, analyzeMs: 0, targets: 0, settleMs: st.ms, consoleCleared, appPause, phasesMs: ph } };
  }
  const bundle = await appBundle(cdp);
  // Heap right after the two GCs: what the snapshot walks. Announce the pause
  // before it starts (estimated from this; see pauseEstimateMs).
  const heapBytes = await cdp.evaluate('(() => { try { return HermesInternal.getInstrumentedStats().js_allocatedBytes; } catch (e) { return null; } })()').catch(() => null);
  if (onPause) try { onPause({ heapBytes, estMs: pauseEstimateMs(heapBytes) }); } catch {}
  lap('prepare');
  const keep = keepSnapshot ? fs.createWriteStream(keepSnapshot) : null;
  const t0 = performance.now();
  const snapshot = await takeSnapshot(cdp, { onChunk: keep ? (c) => keep.write(c) : undefined });
  const snapMs = Math.round(performance.now() - t0);
  keep?.end();
  await cdp.evaluate('__leaktrail__.release()');
  const appPause = await stopProbe();
  lap('snapshot');
  afterSnapshot?.();
  const scripts = await mapsFor(bundle, cache);
  lap('sourceMaps');
  const dev = await devOnlyFor(cdp, bundle, root, cache);
  lap('devOnly');
  // the app's own folder (Metro project root); files outside it are libraries
  const appRoot = await projectRoot(bundle, cache);
  if (process.env.LEAKTRAIL_SAVE_INPUTS) {
    // everything analyze() needs, to re-run it offline (debugging the analyzer)
    const d = process.env.LEAKTRAIL_SAVE_INPUTS;
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'inputs.json'), JSON.stringify({ meta, visits, root, appRoot, reactVersion: await cdp.evaluate('(function(){var h=globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__,v=null;h&&h.renderers&&h.renderers.forEach(function(r){v=v||r.version||null});return v})()').catch(() => null), toolScriptIds: bundle.toolScriptIds, scripts: scripts.map((x) => ({ scriptId: x.scriptId })) }));
    scripts.forEach((x) => fs.writeFileSync(path.join(d, `map-${x.scriptId}.json`), x.text));
    if (dev.devOnly) for (const x of scripts) { const t = dev.sources?.get(x.scriptId); if (t) fs.writeFileSync(path.join(d, `src-${x.scriptId}.js`), t); }
    fs.writeFileSync(path.join(d, 'hermesc.json'), JSON.stringify(dev.hermesc || null));
  }
  const reactVersion = await cdp.evaluate('(function(){var h=globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__,v=null;h&&h.renderers&&h.renderers.forEach(function(r){v=v||r.version||null});return v})()').catch(() => null);
  lap('prepare2');
  // growth comparison, then the leak analysis, in a worker thread (docs/33 §3)
  const off = await analyzeOff({ snapshot, meta, scripts, toolScriptIds: bundle.toolScriptIds, visits, root, appRoot, devOnly: dev, reactVersion, grow });
  const report = off.report, grown = off.grown;
  lap('analyze');
  ph.growth = off.growthMs;
  ph.analyzeWorker = off.analyzeMs; // the analysis itself; 'analyze' also counts handing the snapshot over
  if (grown) report.growth = workletHeldApart(grown, report.notLeaks.heldByWorklets || []);
  if (!dev.devOnly) report.stats.devOnly = { available: false, reason: dev.reason };
  report.stats.appPause = appPause;
  report.stats.heapBytes = heapBytes; // after GC, before the snapshot
  report.stats.phasesMs = ph;
  report.stats.snapshotMs = snapMs;
  report.stats.settleMs = st.ms;
  report.stats.consoleCleared = consoleCleared;
  return report;
}

/**
 * Check now: one full GC over the debugger, then every closed component is
 * judged at once. Blocks the app's JS thread for the GC only (tens of ms,
 * measured with the runtime's pause probe); the UI thread keeps drawing.
 */
/**
 * Roughly how long a heap snapshot blocks the app's JS thread, from the heap
 * size after GC. A line through two apps measured on simulators/emulators
 * (~21 MB: 1–2 s; ~72 MB: 4.5 s); real devices and other apps differ, so
 * callers say "about" and show the measured pause afterwards.
 */
export function pauseEstimateMs(heapBytes: number|null|undefined): number|null {
  if (!heapBytes) return null;
  return Math.round(300 + 59 * (heapBytes / 1048576));
}

export async function quickCheck(cdp: Cdp) {
  const t0 = Date.now();
  await cdp.evaluate('__leaktrail__.pauseProbe(true)');
  await cdp.send('HeapProfiler.collectGarbage');
  const q = await cdp.evaluate('__leaktrail__.quick()');
  await sleep(40); // let the probe's timer fire once after the GC
  const pause = await cdp.evaluate('__leaktrail__.pauseProbe(false)');
  return { ...q, pause, totalMs: Date.now() - t0 };
}

/**
 * Wait (up to maxMs) until nobody is using the app: for 1 s no React commit, no
 * animation frame and no JS allocation burst (scrolling and touches allocate
 * without committing). A GC then delays nothing the user is waiting on.
 */
export async function waitQuiet(cdp: Cdp, maxMs: number = 4000) {
  const t0 = Date.now();
  const idle = () => cdp.evaluate('__leaktrail__.idle ? __leaktrail__.idle() : null');
  let i = await idle();
  if (!i || i.quietMs == null) return { quiet: true, waitedMs: 0 }; // older runtime: no signal
  // the same rule as the GUI's auto check: 1 s with no commit, no animation frame
  // and no JS allocation burst (a pause between two swipes is shorter than that)
  while (i.quietMs < 1000) {
    if (Date.now() - t0 >= maxMs) return { quiet: false, waitedMs: Date.now() - t0 };
    await sleep(250);
    i = await idle();
  }
  return { quiet: true, waitedMs: Date.now() - t0 };
}

/**
 * Development builds keep closure variables that release builds drop
 * (devonly.ts). Needs the hermesc of the same Hermes version as the app;
 * without it every path is reported (and the report says so).
 */
// The app's bundles; none with a source map means it is not a development build on Metro
async function appBundle(cdp: Cdp): Promise<Bundle> {
  const b = await bundleInfo(cdp);
  if (!b) throw new Error('the app has no JS bundle with a source map: leaktrail needs a development build served by Metro');
  return b;
}
// Source maps, fetched and parsed once per loaded script (the GUI keeps `cache`
// until the app reloads, and fills it ahead of Confirm: warmConfirm).
async function mapsFor(bundle: Bundle, cache?: ConfirmCache|null) {
  const maps = cache ? (cache.maps ??= new Map()) : new Map();
  const scripts = [];
  for (const sc of bundle.scripts || [{ scriptId: bundle.scriptId, mapUrl: bundle.mapUrl }]) {
    const key = sc.scriptId + '|' + sc.mapUrl;
    let m = maps.get(key);
    if (m === undefined) {
      const text = await loadSourceMap(sc.mapUrl).catch(() => null);
      // a map Metro cannot build any more (a Fast Refresh update whose file changed since) is
      // not valid JSON or has no mappings: skip that script rather than failing the check
      let map = null;
      try { map = text ? new AnyMap(text) : null; } catch {}
      maps.set(key, (m = map ? { text: (text as string), map } : null));
    }
    if (m) scripts.push({ scriptId: sc.scriptId, sourceMap: m.map, text: m.text, mapUrl: sc.mapUrl });
  }
  return scripts;
}
async function projectRoot(bundle: Bundle, cache?: ConfirmCache|null) {
  if (cache && cache.appRoot !== undefined) return cache.appRoot;
  const r = await fetch(new URL('/status', bundle.url.replace('localhost', '127.0.0.1'))).then((x) => x.headers.get('x-react-native-project-root'), () => null);
  if (cache) cache.appRoot = r;
  return r;
}

/**
 * Everything Confirm reads that does not need the heap: source maps (parsed),
 * the running script text and hermesc for the release-build check, Metro's
 * project root. The GUI runs this once the app is connected, so a Confirm
 * spends its time on the snapshot. No GC, no snapshot: reads over the
 * debugger and from Metro. Later calls with the same cache do nothing.
 */
export function warmConfirm(cdp: Cdp, { root = process.cwd(), cache }: { root?: string; cache: ConfirmCache; }) {
  if (cache.warm) return cache.warm;
  const t0 = performance.now();
  cache.warm = (async () => {
    const bundle = await bundleInfo(cdp);
    if (!bundle) return null;
    await mapsFor(bundle, cache);
    await devOnlyFor(cdp, bundle, path.resolve(root), cache);
    await projectRoot(bundle, cache);
    if (androidNativeTarget(cdp.target)) cache.serial ??= serialFor(cdp.target);
    return { ms: Math.round(performance.now() - t0), scripts: (bundle.scripts || []).length };
  })().catch(() => null);
  return cache.warm;
}

async function devOnlyFor(cdp: Cdp, bundle: Bundle, root: string, cache: ConfirmCache|null = null): Promise<{ devOnly: DevOnly|null; reason?: string; sources?: Map<number|string,string>; hermesc?: any; }> {
  if (process.env.LEAKTRAIL_NO_DEVONLY) return { devOnly: null, reason: 'turned off (LEAKTRAIL_NO_DEVONLY)' };
  const props = await cdp.evaluate('typeof HermesInternal === "object" && HermesInternal.getRuntimeProperties ? HermesInternal.getRuntimeProperties() : null').catch(() => null);
  if (!props) return { devOnly: null, reason: 'not a Hermes app' };
  const appVersion = props['OSS Release Version'] || null;
  const roots = [root];
  const pr = await fetch(new URL('/status', bundle.url.replace('localhost', '127.0.0.1'))).then((r) => r.headers.get('x-react-native-project-root'), () => null);
  if (pr && !roots.includes(pr)) roots.push(pr);
  let hermesc = cache?.hermesc ?? null;
  if (!hermesc) for (const r of roots) if ((hermesc = findHermesc(r))) break;
  if (cache && hermesc) cache.hermesc = hermesc;
  if (!hermesc) return { devOnly: null, reason: 'hermesc not found in the project (hermes-compiler / react-native/sdks/hermesc)' };
  // same release line (patch may differ: Expo Go reports "for RN 260318099.0.4"); every
  // scope layout is still checked against what the snapshot shows (analyze: fits)
  const ver = (v: string|null|undefined) => String(v || '').match(/(\d+)\.(\d+)\.(\d+)/);
  const a = ver(appVersion), h = ver(hermesc.version);
  if (a && h && (a[1] !== h[1] || a[2] !== h[2])) return { devOnly: null, reason: `hermesc ${hermesc.version} does not match the app's Hermes ${appVersion}` };
  // script sources: once per loaded script (see the source-map cache)
  const srcCache = cache ? (cache.sources ??= new Map()) : new Map();
  const ids: Array<number|string> = (bundle.scripts || [bundle]).map((s: { scriptId: number|string; }) => s.scriptId);
  const missing = ids.filter((id) => !srcCache.has(id));
  if (missing.length) for (const [id, text] of await scriptSources(cdp, missing)) srcCache.set(id, text);
  const sources = new Map(ids.filter((id) => srcCache.has(id)).map((id) => [id, srcCache.get(id)]));
  const devOnly = (createDevOnly({ hermesc, sources }) as DevOnly | null);
  if (!devOnly) return { devOnly: null, reason: 'hermesc not found' };
  devOnly.stats.hermesc = hermesc.version;
  devOnly.stats.appHermes = appVersion;
  return { devOnly, sources, hermesc };
}

/**
 * Test instance only (forces GC and takes a heap snapshot, which pauses the app).
 * flow: { name, visits, setup: [step], visit: [step] } with step = { eval, wait }.
 * Without a flow: judges everything unmounted so far (after your own E2E steps).
 */
export async function check({ port = 8081, device, ...o }: { port?: number; device?: string;[k: string]: any; } = {}) {
  return withApp(port, async (cdp) => ({ ...(await checkOn(cdp, o)), app: await appInfo(cdp) }), { device });
}

/**
 * Callbacks handed to a worklet stay with the worklet runtime until it collects
 * garbage, so native code's table of callbacks grows by one per visit. The leak
 * check already says so (heldByWorklets); a growth item made only of those same
 * callbacks is listed apart, not as growth to fix (docs/41 §2).
 * @param g growth result
 */
export function workletHeldApart(g: any, wk: Array<{ file: string; line: number|null; }>) {
  if (!wk.length || !g.grows?.length) return g;
  const ours = (f: string) => f === '?' || f.startsWith('@leaktrail/runtime:');
  const isWk = (x: any) => {
    const fns = (x.fns || []).filter((f: string) => !ours(f));
    return x.holder === 'native code (timers, callbacks)' && fns.length > 0 && fns.every((f: string) => wk.some((w) => w.line != null && (f === `${w.file}:${w.line}` || f.endsWith(`/${w.file}:${w.line}`))));
  };
  const apart = g.grows.filter(isWk);
  if (!apart.length) return g;
  return { ...g, grows: g.grows.filter((x: any) => !isWk(x)), workletHeld: apart };
}

/**
 * Allocation stacks (F16, docs/41): Hermes records the call stack of every object
 * made from now on, until stopStacks or until this debugger connection closes.
 * It slows allocation in the app (measured 2–6× on an allocation-heavy loop), so
 * it is opt-in (`--stacks`). Objects made before it started have no stack.
 */
export async function startStacks(cdp: Cdp) {
  await cdp.send('HeapProfiler.startTrackingHeapObjects', { trackAllocations: true });
}
export async function stopStacks(cdp: Cdp) {
  await cdp.send('HeapProfiler.stopTrackingHeapObjects', { reportProgress: false }).catch(() => {});
}

/** Same as check, on a connection that already has the runtime. */
export async function checkOn(cdp: Cdp, { flow = null, visits, settleMs = 3000, root = process.cwd(), keepSnapshot = null, native = true, keepDump = null, cache = null, onPause = null, growthCheck = true, udid = null, nativeHeap = true, iosClasses = false, stacks = false, toast = false }: { flow?: any; visits?: number; settleMs?: number; root?: string; keepSnapshot?: string|null; native?: boolean; keepDump?: string|null; cache?: any; onPause?: ((p: PauseInfo) => void)|null; growthCheck?: boolean; udid?: string|null; nativeHeap?: boolean; iosClasses?: boolean; stacks?: boolean; toast?: boolean; } = {}) {
  const r = path.resolve(root);
  // a flow drives the app here, so its visits can be recorded from the start
  const own = stacks && !!flow;
  if (own) await startStacks(cdp);
  // without a flow the caller drove the app (an E2E run): visits only if told
  let v = Number(visits) || 1;
  let grow: any = null;
  let mem: any = null;
  let nh: any = null;
  let nhState: any = null;
  if (flow) {
    v = Number(visits || flow.visits || 3);
    await cdp.evaluate('__leaktrail__.proof()');
    for (const s of flow.setup || []) await step(cdp, s);
    await cdp.evaluate('__leaktrail__.reset()');
    // growth (docs/31): with 3+ visits, a first snapshot after visit 1 and the
    // heap after GC and the app's whole memory after every visit
    const g = growthCheck && v >= 3;
    const reader = g ? memoryReader(cdp.target, { udid, serial: cache?.serial }) : null;
    const heap = [], samples = [];
    for (let i = 0; i < v; i++) {
      for (const s of flow.visit) await step(cdp, s);
      if (!g) continue;
      const after = await afterVisit(cdp, reader);
      heap.push(after.heap);
      if (after.sample) samples.push(after.sample);
      if (i === 0) {
        grow = { base: growthBaseline(await takeSnapshot(cdp), { heapBytes: after.heap }), steps: v - 1, heap };
        // who keeps native memory (docs/32): Android debug builds record native allocations over the remaining visits
        if (nativeHeap) nhState = await nativeHeapStart(cdp.target, { serial: cache?.serial, udid, iosClasses }).catch((e) => { nh = { skipped: e.message }; return null; });
      }
    }
    if (nhState) nh = await nativeHeapStop(nhState, { visits: v - 1, root: r }).catch((e) => ({ skipped: e.message }));
    if (reader && samples.length >= 3) mem = memorySummary(reader, samples, flow.name || 'flow');
  }
  // Android debug builds: native views from a heap dump (null elsewhere). It
  // starts right after the JS snapshot and runs while the snapshot is analyzed.
  // (Started together with the snapshot it saves ~0.5 s, but ART's dump stops
  // the JS thread too: one 3 s pause instead of two 1.4 s ones. Measured 12-15.)
  let nativeP: Promise<any>|null = null;
  const t0 = performance.now();
  if (cache?.warm) await cache.warm;
  const report = await proveAndAnalyze(cdp, { visits: v, maxSettle: settleMs, root: r, keepSnapshot, cache, onPause, grow, afterSnapshot: native ? () => { nativeP = androidNative(cdp, { keepDump, cache }).catch(() => null); } : null });
  if (own) await stopStacks(cdp);
  report.flow = { name: flow ? flow.name || 'flow' : 'check', visits: v, visitsKnown: !!(flow || Number(visits)) };
  if (stacks) report.stacks = { recorded: report.leaks.filter((l: any) => l.stack).length, of: report.leaks.length, since: own ? 'the first visit' : 'leaktrail attached' };
  if (mem) report.memory = mem;
  if (nh) report.nativeHeap = nh;
  if (native) report.native = await (nativeP || androidNative(cdp, { keepDump, cache }).catch(() => null));
  report.stats.totalMs = Math.round(performance.now() - t0);
  const config = loadConfig(r);
  applyIgnore(report, config);
  report.configFile = fs.existsSync(config.file) ? config.file : null;
  // in-app notice (--toast): after ignore rules, so ignored leaks do not show
  if (toast && report.leaks.length) report.toast = await showToast(cdp, report.leaks, { udid });
  return report;
}

// after one visit: the JS heap after a full GC, and the whole app's memory (no GC there)
async function afterVisit(cdp: Cdp, reader: MemReader|null) {
  await cdp.send('HeapProfiler.collectGarbage');
  const heap = await cdp.evaluate(HEAP_JS).catch(() => null);
  const sample = reader ? await reader.sample().catch(() => null) : null;
  if (sample && heap) sample.jsKB = Math.round(heap / 1024);
  return { heap, sample };
}
const HEAP_JS = '(() => { try { return HermesInternal.getInstrumentedStats().js_allocatedBytes; } catch (e) { return null; } })()';

/** The app's whole memory over the visits: per-visit change of each kind, and whether it went up every time. */
function memorySummary(reader: MemReader, samples: MemSample[], screen: string) {
  const first = samples[0], last = samples[samples.length - 1], n = samples.length - 1;
  const per: Record<string,number> = {};
  for (const k of (['totalKB', 'nativeKB', 'graphicsKB', 'bitmapsKB', 'javaKB', 'jsKB'] as const)) if (first[k] != null && last[k] != null) per[k] = Math.round((last[k] - first[k]) / n);
  const grows = memTrend(samples, samples.map((x) => ({ at: x.at, screen })), { minVisits: Math.min(4, samples.length), withinMs: 1 });
  return { platform: reader.platform, source: reader.source, visits: samples.length, samples, perVisitKB: per, grows };
}

/**
 * Growth check driven by a person or an agent (docs/31 §1): start() takes the
 * first snapshot now; check() takes the second after the screen was opened and
 * closed again a few times, and says what grew per visit. Both pause the app
 * for one heap snapshot. The app must not reload in between (object ids start over).
 */
export async function growthStart(cdp: Cdp, { udid = null, cache = null, nativeHeap = true, iosClasses = false }: { udid?: string|null; cache?: any; nativeHeap?: boolean; iosClasses?: boolean; } = {}) {
  const token = `g${Date.now().toString(36)}`;
  await cdp.evaluate(`globalThis.__leaktrail_growth__ = ${JSON.stringify(token)}, 1`);
  await cdp.send('Runtime.discardConsoleEntries').catch(() => {});
  const reader = memoryReader(cdp.target, { udid, serial: cache?.serial });
  const first = await afterVisit(cdp, null);
  await cdp.send('HeapProfiler.collectGarbage');
  const t0 = Date.now();
  const snap = await takeSnapshot(cdp);
  const snapshotMs = Date.now() - t0;
  // the app's memory after the snapshot was sent (sending it costs the app memory
  // for a while too; the second reading is also taken after a snapshot... and visits)
  await sleep(500);
  const sample = reader ? await reader.sample().catch(() => null) : null;
  if (sample && first.heap) sample.jsKB = Math.round(first.heap / 1024);
  // Android debug builds: record native allocations until check() (docs/32)
  let nh: any = null;
  let nhSkipped: string|null = null;
  if (nativeHeap) nh = await nativeHeapStart(cdp.target, { serial: cache?.serial, udid, iosClasses }).catch((e) => { nhSkipped = e.message; return null; });
  return { token, reader, base: growthBaseline(snap, { heapBytes: first.heap }), heap: [first.heap], samples: sample ? [sample] : [], startedAt: Date.now(), snapshotMs, nativeHeap: nh, nativeHeapSkipped: nhSkipped };
}

export async function growthCheck(cdp: Cdp, state: Awaited<ReturnType<typeof growthStart>>, { visits = null, cache = null, root = process.cwd() }: { visits?: number|null; cache?: any; root?: string; } = {}) {
  const same = await cdp.evaluate('globalThis.__leaktrail_growth__').catch(() => null);
  if (same !== state.token) { if (state.nativeHeap) nativeHeapAbort(state.nativeHeap); throw Object.assign(new Error('the app reloaded since the growth check started (object ids start over): start it again'), { code: 'RELOADED' }); }
  await cdp.send('Runtime.discardConsoleEntries').catch(() => {});
  const after = await afterVisit(cdp, state.reader);
  await cdp.send('HeapProfiler.collectGarbage');
  const snap = await takeSnapshot(cdp);
  const bundle = await appBundle(cdp);
  const scripts = await mapsFor(bundle, cache);
  const steps = Math.max(1, Number(visits) || 1);
  const heap = [...state.heap, after.heap];
  const g = (await analyzeOff({ snapshot: snap, scripts, toolScriptIds: bundle.toolScriptIds, grow: { base: state.base, steps, heap } })).grown;
  g.heapGrowthPerVisit = heap[0] != null && after.heap != null ? Math.round((after.heap - heap[0]) / steps) : null;
  const samples = after.sample ? [...state.samples, after.sample] : state.samples;
  let memory: any = null;
  if (state.reader && samples.length === 2) {
    const per: Record<string,number> = {};
    for (const k of (['totalKB', 'nativeKB', 'graphicsKB', 'bitmapsKB', 'javaKB', 'jsKB'] as const)) if (samples[0][k] != null && samples[1][k] != null) per[k] = Math.round((samples[1][k] - samples[0][k]) / steps);
    memory = { platform: state.reader.platform, source: state.reader.source, visits: steps, samples, perVisitKB: per, grows: [], rough: true };
  }
  const nativeHeap: any = state.nativeHeap ? await nativeHeapStop(state.nativeHeap, { visits: steps, root }).catch((e) => ({ skipped: e.message })) : state.nativeHeapSkipped ? { skipped: state.nativeHeapSkipped } : null;
  return { growth: g, memory, nativeHeap, visits: steps, visitsGiven: !!Number(visits) };
}

/** Native layer report (iOS simulator dylib), when the app was launched with it. */
export async function nativeFor(target: MetroTarget, udid?: string|null) {
  if (isAndroidTarget(target)) return null; // Android native layer: docs/19 (debug builds, heap dump)
  try {
    const u = simulatorFor(target, udid);
    if (!u) return null; // a physical iPhone, or the simulator could not be told apart
    const n = await import('./native-ios.ts');
    return n.readNative({ udid: u, bundle: (target.appId as string) });
  } catch {
    return null;
  }
}

/** Any instance: what watch mode has seen so far, after one GC (tens of ms of JS) once the app is idle, unless checkNow is false. */
export async function status({ port = 8081, udid, device, checkNow = true }: { port?: number; udid?: string; device?: string; checkNow?: boolean; } = {}) {
  return withApp(
    port,
    async (cdp, how) => {
      // Check now: one GC and every closed component judged at once, instead of
      // waiting for three of the app's own GCs (an idle app may run none).
      // Only while nobody is using the app (waits up to 4 s for that); otherwise no GC.
      const w = checkNow && how !== 'injected' ? await waitQuiet(cdp) : null;
      const q = w && w.quiet ? await quickCheck(cdp) : null;
      if (!q) await cdp.evaluate('__leaktrail__.tick(), 1');
      const stats = await cdp.evaluate('__leaktrail__.stats()');
      const cost = await cdp.evaluate('__leaktrail__.selfCost()');
      const sum = (k: string) => stats.reduce((n: number, s: any) => n + (s[k] || 0), 0);
      const pick = (s: any) => ({ component: s.name, screen: s.screen, path: s.path, unmounted: s.unmounted, stillReceivingSetState: s.active, aliveAfterGC: s.suspect });
      return {
        app: await appInfo(cdp),
        runtime: how === 'injected' ? 'injected now (watching starts from here)' : 'already watching',
        checkNow: q ? { ranGC: true, jsBlockedMs: q.pause ? q.pause.maxBlockMs : null, waitedForIdleMs: w ? w.waitedMs : 0 } : { ranGC: false, reason: !checkNow ? 'checkNow:false' : how === 'injected' ? 'runtime injected just now' : `app stayed in use for ${((w ? w.waitedMs : 0) / 1000).toFixed(1)} s (JS busy), so no GC was forced` },
        unmounted: sum('unmounted'),
        collected: sum('collected'),
        suspects: stats.filter((s: any) => s.active > 0 || s.suspect > 0).map(pick),
        keptByDevTools: sum('devtools'),
        native: await nativeFor(cdp.target, udid),
        work: await workOn(cdp).catch(() => null),
        cost: { unmountMsTotal: cost.unmountMsTotal, backgroundMsTotal: +(cost.flushMsTotal + cost.tickMsTotal).toFixed(1), maxSliceMs: Math.max(cost.flushMaxSliceMs, cost.tickMaxSliceMs), forcedGCs: cost.forcedGCs },
      };
    },
    { idle: true, device: device || udid },
  );
}

// Expo's Metro writes sources as `/[metro-project]/App.tsx` in some bundles (seen on
// Android). Metro's /status names the project root in a header: put it back so
// file:line, ignore ids and source lookups match the iOS form.
export async function loadSourceMap(mapUrl: string) {
  const text = await (await fetch(mapUrl)).text();
  if (!text.includes('[metro-project]') && !text.includes('[metro-watchFolders]')) return text;
  const res = await fetch(new URL('/status', mapUrl)).catch(() => null);
  const projectRoot = res?.headers.get('x-react-native-project-root');
  if (!projectRoot) return text;
  const m = JSON.parse(text);
  const all: string[] = [];
  // a source map, or an index map with sections (JSON: loose)
  const walk = (x: any) => {
    if (Array.isArray(x.sources)) all.push(...x.sources.filter((f: unknown) => typeof f === 'string'));
    if (Array.isArray(x.sections)) x.sections.forEach((sec: any) => sec.map && walk(sec.map));
  };
  walk(m);
  const folders = watchFolders(projectRoot, all);
  const fixOne = (f: string) => {
    let r = f.replace(/^\/?\[metro-project\]/, projectRoot);
    const w = r.match(/^\/?\[metro-watchFolders\]\/(\d+)\/(.*)$/);
    if (w && folders.has(w[1])) r = path.join((folders.get(w[1]) as string), w[2]);
    return r;
  };
  const fix = (x: any) => {
    if (Array.isArray(x.sources)) x.sources = x.sources.map((f: unknown) => (typeof f === 'string' ? fixOne(f) : f));
    if (Array.isArray(x.sections)) x.sections.forEach((sec: any) => sec.map && fix(sec.map));
  };
  fix(m);
  return JSON.stringify(m);
}

/**
 * Metro writes files outside the project as `[metro-watchFolders]/N/rel` and does
 * not say what folder N is. Find it: the folder (the workspace root or one of its
 * packages) where the files listed under N exist.
 */
function watchFolders(projectRoot: string, sources: string[]) {
  const byN: Map<string,string[]> = new Map();
  for (const f of sources) {
    const w = f.match(/^\/?\[metro-watchFolders\]\/(\d+)\/(.*)$/);
    if (!w) continue;
    const list = ((byN.get(w[1]) || byN.set(w[1], []).get(w[1])) as string[]);
    if (list.length < 40) list.push(w[2]);
  }
  const out: Map<string,string> = new Map();
  if (!byN.size) return out;
  // workspace root: nearest folder above the project with a workspace file
  let ws: string|null = null;
  for (let d = path.dirname(projectRoot), i = 0; i < 6 && d !== path.dirname(d); d = path.dirname(d), i++) {
    if (['pnpm-workspace.yaml', 'lerna.json', 'yarn.lock', 'pnpm-lock.yaml', 'package-lock.json', 'bun.lockb'].some((x) => fs.existsSync(path.join(d, x)))) { ws = d; break; }
  }
  const cands = new Set([projectRoot]);
  for (let d = path.dirname(projectRoot), i = 0; i < 3; d = path.dirname(d), i++) cands.add(d);
  if (ws) {
    cands.add(ws);
    for (const sub of ['packages', 'apps', 'libs', 'modules']) {
      const dir = path.join(ws, sub);
      if (!fs.existsSync(dir)) continue;
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (e.isDirectory()) cands.add(path.join(dir, e.name));
    }
    const nm = path.join(ws, 'node_modules');
    if (fs.existsSync(nm)) cands.add(nm);
  }
  for (const [n, rels] of byN) {
    let best = (null as string | null), bestHit = 0;
    for (const c of cands) {
      const hit = rels.filter((r) => fs.existsSync(path.join(c, r))).length;
      if (hit > bestHit) { best = c; bestHit = hit; }
    }
    if (best && bestHit >= Math.ceil(rels.length * 0.9)) out.set(n, best);
  }
  return out;
}
