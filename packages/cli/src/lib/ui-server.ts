// `leaktrail ui`: the live dashboard (PRD F10). A local web page; nothing is
// installed in the app. The server holds one debugger connection, turns on the
// runtime's live mode (events are pushed through a CDP binding) and streams
// them to the page with server-sent events. Re-attaches after app reloads.
//
// `leaktrail e2e` runs the same server (e2e: true): one connection serves both
// the dashboard and the runner's checks, so the page shows the run live. In
// that mode auto check is off (no GC during the run), the runtime is put back
// within 0.4 s after the runner relaunches the app, and headless: true (--no-ui)
// skips the page, live mode and the 3 s polling.
import http from 'node:http';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { connect } from './cdp.ts';
import { ensureRuntime } from './inject.ts';
import { checkOn, nativeFor, quickCheck, warmConfirm, growthStart, growthCheck, startStacks } from './core.ts';
import { memoryReader, memTrend } from './memory.ts';
import { nativeHeapAbort } from './native-heap.ts';
import { nativeRows } from './format.ts';
import { appInfo, rnTargets } from './device.ts';
import { workOn } from './work.ts';
import { loadConfig, addIgnore } from './config.ts';
import { asError } from './errors.ts';
import { PAGE_HTML, pkgUrl, readPageScript } from './paths.ts';

import { htmlReport } from './html-report.ts';
import type { Cdp, CloseInfo } from './cdp.ts';
import type { DevId, MemSample, MetroTarget, ServeUiOpts, ServerMsg, UiServer } from './types.ts';
import type { AddressInfo } from 'node:net';
const VERSION = JSON.parse(fs.readFileSync(pkgUrl('package.json'), 'utf8')).version;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export type AppState = { state: string, msg?: string, title?: string, device?: string, how?: string, info?: any };
/** A message for the page and the terminal (every type: types.ts). */
export type Msg = ServerMsg;
/** A screen close, for memory trends and growth checks. */
export type Close = { at: number, screen: string };

/** The default browser, on macOS, Windows and Linux (no-op without one). */
export function openBrowser(url: string) {
  const [cmd, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]] : ['xdg-open', [url]];
  try { execFile(cmd, args, { windowsHide: true }, () => {}).on('error', () => {}); } catch {}
}

const screenOf = (path: string) => { const s = String(path).split(' > '); for (let i = s.length - 1; i >= 0; i--) if (/Screen$/.test(s[i])) return s[i]; return s[Math.max(0, s.length - 2)] || s[0]; };

export async function serveUi({ port = 8081, ports = null, uiPort = 4410, open = true, root = process.cwd(), udid, device, e2e = false, headless = false, say = null, quiet = false, iosClasses = false, stacks = false, toast = false }: ServeUiOpts = {}): Promise<UiServer> {
  const portList = ports && ports.length ? ports.map(Number) : [Number(port)];
  // Several apps (docs/33): the dashboard attaches to every development app on
  // the Metro ports it watches, one session each. An E2E run, --no-ui and a
  // chosen --device keep one session, as before.
  const multi = !e2e && !headless && !device && !udid;
  const listeners = new Set<(m: Msg) => void>(); // the terminal UI follows the same messages as the page
  const live = !headless;
  const t0 = Date.now();
  const at = () => +((Date.now() - t0) / 1000).toFixed(2);
  const log: Msg[] = []; // every message since start, replayed to a page that opens later
  const clients = new Set<http.ServerResponse>();
  let stopped = false;
  let auto = !e2e && process.env.LEAKTRAIL_AUTO_CHECK !== '0';
  const config = () => loadConfig(root);
  const hello = () => ({ type: 'hello', at: at(), port: portList[0], ports: portList, multi, root, ignore: config().ignore.length, ignoreList: config().ignore, auto, e2e });
  /** what a page opening now would receive: the replay a saved report (F15) is made of */
  const messages = () => [hello(), ...log];
  const push = (m: Msg) => {
    if (m.type === 'ev' || m.type === 'conn' || m.type === 'check' || m.type === 'quick' || m.type === 'reset' || m.type === 'e2e' || m.type === 'device' || m.type === 'ports' || m.type === 'mem' || m.type === 'memtrend' || (m.type === 'growth' && m.state !== 'running')) {
      log.push(m);
      if (log.length > 50000) log.splice(0, 10000);
    }
    const line = `data: ${JSON.stringify(m)}\n\n`;
    for (const c of clients) c.write(line);
    for (const f of listeners) try { f(m); } catch {}
  };
  const sessions: Map<string,ReturnType<typeof createSession>> = new Map();
  const byKey = new Map();
  let current: ReturnType<typeof createSession>|null = null; // the session the programmatic API (terminal, E2E) acts on

  const tagged = (id: DevId): (m: Msg) => void => (m) => push({ ...m, dev: id }); // outside createSession: its own push wraps this
  function createSession({ id, port, want }: { id: DevId; port: number; want?: string; }) {
    const dpush = tagged(id);
    const timers: NodeJS.Timeout[] = [];
    let firstReset = false;
    let app: AppState|null = null;
    let cdp: Cdp|null = null;
    let checking = false;
    let lastReport: any = null;
    let reattaching: Promise<void>|null = null;
    let workCache: Record<string,any> = {}; // per bundle: source map, timer places
    let lastWork: string|null = null;
    let confirmCache: Record<string,any> = {}; // per loaded bundle: source maps and script sources for Confirm
    // the debugger connection, for code that runs only while an app is attached
    const conn = () => { if (!cdp) throw new Error('no app connected'); return cdp; };
    const closes = ([] as Close[]), memSamples = ([] as MemSample[]); // screen closes and app memory readings (docs/31 §2)
    // Auto check: when the app has been quiet for IDLE_MS (no React commit and no
    // JS activity, so nobody is scrolling or touching) and components closed since
    // the last check are still unjudged, run Check now (one GC). The GC blocks only
    // the JS thread for tens of ms, at a moment when nothing is waiting on it.
    let lastAutoAt = 0;
    const IDLE_MS = 1000;
    // what auto check is doing, for the GUI: nothing waiting / waiting while the app is in use / idle
    let lastAuto: string|null = null;
    const autoState = (state: 'nothing'|'busy'|'idle', waiting: number) => {
      if (state === lastAuto) return;
      lastAuto = state;
      dpush({ type: 'autoState', at: at(), state, waiting });
    };

    // A JS reload keeps the debugger page (RN 0.88) but starts a new runtime:
    // the injected runtime and live mode are gone. Put them back.
    async function reattach(why: string) {
      if (reattaching) return reattaching;
      reattaching = (async () => {
        try {
          await sleep(300);
          // other debugger clients attaching also announce the context again:
          // only a runtime that is really gone means the app reloaded
          const c = conn();
          if (await c.evaluate('typeof __leaktrail__ === "object"').catch(() => false)) return;
          if (live) await c.send('Runtime.addBinding', { name: '__leaktrail_emit' }).catch(() => {});
          const how = await ensureRuntime(c, { idle: true });
          await prepare(c, how);
          workCache = {};
          confirmCache = {};
          lastWork = null;
          if (growthState) nativeHeapAbort(growthState.nativeHeap);
          growthState = null; // the first snapshot belonged to the old runtime
          push({ type: 'conn', at: at(), state: 'connected', port, app: app?.title, device: app?.device, runtime: how, reloaded: why, info: app?.info });
          warm();
        } catch {
        } finally {
          reattaching = null;
        }
      })();
      return reattaching;
    }
    // Confirm's warm-up (source maps, script text, hermesc): once per loaded
    // bundle, shortly after attaching, so pressing Confirm costs the snapshot only
    const warm = () => setTimeout(async () => {
      const c = cdp;
      if (process.env.LEAKTRAIL_NO_WARM || !c || !app || app.state !== 'connected' || !live) return;
      const cache = confirmCache, w = await warmConfirm(c, { root, cache });
      if (w && cache === confirmCache) push({ type: 'warm', at: at(), ...w });
    }, 1500).unref();
    // after injecting: live events for the page; for an E2E run also the test
    // instance (live repeating timers name the culprit of timer leaks), and on the
    // first attach a runtime left from before the run is cleared (judge only this run)
    async function prepare(c: Cdp, how: string) {
      if (live) await c.evaluate('__leaktrail__.live(true), 1');
      // F16: record where objects are made, for as long as this connection stays (Hermes stops when it closes)
      if (stacks) await startStacks(c);
      if (!e2e) return;
      await c.evaluate('__leaktrail__.proof(), 1');
      if (how !== 'injected' && !firstReset) {
        await c.evaluate('__leaktrail__.reset(), 1');
        push({ type: 'reset', at: at(), why: 'a runtime from before this run' });
      }
      firstReset = true;
    }

    // what this app sends, tagged with the session; screen closes are counted for memory trends and growth
    const push = (m: Msg) => {
      dpush(m);
      if (m.type === 'ev' && m.ev && m.ev.e === 'closed') {
        const it = m.ev.items && m.ev.items[0];
        const scr = it && (it.screen || screenOf(it.path));
        if (scr) { closes.push({ at: Date.now(), screen: scr }); if (closes.length > 5000) closes.splice(0, 1000); }
        // while a growth check runs: screens closed since its first snapshot (one check covers one screen)
        if (scr && growthState) dpush({ type: 'growth', at: at(), state: 'started', closes: growthClosed() });
      }
    };

    async function attachLoop() {
      while (!stopped && !gone) {
        let c: Cdp;
        try {
          c = cdp = await connect({ port, device: want });
        } catch (err) { const e = asError(err);
          // several apps on Metro and none chosen: say so (the page lists them) instead of guessing
          // (several apps: each session follows one app, so a missing one is just waiting)
          const state = !multi && (e.code === 'AMBIGUOUS' || e.code === 'NO_MATCH') ? 'choose' : 'waiting';
          if (!app || app.state !== state || app.msg !== e.message) {
            const choices = state === 'choose' && e.targets ? e.targets.map((t: MetroTarget) => ({ id: t.id, app: t.appId || t.title || 'app', device: t.deviceName || t.description || '' })) : undefined;
            push({ type: 'conn', at: at(), state, port, message: state === 'choose' ? e.message : undefined, choices, want: state === 'choose' ? want : undefined, code: state === 'choose' ? e.code : undefined });
            if (say && state === 'choose') say(e.message);
          }
          app = { state, msg: e.message };
          await sleep(e2e ? 400 : 2000); // E2E: the runtime should be in before the test opens the first screen
          continue;
        }
        const closed = new Promise<CloseInfo | null>((r) => c.onClose(r));
        // a reload while attaching can leave a call on the old page unanswered:
        // give up after 15 s and attach again (the injection itself waits up to 1.5 s)
        let stuck;
        const giveUp = new Promise<never>((_, j) => { stuck = setTimeout(() => j(new Error('attach timed out')), 15000); });
        try {
          const [how, info] = await Promise.race([giveUp, (async () => {
          await c.send('Runtime.enable');
          if (live) await c.send('Runtime.addBinding', { name: '__leaktrail_emit' });
          c.on((d) => {
            if (d.method === 'Runtime.executionContextCreated' && app && app.state === 'connected') reattach('app reloaded');
            if (d.method === 'Runtime.bindingCalled' && d.params.name === '__leaktrail_emit')
              for (const ev of JSON.parse(d.params.payload)) push({ type: 'ev', ev: { ...ev, at: +((ev.t - t0) / 1000).toFixed(2) } });
          });
          const how = await ensureRuntime(c, { idle: true });
          await prepare(c, how);
          workCache = {};
          confirmCache = {};
          lastWork = null;
          return [how, await appInfo(c).catch(() => null)];
          })()]);
          clearTimeout(stuck);
          app = { state: 'connected', title: c.target.title || 'app', device: c.target.deviceName || c.target.description || '', how, info };
          push({ type: 'conn', at: at(), state: 'connected', port, app: app.title, device: app.device, runtime: how, info });
          warm();
          if (say) say(`watching ${app.title}${app.device ? ` on ${app.device}` : ''}`);
        } catch (e) {
          clearTimeout(stuck);
          try { c.close(); } catch {}
          await sleep(e2e ? 400 : 1500);
          continue;
        }
        const info = await closed;
        app = { state: 'waiting' };
        if (stopped || gone) return;
        push({ type: 'conn', at: at(), state: 'reconnecting', port, reason: info && info.pageRemoved ? 'app reloaded or closed' : 'connection closed' });
        if (say) say('app closed or relaunched; waiting for it');
        await sleep(e2e ? 200 : 800);
      }
    }

    // The app's whole memory (docs/31 §2), every 10 s, read from outside the app
    // (dumpsys meminfo / footprint: the app is not paused, no GC). Whether it goes
    // up after every visit of a screen: memTrend over the screens' closes.
    let memReader: ReturnType<typeof memoryReader> = null;
    let memReaderFor: MetroTarget|null = null;
    let lastTrend = '';
    if (live && process.env.LEAKTRAIL_MEMORY !== '0') timers.push(setInterval(async () => {
      if (!app || app.state !== 'connected' || checking) return;
      try {
        const c = conn();
        if (memReaderFor !== c.target) { memReaderFor = c.target; memReader = memoryReader(c.target, { udid, serial: confirmCache.serial }); }
        if (!memReader) return;
        const sm = await memReader.sample();
        if (!sm) return;
        const js = await c.evaluate('(() => { try { return HermesInternal.getInstrumentedStats().js_allocatedBytes; } catch (e) { return null; } })()').catch(() => null);
        sm.jsAllocKB = js ? Math.round(js / 1024) : null; // without a GC: moves with garbage, not used for the trend
        memSamples.push(sm);
        if (memSamples.length > 2000) memSamples.splice(0, 500);
        push({ type: 'mem', at: at(), platform: memReader.platform, source: memReader.source, sample: sm });
        const tr = memTrend(memSamples, closes);
        const key = JSON.stringify(tr.map((x) => [x.screen, x.metric, x.visits]));
        if (key !== lastTrend) { lastTrend = key; push({ type: 'memtrend', at: at(), items: tr }); }
      } catch {}
    }, 10000));
    // growth check by hand (docs/31 §1): start → open and close a screen → check
    let growthState: Awaited<ReturnType<typeof growthStart>>|null = null;
    let growthCloses = 0;
    function growthClosed() {
      const counts = new Map();
      for (const c of closes.slice(growthCloses)) counts.set(c.screen, (counts.get(c.screen) || 0) + 1);
      return [...counts.entries()].sort((a, b) => b[1] - a[1]);
    }
    async function growthBegin() {
      if (!app || app.state !== 'connected') throw new Error('no app connected');
      if (checking) throw new Error('a check is already running');
      checking = true;
      try {
        const g = growthState = await growthStart(conn(), { udid, cache: confirmCache, iosClasses });
        growthCloses = closes.length;
        push({ type: 'growth', at: at(), state: 'started', snapshotMs: g.snapshotMs, closes: [], native: g.nativeHeap ? g.nativeHeap.platform : null, nativeSkipped: g.nativeHeapSkipped || null });
        return { started: true };
      } finally { checking = false; }
    }
    async function growthEnd(visits?: number|null) {
      const g = growthState;
      if (!g) throw new Error('start the growth check first');
      if (!app || app.state !== 'connected') throw new Error('no app connected');
      if (checking) throw new Error('a check is already running');
      // visits: given, or the screen closed most often since the start
      const counts = new Map();
      for (const c of closes.slice(growthCloses)) counts.set(c.screen, (counts.get(c.screen) || 0) + 1);
      const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] || null;
      // screens with no component leaktrail follows send no close: then the count must be given
      if (!Number(visits) && !top) throw new Error('How many times did you open and close the screen? Enter it in Visits (leaktrail saw no screen close to count)');
      const v = Number(visits) || (top ? top[1] : 0);
      checking = true;
      push({ type: 'growth', at: at(), state: 'running' });
      try {
        const r: Awaited<ReturnType<typeof growthCheck>>&{ screen?: string|null; device?: string; native?: ReturnType<typeof nativeRows>; } = await growthCheck(conn(), g, { visits: v, cache: confirmCache, root });
        // the screen: the one closed most often, unless the count was given and does not match it
        r.screen = top && (!Number(visits) || top[1] === Number(visits)) ? top[0] : null;
        r.visits = v; r.device = (app.info && app.info.device) || app.device || ''; r.native = nativeRows(r.nativeHeap);
        growthState = null;
        push({ type: 'growth', at: at(), state: 'done', report: r });
        return r;
      } catch (err) { const e = asError(err);
        push({ type: 'growth', at: at(), state: 'error', error: e.message });
        if (e.code === 'RELOADED') growthState = null;
        throw err;
      } finally { checking = false; }
    }
    // leaktrail's own cost in the app, every 3 s (cheap: reads counters)
    if (live) timers.push(setInterval(async () => {
      if (!app || app.state !== 'connected' || checking) return;
      try {
        const cd = conn();
        const c = await cd.evaluate('typeof __leaktrail__ === "object" ? __leaktrail__.selfCost() : null');
        if (c) push({ type: 'cost', at: at(), cost: c });
        else reattach('app reloaded'); // runtime gone: missed the context event
        const n = await nativeFor(cd.target, udid);
        if (n) push({ type: 'native', at: at(), native: n });
        if (c) {
          const w = await workOn(cd, { root, cache: workCache });
          const key = w && JSON.stringify([w.screens.map((x) => [x.screen, x.updates]), w.timers.map((t) => [t.file, t.line, t.running]), w.intervalsRunning]);
          if (w && key !== lastWork) push({ type: 'work', at: at(), work: w });
          lastWork = key;
        }
      } catch {}
    }, 3000));

    if (live) timers.push(setInterval(async () => {
      if (!auto || !app || app.state !== 'connected' || checking || Date.now() - lastAutoAt < 2000) return;
      let mine = false;
      try {
        const i = await conn().evaluate('__leaktrail__.idle ? __leaktrail__.idle() : null');
        if (!i) return;
        // quietMs: no React commit and no JS activity (scrolling, touches, timers
        // that allocate). An older runtime has no quietMs: fall back to commits.
        const quiet = i.quietMs ?? i.sinceCommitMs;
        autoState(i.waiting === 0 ? 'nothing' : quiet < IDLE_MS ? 'busy' : 'idle', i.waiting);
        if (i.waiting === 0 || quiet < IDLE_MS || checking) return;
        checking = mine = true;
        lastAutoAt = Date.now();
        const q = await quickCheck(conn());
        push({ type: 'quick', at: at(), auto: true, ...q });
      } catch {
      } finally {
        if (mine) checking = false;
      }
    }, 500));

    // Confirm (heap snapshot; pauses the app 1-2 s, measured in the report).
    // From the page, or from an E2E test (name, visits). Waits for a running check.
    async function confirm({ name, ...opts }: { name?: string; visits?: number;[k: string]: any; } = {}) {
      while (checking) await sleep(100);
      checking = true;
      const id = Date.now();
      push({ type: 'check', at: at(), id, state: 'running', name });
      try {
        lastReport = await checkOn(conn(), { root, cache: confirmCache, udid, ...(stacks ? { stacks } : {}), ...(toast ? { toast } : {}), onPause: (p) => push({ type: 'check', at: at(), id, state: 'running', name, pause: p }), ...opts });
        if (!lastReport.app && app && app.info) lastReport.app = app.info;
        push({ type: 'check', at: at(), id, state: 'done', name, report: lastReport });
        if (lastReport.native) push({ type: 'native', at: at(), native: lastReport.native });
        return lastReport;
      } catch (err) { const e = asError(err);
        push({ type: 'check', at: at(), id, state: 'error', name, error: e.message });
        throw err;
      } finally {
        checking = false;
      }
    }
    // Check now: one full GC, then every closed component is judged
    async function quick() {
      if (!app || app.state !== 'connected') throw new Error('no app connected');
      if (checking) throw new Error('a check is already running');
      checking = true;
      try {
        const q = await quickCheck(conn());
        push({ type: 'quick', at: at(), ...q });
        return q;
      } finally {
        checking = false;
      }
    }
    // start of a test that keeps the app from the previous one: forget what closed before
    async function reset(why = 'reset') {
      await conn().evaluate('__leaktrail__.reset(), 1');
      push({ type: 'reset', at: at(), why });
    }
    let gone = false;
    for (const t of timers) t.unref?.();
    const loop = attachLoop();
    return {
      id, port,
      connected: () => !!app && app.state === 'connected' && !reattaching,
      state: () => (app ? app.state : 'waiting'),
      target: () => (cdp ? cdp.target : null),
      info: () => (app && app.info) || null,
      confirm, quick, growthStart: growthBegin, growthCheck: growthEnd, reset,
      choose: (x: string) => { want = x; },
      busy: () => checking,
      app: () => (app && app.state === 'connected' ? app.info || { appId: app.title, device: app.device } : null),
      resetAutoState: () => { lastAuto = null; },
      async stop() {
        gone = true;
        for (const t of timers) clearInterval(t);
        if (growthState) await nativeHeapAbort(growthState.nativeHeap);
        try { cdp && cdp.close(); } catch {}
        await Promise.race([loop, sleep(500)]);
      },
    };
  }

  let nextId = 1;
  function addSession(o: { port: number; key?: string; want?: string; }) {
    const id = `d${nextId++}`;
    const s = createSession({ id, ...o });
    sessions.set(id, s);
    if (o.key) byKey.set(o.key, s);
    push({ type: 'device', at: at(), dev: id, port: o.port });
    if (!current) current = s;
    return s;
  }
  // Every app on the watched Metro ports gets a session (an app keeps its
  // session across reloads: Metro's logical device id stays the same)
  async function discover() {
    let lastPorts = '';
    while (!stopped) {
      const ps = [];
      for (const p of portList) {
        let list: MetroTarget[]|null = null;
        try { list = await rnTargets({ port: p }); } catch {}
        ps.push({ port: p, up: !!list, apps: list ? list.length : 0 });
        for (const t of list || []) {
          const dev = (t.reactNative && t.reactNative.logicalDeviceId) || null;
          const key = `${p}|${dev || t.deviceName || t.id}|${t.appId || t.title}`;
          if (!byKey.has(key)) addSession({ port: p, key, want: dev || t.id });
        }
      }
      const k = JSON.stringify(ps);
      if (k !== lastPorts) { lastPorts = k; push({ type: 'ports', at: at(), ports: ps }); }
      // the API acts on a connected app when the one it had went away
      if (current && !current.connected()) { const c = [...sessions.values()].find((s) => s.connected()); if (c) current = c; }
      await sleep(2000);
    }
  }
  const pick = (dev?: DevId|null) => (dev ? sessions.get(dev) : current) || null;
  const need = (dev?: DevId|null) => { const s = pick(dev); if (!s) throw new Error(dev ? `no device ${dev}` : 'no app connected'); return s; };

  // the request's JSON body ({} when there is none or it does not parse)
  const body = (req: http.IncomingMessage): Promise<any> => new Promise((r) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { try { r(JSON.parse(b || '{}')); } catch { r({}); } }); });
  const json = (res: http.ServerResponse, code: number, o: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };

  const server = http.createServer(async (req, res) => {
    // Only this machine's own names (a DNS-rebound name is refused), and from a
    // browser only this page: another site's POST needs no preflight, so it would
    // reach the API. Clients that are not browsers send no Origin.
    const own = (h: string|undefined) => !!h && /^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(h) && h.endsWith(`:${(server.address() as AddressInfo).port}`);
    const origin = req.headers.origin;
    if (!own(req.headers.host) || (origin !== undefined && !(origin.startsWith('http://') && own(origin.slice(7))))) {
      res.writeHead(403);
      return res.end();
    }
    const u = new URL(req.url || '/', 'http://x');
    const dev = u.searchParams.get('dev') || null; // which app (several: docs/33); none = the current one
    if (req.method === 'GET' && u.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      return res.end(fs.readFileSync(PAGE_HTML));
    }
    // which Metro this dashboard watches (the Expo DevTools plugin reuses a running one, F18)
    if (req.method === 'GET' && u.pathname === '/api/info') return json(res, 200, { leaktrail: VERSION, metroPorts: ports || [port] });
    // F15: this session as one HTML file (the same page, replaying what it was sent)
    if (req.method === 'GET' && u.pathname === '/report.html') {
      const name = `leaktrail-report-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.html`;
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...(u.searchParams.has('download') ? { 'content-disposition': `attachment; filename="${name}"` } : {}) });
      return res.end(htmlReport(messages(), { version: VERSION }));
    }
    if (req.method === 'GET' && u.pathname === '/app.js') {
      // a checkout that was not built has no dist/ui/app.js: say so instead of leaving the request open
      let js: string;
      try { js = readPageScript(); } catch (err) { res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }); return res.end(asError(err).message); }
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
      return res.end(js);
    }
    if (req.method === 'GET' && u.pathname === '/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      // retry: a tab left open reconnects within 0.5 s when leaktrail starts again
      res.write(`retry: 500\ndata: ${JSON.stringify(hello())}\n\n`);
      for (const m of log) res.write(`data: ${JSON.stringify(m)}\n\n`);
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }
    const s = pick(dev);
    // an id the server never gave out says so; a known app that is not attached right now says that
    const missing = dev && !s ? `no device ${dev}` : 'no app connected';
    // Confirm: heap snapshot of this app (pauses it 1-2 s; measured in the report). Only on request.
    if (req.method === 'POST' && u.pathname === '/api/check') {
      if (!s || !s.connected()) return json(res, 409, { error: missing });
      if (s.busy()) return json(res, 409, { error: 'a check is already running' });
      json(res, 202, {});
      await s.confirm().catch(() => {});
      return;
    }
    // Check now: one full GC over the debugger (the app pauses for it, tens of
    // ms), then every closed component is judged at once. Only on request.
    if (req.method === 'POST' && u.pathname === '/api/quick') {
      if (!s || !s.connected()) return json(res, 409, { error: missing });
      if (s.busy()) return json(res, 409, { error: 'a check is already running' });
      try {
        return json(res, 200, await s.quick());
      } catch (err) { const e = asError(err);
        return json(res, 500, { error: e.message });
      }
    }
    if (req.method === 'POST' && (u.pathname === '/api/growth/start' || u.pathname === '/api/growth/check')) {
      try {
        if (!s) throw new Error(missing);
        return json(res, 200, u.pathname.endsWith('start') ? await s.growthStart() : await s.growthCheck((await body(req)).visits));
      } catch (err) { const e = asError(err);
        return json(res, 409, { error: e.message });
      }
    }
    // auto check: for every app (each checks only when it is idle itself)
    if (req.method === 'POST' && u.pathname === '/api/auto') {
      auto = !!(await body(req)).on;
      for (const x of sessions.values()) x.resetAutoState();
      push({ type: 'auto', at: at(), on: auto });
      return json(res, 200, { on: auto });
    }
    if (req.method === 'POST' && u.pathname === '/api/ignore') {
      const b = await body(req);
      try {
        const r = addIgnore(config(), { signature: b.signature, reason: b.reason });
        push({ type: 'ignored', at: at(), signature: b.signature, reason: b.reason, count: r.ignore.length, list: r.ignore });
        return json(res, 200, { file: r.file });
      } catch (err) { const e = asError(err);
        return json(res, 400, { error: e.message });
      }
    }
    res.writeHead(u.pathname === '/favicon.ico' ? 204 : 404);
    res.end();
  });

  let url: string|null = null;
  if (!headless) {
    await new Promise((r, j) => server.once('error', j).listen(uiPort, '127.0.0.1', () => r(null)));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    if (!e2e && !quiet) console.log(`leaktrail ui — ${url}  (apps on Metro :${portList.join(', :')}; Ctrl+C to stop)`);
    // a dashboard tab left open from the last run reconnects by itself (it
    // reloads on a new server): open a new tab only if none comes back
    if (open) setTimeout(() => clients.size || openBrowser(String(url)), e2e ? 3500 : 1200).unref();
  }
  const finder = multi ? discover() : (addSession({ port: portList[0], want: device || udid }), null);
  return {
    url,
    multi,
    ports: portList,
    // the programmatic API (terminal, E2E) acts on the current app; select() changes it
    connected: () => !!current && current.connected(),
    target: () => (current ? current.target() : null),
    confirm: (o) => need(o && o.dev).confirm(o),
    quick: (dev) => need(dev).quick(),
    growthStart: (dev) => need(dev).growthStart(),
    growthCheck: (visits, dev) => need(dev).growthCheck(visits),
    reset: (why) => need().reset(why),
    on: (f) => { listeners.add(f); return () => listeners.delete(f); },
    openDashboard: () => url && openBrowser(url),
    // pick one of several apps on this Metro (single-session mode; connects on the next try, within 2 s)
    choose: (id) => { if (current) current.choose(id); },
    /** every app leaktrail attached to: [{ dev, port, state, info }] */
    devices: () => [...sessions.values()].map((x) => ({ dev: x.id, port: x.port, state: x.state(), info: x.info() })),
    select: (dev) => { const x = sessions.get(dev); if (x) current = x; return !!x; },
    selected: () => (current ? current.id : null),
    busy: () => !!current && current.busy(),
    app: () => (current ? current.app() : null),
    push: (m) => push(({ at: at(), ...m } as Msg)),
    /** this session as one HTML file (F15) */
    html: () => htmlReport(messages(), { version: VERSION }),
    async close() {
      stopped = true;
      push({ type: 'bye', at: at() }); // the page keeps its results instead of reconnecting
      for (const c of clients) c.end();
      server.close();
      server.closeAllConnections(); // keep-alive sockets would let the page load again and keep this process alive
      await Promise.all([...sessions.values()].map((x) => x.stop()));
      if (finder) await Promise.race([finder, sleep(500)]);
    },
  };
}
