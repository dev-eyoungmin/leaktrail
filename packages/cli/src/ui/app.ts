// The dashboard page's script: built to dist/ui/app.js (src/ui/tsconfig.json), which ui/index.html
// loads as a classic script and the dashboard server serves as /app.js.
//
// Types only: messages come from the server (lib/types.ts), reports from lib/format.ts. They are
// `import('…')` aliases, not top-level imports: an import would make this file a module, and the
// page loads it as a classic script.
type ServerMsg = import('../lib/types.ts').ServerMsg;
type RuntimeEv = import('../lib/types.ts').RuntimeEv;
type AppInfo = import('../lib/types.ts').AppInfo;
type MemSample = import('../lib/types.ts').MemSample;
type GrowthReport = import('../lib/types.ts').GrowthReport;
type ConnState = import('../lib/types.ts').ConnState;
type DevId = import('../lib/types.ts').DevId;
type LeakReport = import('../lib/format.ts').Report;
type PathStep = import('../lib/format.ts').PathStep;
type NotLeak = import('../lib/format.ts').NotLeak;
type Growth = import('../lib/format.ts').Growth;
/** Native views on the iOS simulator (the dylib's JSON report, packages/native-ios); only what the page reads. */
type IosNative = { platform?: undefined, bundle: string, deleted: number, pooled: number, freed: number, graceS: number,
  suspects: Array<{ class: string, testID: string | null, nativeID: string | null, count: number, oldestS: number, hasSuperview: boolean }>,
  cost: { hookMsTotal: number, hookMaxFrameMs: number, scanMsTotal: number, scanMaxMs: number } };
/** Native views on Android, from the heap dump at Confirm (native-android.ts); skipped: why it did not run. */
type AndroidNative = { platform: 'android', app?: string, skipped?: string, viewsFromRN: number, liveInRN: number,
  suspects: Array<{ class: string, type: string, testID: string | null, component: string | null, holder: string | null, count: number, retainedBytes: number, imageBytes?: number }>,
  images?: { count: number, bytes: number, byKind: Record<string, { count: number, bytes: number }>,
    kept: Array<{ kind: string, holder: string | null, size: string, count: number, bytes: number, testID: string | null, component: string | null }>,
    oversized: Array<{ size: string, bytes: number, view: string, class: string, testID: string | null, component: string | null }> },
  dump: { bytes: number, pauseMs: number, ms: number, parseMs: number } };
/** A leak left out by leaktrail.config.json (config.ts applyIgnores). */
type IgnoredLeak = { id: string, signature: string, component: string, type: string, reason: string };
type IgnoreEntry = import('../lib/config.ts').IgnoreEntry;
type MemGrowth = import('../lib/memory.ts').MemGrowth;
/** A server message of one type. */
type Msg<T extends ServerMsg['type']> = Extract<ServerMsg, { type: T }>;
/** A leak as the page reads it (format.ts; culprit.heldBy: the library code that keeps it). */
type PageLeak = import('../lib/format.ts').Leak;
/** An element with the `html` setter defined on Element.prototype below (set only: reading it gives undefined). */
type El = HTMLElement & { html?: string };
const RED = '#d93a3f', PINK = '#f2a5a7', GREEN = '#1f8a4c', BLUE = '#1b6fe0';
/** Every id asked for is in index.html or in HTML this script writes (tip and pop are checked for null where they are made). */
const $ = (id: string) => (document.getElementById(id) as El);
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
const num = (n: unknown) => Number(n).toLocaleString('en-US');
/** A measured time in ms from the app: a finite number, else 0. */
const ms = (x: unknown) => { const n = Number(x); return Number.isFinite(n) ? n : 0; };
const kb = (b: number) => (b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : b >= 1024 ? (b / 1024).toFixed(1) + ' KB' : b + ' B');
const secs = (ms: number) => (ms >= 1000 ? (ms / 1000).toFixed(1) + ' s' : Math.round(ms) + ' ms');
const plural = (n: number, w: string) => `${num(n)} ${w}${n === 1 ? '' : 's'}`;
const base = (f: string|null|undefined) => String(f || '').split('/').pop();
const cmdShort = (c: string|null|undefined) => String(c || '').replace(/^\S*\/(\S+)/, '$1');
const screenOf = (path: string) => { const s = path.split(' > '); for (let i = s.length - 2; i >= 0; i--) if (/Screen$/.test(s[i])) return s[i]; return s[Math.max(0, s.length - 2)] || s[0]; };
const ICON = {
  live: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
  run: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5l5 3.5-5 3.5z"/>',
  timeline: '<path d="M6 4v16M6 7h12M6 12h9M6 17h11"/>',
  warn: '<path d="M12 3l9 16H3z"/><path d="M12 10v4M12 17h.01"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  box: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 10h16"/>',
  work: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  rules: '<path d="M5 12h14M5 6h14M5 18h9"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  gc: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  close: '<rect x="4" y="5" width="16" height="14" rx="3"/><path d="M10 10l4 4M14 10l-4 4"/>',
  relaunch: '<path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/>',
  reset: '<path d="M6 6l12 12M18 6L6 18"/>',
  play: '<path d="M8 5l11 7-11 7z"/>',
  plug: '<path d="M9 3v5M15 3v5M7 8h10v3a5 5 0 0 1-10 0zM12 16v5"/>',
  term: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M7 10l3 2-3 2M12 15h5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bars: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
};
// small "i" next to a title: hover or click shows the explanation (one at a time)
const tip = (text: string) => `<button class="q" type="button" aria-label="What is this?" data-tip="${esc(text)}"><svg class="i" viewBox="0 0 24 24" style="width:15px;height:15px"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1" stroke-width="2"/></svg></button>`;
const ic = (k: keyof typeof ICON, cls: string = '') => `<svg class="i ${cls}" viewBox="0 0 24 24">${ICON[k]}</svg>`;

// ---- state, built incrementally from the event stream ----
let T0 = Date.now(); // wall time of the server's t=0
// One state per app (several apps: docs/33). S is the selected app's state;
// while a message is handled, S is the state of the app it came from.
/** Server-wide state (hello, ports). */
type GlobalState = { hello: boolean, port: number, ports: number[], multi: boolean, portState: Msg<'ports'>['ports'] | null,
  ignoreN: number, ignores: IgnoreEntry[], auto: boolean | undefined, e2eMode: boolean };
/** One component path (P): its closes, frees and flags. */
type PathRec = { name: string | undefined, path: string, screen: string, order: number, n: number, active: number, suspect: number,
  freed: number, dt: number, flagAt: number | null, lastFlag: number, closes: Array<[number, number]>, frees: Array<[number, number]>,
  flags: Array<{ at: number, signal: string }>, signal?: string, signalBy?: string, dtAt?: number };
/** The connection: the last conn message, and since when the app is connected. */
type Conn = Partial<Omit<Msg<'conn'>, 'state'>> & { state: ConnState, since?: number };
/** Grows every visit: the growth messages merged. */
type GrowthState = { type?: 'growth', at?: number, dev?: DevId, state?: Msg<'growth'>['state'], closes?: Array<[string, number]>, snapshotMs?: number,
  native?: string | null, nativeSkipped?: string | null, error?: string, report?: GrowthReport | null };
/** One finished growth check in the list. */
type GrowthHist = GrowthReport & { at: number, snapshotMs?: number };
/** The E2E run: the e2e messages merged. */
type E2EState = { type?: 'e2e', at?: number, dev?: DevId, state: Msg<'e2e'>['state'], command?: string, code?: number | null, runnerCode?: number | null,
  checks?: number, failing?: number, name?: string, leaks?: number, againstBaseline?: boolean };
/** One Confirm (check messages with the same id). */
type CheckRec = { id: number, at: number, name?: string, state?: Msg<'check'>['state'], error?: string,
  pause?: import('../lib/core.ts').PauseInfo, end?: number, report?: LeakReport };
/** One GC: what was held before it and what it freed. */
type GcRec = { at: number, freed: number, heldBefore: number, forced: boolean };
/** The latest Confirm report, with when it came and the report as received. */
type PageReport = LeakReport & { at: number, __src: LeakReport };
/** One app's page state (newState). */
type PageState = {
  dev: DevId | null, port: number,
  mem: Array<{ at: number, s: MemSample }>, memTrend: MemGrowth[], memPlatform?: string,
  growth: GrowthState | null, gHist: GrowthHist[], gBusy: 'start' | 'check' | null, gVisits: string,
  e2e: E2EState | null, e2eChecks: Extract<Msg<'e2e'>, { state: 'checked' }>[], e2eLog: Msg<'e2e'>[],
  paths: Map<string, PathRec>, screens: Array<{ at: number, screen: string, n: number }>, gcs: GcRec[],
  quicks: Msg<'quick'>[], lastQuick?: Msg<'quick'>, quickRunning?: boolean, quickN?: number, quickBlocked?: number, quickMax?: number,
  checks: CheckRec[], check: Msg<'check'> | null, report: PageReport | null, lastPause?: number, snapshots: number,
  resetsList: Array<{ at: number, why: string }>, resets?: number, reloads: Array<{ at: number, why: string | undefined }>,
  attaches: Array<{ at: number, device: string | undefined }>,
  closes: number, freed: number, dt: number, order: number, series: number[][],
  conn: Conn, lastInfo?: AppInfo, cost: Msg<'cost'>['cost'] | null, native?: IosNative | AndroidNative, work?: Msg<'work'>['work'] | null,
  autoState?: Msg<'autoState'>['state'], pausedMs: number,
  showGc: boolean, showClose: boolean, tlHide: Record<string, boolean>,
  ignoreN: number, ignores: IgnoreEntry[], auto: boolean | undefined, e2eMode: boolean };
const G: GlobalState = { hello: false, port: 8081, ports: [8081], multi: false, portState: null, ignoreN: 0, ignores: [], auto: undefined, e2eMode: false };
const newState: (dev?: DevId|null,port?: number) => PageState = (dev = null, port = G.port): PageState => ({ dev, ...{ mem: [], memTrend: [], growth: null, gHist: [], gBusy: null, gVisits: '', e2e: null, e2eChecks: [], e2eLog: [], paths: new Map(), screens: [], gcs: [], quicks: [], checks: [], resetsList: [], attaches: [], closes: 0, freed: 0, dt: 0, order: 0, series: [], conn: { state: 'waiting' }, cost: null, check: null, report: null, ignoreN: 0, port: 8081, pausedMs: 0, showGc: true, showClose: true, tlHide: {} }, snapshots: 0, reloads: [], port, ignoreN: G.ignoreN, ignores: G.ignores, auto: G.auto, e2eMode: G.e2eMode });
const SS: Map<DevId,PageState> = new Map(); // dev → state
const S0 = newState(); // before any app shows up
// ?dev=d2 (links from the terminal name the app), else the last one picked in this tab
/** Set by a saved HTML report (lib/html-report.ts): nothing on the page can reach the app. */
const SAVED = ((window as any).__LT_SAVED__ as { at: number, version: string } | undefined);
let SEL = new URLSearchParams(location.search).get('dev') || sessionStorage.getItem('lt-dev') || null;
// the app asked for may arrive after others (the server replays d1 first): wait for it
const WANT = SEL;
if (location.search) { if (SEL) sessionStorage.setItem('lt-dev', SEL); history.replaceState(null, '', location.pathname + location.hash); }
const cur = (): PageState => SS.get((SEL as DevId)) || SS.values().next().value || S0;
let S = S0;
const allStates = () => (SS.size ? [...SS.values()] : [S0]);
const withS = <T>(st: PageState, fn: () => T): T => { const was = S; S = st; try { return fn(); } finally { S = was; } };
const many = () => SS.size > 1 || G.ports.length > 1;
const devQ = () => (S.dev ? `?dev=${encodeURIComponent(S.dev)}` : '');
function selectDev(id: DevId) { if (!SS.has(id)) return; SEL = id; sessionStorage.setItem('lt-dev', id); S = cur(); built = null; viewKey = ''; mark(); }
const clock = (at: number) => new Date(T0 + at * 1000).toTimeString().slice(0, 8);
const dateTime = (at: number) => new Date(T0 + at * 1000).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const now = () => (Date.now() - T0) / 1000;
const P = (name: string|undefined, path: string, screen: string|undefined): PathRec => { let p = S.paths.get(path); if (!p) S.paths.set(path, (p = { name, path, screen: screen || screenOf(path), order: S.order++, n: 0, active: 0, suspect: 0, freed: 0, dt: 0, flagAt: null, lastFlag: 0, closes: [], frees: [], flags: [] })); return p; };
const flagged = (p: PathRec) => Math.max(0, Math.min(p.n - p.freed - p.dt, Math.max(p.active, p.suspect)));
const held = () => Math.max(0, S.closes - S.freed); // never below 0, whatever an older runtime reports
const flaggedTotal = () => { let n = 0; for (const p of S.paths.values()) n += flagged(p); return n; };
function sample(at: number) {
  let open = 0, cleared = 0;
  for (const p of S.paths.values()) if (resolved(p)) cleared += flagged(p); else open += flagged(p);
  // [time, closed and not freed, open suspects, kept by DevTools, suspects Confirm cleared]
  const pt = [at, held(), open, S.dt, cleared], last = S.series[S.series.length - 1];
  if (last && last[0] === at) S.series[S.series.length - 1] = pt; else S.series.push(pt);
  if (S.series.length > 20000) S.series.splice(0, 5000);
}
function apply(e: RuntimeEv) {
  if (e.e === 'closed') {
    const scr = e.items[0].screen || screenOf(e.items[0].path), last = S.screens[S.screens.length - 1];
    const n = e.items.reduce((a, it) => a + it.n, 0);
    if (last && last.screen === scr && e.at - last.at < 0.3) last.n += n; else S.screens.push({ at: e.at, screen: scr, n });
    for (const it of e.items) { const p = P(it.name, it.path, it.screen); p.n += it.n; p.closes.push([e.at, it.n]); S.closes += it.n; }
  } else if (e.e === 'active') { const p = P(e.name, e.path, e.screen); p.active = e.active; if (p.flagAt == null) { p.flagAt = e.at; p.signal = 'setState after closing'; p.flags.push({ at: e.at, signal: p.signal }); } p.lastFlag = e.at; }
  else if (e.e === 'suspect') { const p = P(e.name, e.path, e.screen); if (e.suspect > p.suspect) { p.suspect = e.suspect; if (p.flagAt == null) { p.flagAt = e.at; p.signal = 'held after GC'; p.signalBy = e.forced ? 'leaktrail ran the GC (auto check or Check now)' : 'the app ran the GC itself'; p.flags.push({ at: e.at, signal: p.signal }); } p.lastFlag = e.at; } }
  else if (e.e === 'gc') S.gcs.push({ at: e.at, freed: 0, heldBefore: held(), forced: !!e.forced });
  else if (e.e === 'freed') for (const it of e.items) { const p = S.paths.get(it.path); if (p) { p.freed += it.n; p.frees.push([e.at, it.n]); if (it.dt) p.dt = Math.max(0, p.dt - it.dt); } S.freed += it.n; if (it.dt) S.dt = Math.max(0, S.dt - it.dt); const g = S.gcs[S.gcs.length - 1]; if (g && e.at - g.at < 1.5) g.freed += it.n; }
  else if (e.e === 'devtools') for (const it of e.items) { const p = S.paths.get(it.path); if (p) { p.dt += it.n; p.dtAt = e.at; } S.dt += it.n; }
  sample(e.at);
}
// the old JS runtime is gone (reload) or a test cleared the record (reset):
// what it held no longer counts
function forget(at: number, why: string|undefined, kind?: 'reset') {
  if (kind !== 'reset') S.reloads.push({ at, why });
  for (const p of S.paths.values()) { if (p.n > p.freed) p.frees.push([at, p.n - p.freed]); S.freed += p.n - p.freed; p.freed = p.n; p.dt = 0; p.active = p.suspect = 0; p.flagAt = null; }
  S.dt = 0; S.work = null; sample(at);
}

// ---- verdicts ----
const lastName = (path: unknown) => String(path).split(' > ').pop();
function resolved(p: PathRec) { return S.report && S.report.at >= (p.flagAt as number) && !S.report.leaks.some((x) => x.component === p.name); }
function outcome(p: PathRec) {
  const r = (S.report as PageReport), n = r.notLeaks, same = (x: NotLeak) => x.componentPath === p.path || lastName(x.componentPath) === p.name;
  if ((n.devBuildOnly || []).some(same)) return 'Not a leak · development build only';
  if ((n.keptByDevTools || []).some(same)) return 'Not a leak · kept by React DevTools';
  if ((n.heldByWorklets || []).some(same)) return 'Not a leak · a worklet keeps its callback until the worklet runtime collects garbage';
  if ((n.reactTransient || []).some(same)) return 'Not a leak · React lets go on the next render';
  return 'Not a leak · freed when Confirm ran a GC';
}
function verdict(p: PathRec) {
  if (S.check && S.check.state === 'running') { const p = S.check.pause; return `<span>Heap snapshot · finding who holds it${p && p.estMs ? ` · the app pauses about ${(p.estMs / 1000).toFixed(1)} s` : ''}</span><div class="pb"><i></i></div>`; }
  if (S.report && S.report.at >= (p.flagAt as number)) {
    const l = S.report.leaks.find((x) => x.component === p.name), ig = (S.report.ignored || []).find((x: IgnoredLeak) => x.component === p.name);
    if (l) return `<span style="color:${RED};font-weight:600">Confirmed</span> · <a href="#/leak/${encodeURIComponent(l.id)}" style="color:${BLUE};font-weight:600">Open →</a><small class="mono">${esc(base(l.culprit.file))}${l.culprit.line ? ':' + l.culprit.line : ''}</small>`;
    if (ig) return `<span class="gray">Ignored · ${esc(ig.reason)}</span>`;
    return `<span class="gray">${outcome(p)}</span>`;
  }
  return SAVED ? '<span class="gray">not confirmed</span>' : `<button class="link" data-act="confirm">Confirm →</button>`;
}
function pathText(path: PathStep[], component: string) {
  return (path || []).map((d) => (d.kind === 'closure' ? `fn ${base(d.file)}:${d.line}` : d.kind === 'bound' ? 'setState' : d.name === 'FiberNode' ? component : d.kind === 'scope' ? (d.module ? 'module ' + base(d.file) : null) : d.name)).filter((x) => x && !/^(ArrayStorage|HiddenClass|PropStorage|DictPropertyMap|Environment)/.test(x)).join(' → ');
}
function heldText(l: PageLeak) {
  if (l.visits > 1 && l.grows) return `grows every visit (${l.instances}/${l.visits})`;
  if (l.held === 'several') return `${l.heldOnScreen} of ${l.closed} closed${l.screen && !/^(ActivityView|Activity|View|Fragment|Freeze|DelayedFreeze|Suspense|Screen|MaybeScreen|ScreenContainer|ScreenStack|Anonymous)$/.test(l.screen) && l.screen !== l.component ? ' on ' + l.screen : ''} still held`;
  if (l.held === 'latest-only') return `only the last of ${l.closed} closed${l.screens && l.screens.length > 1 ? ' (on each of ' + l.screens.length + ' screens)' : ''} still held`;
  if (l.held === 'single') return 'closed once, still held';
  return `${l.instances} kept`;
}
/** Where the leaked object was made (F16, allocation stack): your frames and the
 * React frames folded, or one quiet line when it says nothing new.
 * @param r (r.stacks: when --stacks was on) */
function madeAt(l: PageLeak, r: LeakReport) {
  const row = (x: string) => `<div class="ln"><span class="k">made at</span>${x}</div>`;
  if (!l.stack) return row(`<u>${r.stacks ? `not recorded · made before leaktrail attached (stacks start when ${esc(r.stacks.since)})` : 'not recorded · run with --stacks'}</u>`);
  const st: import('../lib/types.ts').StackFrame[] = l.stack;
  const at = st.findIndex((f) => f.kind !== 'react');
  const own = st.filter((f) => f.kind !== 'react'), react = st.filter((f) => f.kind === 'react');
  if (at < 0) return row(`<u>inside React only (${plural(react.length, 'frame')})</u>`);
  // what React was doing: the hook that made it (frames before yours) and render or effect (after)
  const hook = st.slice(0, at).map((f) => f.function).find((n) => /^use[A-Z]\w*$/.test(n || ''));
  const after = st.slice(at + 1).map((f) => f.function).join(' ');
  const when = /commit\w*Effect|flushPassiveEffects|commitHook/.test(after) ? 'when React ran the effect' : /renderWithHooks|beginWork|updateFunctionComponent/.test(after) ? 'while React rendered the component' : '';
  // React's own files by name only: the full node_modules path says nothing more
  const loc = (f: import('../lib/types.ts').StackFrame) => `${esc(f.kind === 'react' ? base(f.file) : f.file)}:${f.line}${f.package ? ' · ' + esc(f.package) : ''}`;
  if (own.length === 1 && own[0].file === l.culprit.file && own[0].line === l.culprit.line) return row(`<u>the culprit line${when ? ', ' + when : ''}</u>`);
  const shown = own.slice(0, 3), more = own.slice(3);
  const fn = (f: import('../lib/types.ts').StackFrame) => `${esc(f.function && f.function !== '(anonymous)' ? f.function : '(anonymous)')}  <u>${loc(f)}</u>`;
  let h = row(fn(shown[0])) + shown.slice(1).map((f) => `<div class="ln"><span class="k"></span>${fn(f)}</div>`).join('');
  const note = [hook, when].filter(Boolean).join(', ');
  const hidden = [...more, ...react];
  const count = [more.length ? `${more.length} more` : '', react.length ? plural(react.length, 'React frame') : ''].filter(Boolean).join(' · ');
  if (hidden.length) h += `<details><summary><span class="k"></span><u>${esc(note)}${note ? ' · ' : ''}</u>${count}</summary>${st.filter((f) => !shown.includes(f)).map((f) => `<div class="ln"><span class="k"></span>${fn(f)}</div>`).join('')}</details>`;
  else if (note) h += `<div class="ln"><span class="k"></span><u>${esc(note)}</u></div>`;
  return h;
}
/** Allocation stack in one line for copied text (format.ts stackLine). */
const madeAtText = (l: PageLeak) => {
  if (!l.stack) return '';
  const own = (l.stack as import('../lib/types.ts').StackFrame[]).filter((f) => f.kind !== 'react');
  if (own.length === 1 && own[0].file === l.culprit.file && own[0].line === l.culprit.line) return '';
  return `\nmade at: ${own.slice(0, 3).map((f) => `${f.file}:${f.line}${f.function && f.function !== '(anonymous)' ? ' ' + f.function : ''}`).join(' ← ') || '(React only)'}`;
};
const heldShort = (l: PageLeak) => (l.held === 'several' ? `${l.heldOnScreen} of ${l.closed}` : l.held === 'latest-only' ? `last of ${l.closed}` : l.held === 'single' ? '1 of 1' : `${l.instances} kept`);
function confirmTiming(r: PageReport) {
  const p: Record<string, number> = r.stats.phasesMs || {}, a = r.stats.appPause, s = (ms: number) => (ms / 1000).toFixed(1) + ' s';
  const tot = r.stats.totalMs || Object.values(p).reduce((x, y) => x + y, 0);
  return `Took ${s(tot)}: the app paused ${a ? s(a.maxBlockMs) : '—'} for the snapshot${r.native && r.native.dump ? ` and ${s(r.native.dump.pauseMs)} for the native heap dump` : ''}; the rest ran on this computer (settle ${s(p.settle || 0)}, snapshot transfer ${s(p.snapshot || 0)}, source maps ${s(p.sourceMaps || 0)}, release-build check ${s(p.devOnly || 0)}, analysis ${s(p.analyze || 0)}).`;
}
// which package a function on a retainer path belongs to
function pkgOf(file: string|undefined, l: PageLeak) {
  const f = String(file || '');
  if (l && l.culprit && f === l.culprit.file && /^your /.test(l.culprit.what || '')) return 'your app';
  let m = f.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/);
  if (m) return m[1];
  if (l && l.culprit && l.culprit.heldBy && l.culprit.heldBy.file === f && l.culprit.heldBy.package) return l.culprit.heldBy.package;
  if (/^@[^/]+\/[^/]+\//.test(f)) return f.split('/').slice(0, 2).join('/');
  const s = f.split('/');
  if (s.length > 2 && /^(lib|src|dist|build)$/.test(s[1]) && !/^(src|app|lib)$/.test(s[0])) return s[0];
  m = f.match(/packages\/([^/]+)\/(?:src|lib)\//);
  if (m) return m[1];
  return 'your app';
}

// ---- routing: #/live (default), #/live/<section>, #/leak/<id>, #/timeline ----
/** Where the page is: the view, the leak id or the Live section, and whether it scrolled there. */
type Route = { v: 'live' | 'leak' | 'timeline' | 'devices', id?: string, section?: string | null, scrolled?: boolean };
function route(): Route {
  const h = location.hash.replace(/^#\/?/, '');
  if (h === 'devices') return { v: 'devices' };
  if (h.startsWith('leak/')) return { v: 'leak', id: decodeURIComponent(h.slice(5)) };
  if (h === 'timeline') return { v: 'timeline' };
  return { v: 'live', section: h.startsWith('live/') ? h.slice(5) : null };
}
let R = route(), built = (null as Route['v'] | null), viewKey = '';
window.addEventListener('hashchange', () => { R = route(); built = null; viewKey = ''; mark(); window.scrollTo(0, 0); });

// ---- rendering ----
// patch the DOM instead of replacing it: nodes that did not change stay, so a
// running progress bar, hover, a text selection or an open "i" box survive the
// once-a-second redraw
const tpl = document.createElement('template');
let tipFor = (null as HTMLElement | null), tipPinned = false; // the open "i" box (see showTip)
function morphKids(to: Node, from: Node) {
  const a = to.childNodes, b = from.childNodes;
  for (let i = 0; i < b.length; i++) {
    const n = (b[i] as Element), o = (a[i] as Element); // elements once past the nodeType check
    if (!o) { to.appendChild(n.cloneNode(true)); continue; }
    if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName) { to.replaceChild(n.cloneNode(true), o); continue; }
    if (n.nodeType !== 1) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; continue; }
    for (const at of [...o.attributes]) if (!n.hasAttribute(at.name) && !(at.name === 'class' && o === tipFor)) o.removeAttribute(at.name);
    for (const at of n.attributes) if (o.getAttribute(at.name) !== at.value) o.setAttribute(at.name, at.value);
    if (o === tipFor) o.classList.add('on');
    morphKids(o, n);
  }
  while (a.length > b.length) to.removeChild((to.lastChild as ChildNode));
}
Object.defineProperty(Element.prototype, 'html', { set(this: Element & { __h?: string }, v: string) { if (this.__h === v) return; this.__h = v; tpl.innerHTML = v; morphKids(this, tpl.content); } });
let dirty = true;
const mark = () => { dirty = true; };
function counts() {
  const sus = [...S.paths.values()].filter((p) => flagged(p) > 0 && !resolved(p)).length;
  const leaks = S.report ? S.report.leaks.length : null;
  const nat = S.native && S.native.suspects ? S.native.suspects.reduce((a: number, x: { count: number; }) => a + x.count, 0) : null;
  const work = S.work ? S.work.screens.filter((x) => x.updates > 0).length + S.work.timers.filter((t) => t.file && t.running > 1).length : null;
  return { sus, leaks, nat, work };
}
function connLine() {
  const c = S.conn;
  if (SAVED) return `<span class="dot b"></span>Saved report · ${esc(new Date(SAVED.at).toLocaleString())}<br>${SAVED.version ? `leaktrail ${esc(SAVED.version)} · ` : ''}run leaktrail to check the app again`;
  if (c.state === 'connected') return `<span class="dot"></span>Connected · Metro :${S.port}<br>${c.runtime === 'outdated' ? '<span style="color:var(--red)">older leaktrail runtime in the app: reload it (r in Metro)</span>' : c.runtime === 'present' ? 'runtime already in app' : 'sent over the debugger'} · nothing installed`;
  if (c.state === 'choose') return `<span class="dot w"></span>${c.code === 'NO_MATCH' ? 'No app matches' : 'Several apps'} · Metro :${S.port}<br>${esc(c.message || '')}`;
  if (S.e2e && S.e2e.state === 'done') return `<span class="dot ${S.e2e.code ? 'r' : 'b'}"></span>E2E run ended · exit ${S.e2e.code}<br>Metro :${S.port} · results kept on this page`;
  return `<span class="dot w"></span>${c.state === 'reconnecting' ? esc(c.reason || 'reconnecting') : 'Waiting for an app'} · Metro :${S.port}<br>start the app in development`;
}
// the leaktrail mark (brand/leaktrail-mark-*.svg): a component tag with a drop inside
const WORD = `<svg class="wm" viewBox="-4 2 227 52" aria-label="leaktrail"><g fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8 V50"/><path d="M18 38 H42 A12 12 0 1 0 39.2 45.7"/><circle cx="66" cy="38" r="12"/><path d="M78 26 V50"/><path d="M93 8 V50 M109 26 L93 41 M99 35.5 L110 50"/><path d="M122 13 V41 Q122 50 131 50 M115 26 H131"/><path d="M142 50 V26 M142 37 Q142 26 155 26"/><circle cx="177" cy="38" r="12"/><path d="M189 26 V50"/><path d="M204 26 V50"/><path d="M219 8 V50"/></g><g fill="currentColor"><path transform="translate(204 12) scale(8)" d="M0,-1 C0.3,-0.58 0.62,-0.2 0.62,0.3 A0.62,0.62 0 1 1 -0.62,0.3 C-0.62,-0.2 -0.3,-0.58 0,-1 Z"/></g></svg>`;
const MARK = (c: string, dot?: boolean) => `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M17 18 5 32l12 14M47 18l12 14-12 14" fill="none" stroke="${c}" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M32 20C36.2 25.88 40.68 31.2 40.68 38.2A8.68 8.68 0 1 1 23.32 38.2C23.32 31.2 27.8 25.88 32 20Z" fill="${c}"/>${dot ? '<circle cx="54" cy="11" r="10" fill="#d93a3f"/>' : ''}</svg>`;
// the browser tab tells the state while the dashboard is in the background:
// "(N) leaktrail · app" + a red dot when something is open, gray when not connected
let tabKey = '';
function tab() {
  const k = counts(), open = (k.leaks || 0) + k.sus, on = S.conn.state === 'connected', { app } = appText();
  const title = `${open ? `(${open}) ` : ''}leaktrail · ${on ? app : 'not connected'}`;
  const key = `${title}|${on}|${open > 0}`;
  if (key === tabKey) return;
  tabKey = key;
  document.title = title;
  ($('fav') as HTMLLinkElement).href = 'data:image/svg+xml,' + encodeURIComponent(MARK(on ? '#141416' : '#9a9aa1', open > 0).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));
}
function appText() {
  const c = S.conn, i = c.info || S.lastInfo;
  const app = i ? (i.app === 'Expo Go' ? 'Expo Go' : i.appId || 'app') : c.app ? c.app.replace(/\s*\(.*\)$/, '') : 'no app yet';
  const dev = i ? `${esc(i.device)}<br>${esc(i.os)}${i.target ? ' · ' + esc(i.target) : ''}${i.reactNative ? ' · RN ' + esc(i.reactNative) : ''}` : esc(c.device || 'waiting for a development app');
  return { app, dev };
}
// How long Confirm pauses the app's JS thread: measured at this app's last
// Confirm, else estimated from the heap left after the last GC. The estimate
// is a line through two apps measured on simulators/emulators (~21 MB heap:
// 1–2 s; a larger app ~72 MB: 4.5 s); it says "about" and where it comes from.
function pauseInfo() {
  const mb = S.cost && S.cost.heapBytes ? S.cost.heapBytes / 1048576 : null;
  const m = S.lastPause;
  if (m) { const s = (m / 1000).toFixed(1); return { short: `about ${s} s`, long: `about ${s} s (measured at this app's last Confirm)` }; }
  if (mb) { const s = 0.3 + 0.059 * mb; return { short: `about ${s.toFixed(1)} s`, long: `about ${s.toFixed(1)} s (estimated from the app's ${Math.round(mb)} MB heap; measured after the first Confirm)` }; }
  return { short: '1–5 s', long: '1–5 s depending on the heap size' };
}
const tlName = () => (S.e2eMode || S.e2e ? 'E2E run' : 'Timeline');
// several apps (docs/33): the device list at the top of the sidebar; picking
// one switches every page to it; "All devices" compares them
const devName = (st: PageState) => { const i = st.conn.info || st.lastInfo; return i ? i.device || i.appId || 'app' : st.conn.device || 'app'; };
const devKind = (st: PageState) => { const i = st.conn.info || st.lastInfo; if (!i) return ''; return i.target === 'emulator' ? 'Emulator' : i.target === 'simulator' ? 'Simulator' : i.target === 'device' ? (i.platform === 'android' ? 'Android phone' : 'iPhone') : ''; };
const devSub = (st: PageState) => { const i = st.conn.info || st.lastInfo, k = devKind(st); return st.conn.state === 'connected' ? [k, i && i.os].filter(Boolean).join(' · ') : st.conn.state === 'choose' ? `several apps · Metro :${st.port}` : `${k ? k + ' · ' : ''}${st.conn.state === 'reconnecting' ? 'closed or relaunching' : 'waiting'} · Metro :${st.port}`; };
const devOpen = (st: PageState) => withS(st, () => { const k = counts(); return (k.sus || 0) + (k.leaks || 0); });
// Metro ports with no app yet (shown as waiting rows)
const idlePorts = () => (G.portState || []).filter((p) => !p.apps && ![...SS.values()].some((st) => st.port === p.port));
function devRows() {
  const conn = [...SS.values()].filter((st) => st.conn.state === 'connected').length;
  let h = `<div class="devs"><div class="dh">Devices <span>${conn} of ${SS.size + idlePorts().length}</span></div>`;
  for (const st of SS.values()) {
    const n = devOpen(st), on = st === S && R.v !== 'devices';
    h += `<a class="dv${on ? ' on' : ''}" data-dev="${esc(st.dev)}" title="${esc(devName(st))}"><span class="dot${st.conn.state === 'connected' ? '' : ' w'}"></span><span class="tx"><b>${esc(devName(st))}</b><small>${esc(devSub(st))}</small></span>${n ? `<span class="n r">${n}</span>` : ''}</a>`;
  }
  for (const p of idlePorts()) h += `<div class="dv idle"><span class="dot w"></span><span class="tx"><b>Metro :${p.port}</b><small>${p.up ? 'waiting for an app' : 'Metro not running'}</small></span></div>`;
  return h + `<a class="dv all${R.v === 'devices' ? ' on' : ''}" href="#/devices"><span class="tx"><b>All devices</b></span></a></div>`;
}
function sidebar() {
  const k = counts(), { app, dev } = appText();
  const on = (v: Route['v'], s?: string|null) => (R.v === v && (s === undefined || R.section === s) ? ' on' : '');
  const n = (x: number|null, red?: boolean) => `<span class="n${x && red ? ' r' : ''}">${x == null ? '—' : num(x)}</span>`;
  const dur = S.e2eLog.length ? `${Math.round(((S.e2e && S.e2e.state === 'done' ? S.e2eLog[S.e2eLog.length - 1].at : now()) - S.e2eLog[0].at))}s` : '';
  const mv = many();
  $('side').html = `<div class="brand">${MARK('currentColor')}${WORD}</div>
  ${mv ? devRows() + `<div class="sec" style="padding-top:6px">${esc(devName(S))}${devKind(S) ? ' · ' + esc(devKind(S).toLowerCase()) : ''}</div>` : `<div class="app" title="${esc(app)}"><b>${esc(app).replace(/\./g, '.<wbr>')}</b><small>${dev}</small></div>`}
  <a class="nav${on('live', null)}" href="#/live">${ic('live')}${SAVED ? 'Report' : 'Live'}</a>
  <a class="nav${on('timeline')}" href="#/timeline">${ic(S.e2eMode || S.e2e ? 'run' : 'timeline')}${tlName()}<span class="n">${dur}</span></a>
  <a class="nav${on('leak') || on('live', 'leaks')}" href="#/live/leaks">${ic('warn')}Leaks${n(k.leaks, true)}</a>
  <a class="nav${on('live', 'suspects')}" href="#/live/suspects">${ic('search')}Suspects${n(k.sus, true)}</a>
  <a class="nav${on('live', 'work')}" href="#/live/work">${ic('work')}Still working${n(k.work, true)}</a>
  <a class="nav${on('live', 'native')}" href="#/live/native">${ic('box')}Native views${n(k.nat, true)}</a>
  <div class="sec">Project</div>
  <a class="nav${on('live', 'rules')}" href="#/live/rules" title="leaktrail.config.json">${ic('rules')}Ignore rules${n(S.ignoreN)}</a>
  <div class="conn">${mv ? `Metro :${G.ports.join(', :')} · ${[...SS.values()].filter((st) => st.conn.state === 'connected').length} apps attached` : connLine()}</div>`;
  const { app: a2 } = appText();
  const chips = mv ? `<div class="chips">${[...SS.values()].map((st) => { const c = devOpen(st); return `<a class="chip${st === S && R.v !== 'devices' ? ' on' : ''}" data-dev="${esc(st.dev)}"><span class="dot${st.conn.state === 'connected' ? '' : ' w'}"></span>${esc(devName(st))}${c ? ` <b class="r">${c}</b>` : ''}</a>`; }).join('')}</div>` : '';
  $('topbar').html = mv
    ? `<span class="brand">${MARK('currentColor')}${WORD}</span><span style="flex:1"></span><a class="tn${on('devices')}" href="#/devices">All devices</a>${chips}<div style="flex-basis:100%"></div><a class="tn${on('live', null)}" href="#/live">${SAVED ? 'Report' : 'Live'}</a><a class="tn${on('timeline')}" href="#/timeline">${tlName()}</a><a class="tn${on('leak')}" href="#/live/leaks">Leaks <span class="${k.leaks ? 'r' : ''}">${k.leaks == null ? '—' : k.leaks}</span></a><a class="tn" href="#/live/suspects">Suspects <span class="${k.sus ? 'r' : ''}">${k.sus}</span></a>`
    : `<span class="brand">${MARK('currentColor')}${WORD}</span><span>${connLine().replace('<br>', ' · ')}</span><span class="gray">${esc(a2)}</span><span style="flex:1"></span>
  <a class="tn${on('live', null)}" href="#/live">Live</a><a class="tn${on('timeline')}" href="#/timeline">${tlName()}</a><a class="tn${on('leak')}" href="#/live/leaks">Leaks <span class="${k.leaks ? 'r' : ''}">${k.leaks == null ? '—' : k.leaks}</span></a><a class="tn" href="#/live/suspects">Suspects <span class="${k.sus ? 'r' : ''}">${k.sus}</span></a>`;
}

// ===== All devices =====
function buildDevices() {
  $('view').innerHTML = `<div class="top"><h1>All devices</h1></div><div class="card cb" id="devTable"></div>`;
}
function renderDevices() {
  let h = `<div class="ct">Attached apps ${tip('leaktrail attaches to every development app on the Metro ports it watches, each with its own connection. Checks run per device: Confirm pauses only the app it runs on.')}<span class="badge">Metro :${G.ports.join(', :')}</span></div>`;
  h += `<table class="rt" style="margin-top:12px"><tr><th>Device</th><th class="num">Suspects</th><th class="num">Leaks</th><th class="num">App memory</th><th>App memory per visit</th><th>Last growth check</th><th class="num">Confirm pauses</th></tr>`;
  for (const st of SS.values()) {
    const w = st.conn.state !== 'connected', i = st.conn.info || st.lastInfo || {};
    const r = withS(st, () => {
      const k = counts(), last = st.mem.length ? st.mem[st.mem.length - 1].s : null;
      const t = (st.memTrend || [])[0], g = st.gHist[0];
      const gtext = g ? (g.native && g.native.rows && g.native.rows[0] ? `${g.screen ? g.screen + ' · ' : ''}${g.native.rows[0].owner} ${g.native.rows[0].per}/visit` : g.growth && g.growth.grows[0] ? `${g.screen ? g.screen + ' · ' : ''}${g.growth.grows[0].kind} +${g.growth.grows[0].perVisit}/visit` : `${g.screen ? g.screen + ' · ' : ''}nothing grew every visit`) : null;
      return { k, mem: last && last.totalKB != null ? MB(last.totalKB) : null, trend: t ? `+${MB(t.perVisitKB)} every visit on ${t.screen}` : st.mem.length ? 'nothing goes up every visit' : null, gtext, gat: g ? clock(g.at) : null, pause: w ? null : pauseInfo().short };
    });
    h += `<tr${w ? ' class="gray"' : ''} data-dev="${esc(st.dev)}" style="cursor:pointer"><td><span class="dot${w ? ' w' : ''}"></span><b>${esc(devName(st))}</b><small>${esc([devKind(st), i.appId, w ? `${st.conn.state === 'reconnecting' ? 'closed or relaunching' : 'waiting'} · Metro :${st.port}` : i.os].filter(Boolean).join(' · '))}</small></td>
      <td class="num"${r.k.sus ? ` style="color:${RED};font-weight:600"` : ''}>${w && !r.k.sus ? '—' : r.k.sus}</td>
      <td class="num"${r.k.leaks ? ` style="color:${RED};font-weight:600"` : ''}>${r.k.leaks == null ? (w ? '—' : 'not confirmed') : r.k.leaks}</td>
      <td class="num">${r.mem || '—'}</td>
      <td${r.trend && r.trend[0] === '+' ? ` style="color:${RED}"` : ' class="gray"'}>${esc(r.trend || '—')}</td>
      <td>${esc(r.gtext || 'not checked')}${r.gat ? `<small>checked ${r.gat}</small>` : ''}</td>
      <td class="num">${esc(r.pause || '—')}</td></tr>`;
  }
  for (const p of idlePorts()) h += `<tr class="gray"><td><span class="dot w"></span><b>Metro :${p.port}</b><small>${p.up ? 'waiting for an app' : 'Metro not running'}</small></td><td class="num">—</td><td class="num">—</td><td class="num">—</td><td>—</td><td>—</td><td class="num">—</td></tr>`;
  h += `</table><div class="note">Pick a device to see its live view, timeline, leaks and memory. The same app on two devices is checked twice: a leak that shows on one only often comes from platform code (a native module or a view).</div>`;
  $('devTable').html = h;
}

// ===== Live =====
function buildLive() {
  $('view').innerHTML = `
  <div class="top"><h1>${SAVED ? 'Report' : 'Live'}</h1>
    <button id="handoff" title="Copies a summary an agent can act on">${ic('copy')}Copy for agent</button>
    <button id="quick" title="Runs a full GC in the app (it pauses for tens of ms) and judges every closed component now">Check now</button>
    <button id="confirm" class="dark">Confirm now</button></div>
  <div class="gap"></div>
  <div class="row"><span class="lead" id="lead"></span><span class="pg" id="pg"></span><span style="flex:1"></span>
    <label class="tg"><input type="checkbox" id="tgGc"><span class="sw"></span>App GCs</label>
    <label class="tg"><input type="checkbox" id="tgClose"><span class="sw"></span>Screen closes</label>
    <label class="tg" title="When nobody is using the app (no React commit and no JS activity such as scrolling or touches for 1 s) and closed components are waiting, run one GC and judge them. It blocks the app's JS thread for tens of ms, at a moment when nothing is waiting on it; the screen keeps drawing."><input type="checkbox" id="tgAuto"><span class="sw"></span>Auto check</label></div>
  <div class="gap" style="height:14px"></div>
  <div class="chips" id="chips"></div>
  <div class="note" id="costLine" style="margin-top:10px"></div>
  <div class="gap"></div>
  <div class="card kpis" id="kpis"></div>
  <div class="gap"></div>
  <div class="card cb" id="chartCard"></div>
  <div class="gap"></div>
  <div class="card cb" id="memory"></div>
  <div class="gap"></div>
  <div class="card cb" id="suspects"></div>
  <div class="gap"></div>
  <div class="card split" id="leaks"><div id="checks"></div><div id="top"></div></div>
  <div class="gap"></div>
  <div class="card cb" id="growth"></div>
  <div class="gap"></div>
  <div class="card cb" id="work"></div>
  <div class="gap"></div>
  <div class="card cb" id="native"></div>
  <div class="gap"></div>
  <div class="card cb" id="rules"></div>`;
  $('tgGc').onchange = () => { S.showGc = ($('tgGc') as HTMLInputElement).checked; mark(); };
  $('tgClose').onchange = () => { S.showClose = ($('tgClose') as HTMLInputElement).checked; mark(); };
  $('tgAuto').onchange = async () => { const on = ($('tgAuto') as HTMLInputElement).checked; S.auto = on; mark(); await fetch('/api/auto', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ on }) }); };
  $('confirm').onclick = confirmNow;
  $('quick').onclick = quickNow;
  $('handoff').onclick = handoff;
  new ResizeObserver(mark).observe($('chartCard'));
  $('view').classList.add('init'); requestAnimationFrame(() => requestAnimationFrame(() => $('view').classList.remove('init')));
}
function renderLive() {
  const appGcs = S.gcs.filter((g) => !g.forced).length, forced = S.gcs.filter((g) => g.forced).length;
  $('lead').textContent = `${plural(S.screens.length, 'screen')} closed`;
  $('pg').html = `<span><b>${num(S.closes)}</b> unmounted</span><span><b>${appGcs}</b> app GC${appGcs === 1 ? '' : 's'}</span><span><b>${forced}</b> by leaktrail</span>`;
  const busy = S.conn.state !== 'connected' || (S.check && S.check.state === 'running') || S.quickRunning;
  ($('confirm') as HTMLButtonElement).disabled = (busy as boolean);
  ($('quick') as HTMLButtonElement).disabled = (busy as boolean);
  ($('tgGc') as HTMLInputElement).checked = S.showGc; ($('tgClose') as HTMLInputElement).checked = S.showClose; ($('tgAuto') as HTMLInputElement).checked = S.auto !== false;
  ($('tgAuto') as HTMLInputElement).disabled = !!S.e2eMode;
  const qp = S.lastQuick && S.lastQuick.pause ? `${num(S.lastQuick.pause.maxBlockMs)} ms` : 'tens of ms';
  const pi = pauseInfo(), cp = pi.long;
  $('confirm').title = `Takes a heap snapshot of this app and finds who holds each suspect. The app's JS thread pauses ${pi.long}.`;
  $('costLine').textContent = `${S.e2eMode ? 'During an E2E run leaktrail never forces a GC; it pauses the app only for the checks' : S.auto !== false ? `Auto check: one GC when nobody is using the app (JS thread blocked ${qp}, the screen keeps drawing)` : 'Watching never forces GC'}. Confirm takes a heap snapshot (JS thread blocked ${cp}).`;
  if (SAVED) $('costLine').textContent = `What leaktrail saw until ${new Date(SAVED.at).toLocaleString()}. The buttons that would ask the app for something are not in a saved report.`;
  chips(); kpis(); chart(); suspects(); checksCol(); topCol(); memCard(); growthCard(); workCard(); nativeCard(); rulesCard();
  if (R.section && !R.scrolled) { const el = $(R.section); if (el) { el.scrollIntoView({ block: 'start' }); R.scrolled = true; } }
}
function chips() {
  const r = S.e2e;
  let h = '';
  if (r) {
    const st = r.state === 'done' ? (r.code ? `<span class="chip bad"><b>Run failed · exit ${r.code}</b>` : '<span class="chip ok"><b>Run passed</b>') : r.state === 'runner-exit' ? '<span class="chip run"><b>Runner finished · checking</b>' : '<span class="chip run"><b>E2E running</b>';
    const t0 = S.e2eLog[0] ? S.e2eLog[0].at : 0, end = r.state === 'done' ? S.e2eLog[S.e2eLog.length - 1].at : now();
    h += `${st} <span title="${esc(r.command || '')}">${esc(cmdShort(r.command))}</span> · ${Math.round(end - t0)} s</span>`;
    for (const c of S.e2eChecks) h += `<span class="chip ${c.failing ? 'bad' : 'ok'}">${esc(c.name)}: <b>${c.failing ? `${c.failing} ${c.againstBaseline ? 'new ' : ''}leak${c.failing === 1 ? '' : 's'}` : 'no leaks'}</b></span>`;
    if (S.check && S.check.state === 'running') h += `<span class="chip run">checking <b>${esc(S.check.name || '')}</b>…</span>`;
  }
  if (!SAVED) h += `<span class="chip">Auto check <b>${S.e2eMode ? 'off during E2E' : S.auto === false ? 'off' : S.autoState === 'busy' ? 'waiting: app in use' : 'on'}</b></span>`;
  if (S.resets) h += `<span class="chip">Reset <b>${S.resets}×</b></span>`;
  if (S.reloads.length) h += `<span class="chip">Reloads or relaunches <b>${S.reloads.length}</b></span>`;
  $('chips').html = h;
}
function kpis() {
  const k = counts(), sus = [...S.paths.values()];
  const open = sus.filter((p) => flagged(p) > 0 && !resolved(p));
  const openN = open.reduce((a, p) => a + flagged(p), 0);
  const setS = open.filter((p) => p.active).length, gcH = open.length - setS;
  const pct = S.closes ? (S.freed / S.closes) * 100 : null;
  const r = S.report, nChecks = S.checks.filter((c) => c.state === 'done').length + S.quicks.length;
  $('kpis').html = `
    <div class="kpi"><div class="l">Closed</div><div class="v"><b>${num(S.closes)}</b><span>components</span></div><span class="delta">${plural(S.screens.length, 'screen')}</span></div>
    <div class="kpi"><div class="l">Freed by GC</div><div class="v"><b>${pct == null ? '—' : (pct >= 99.95 && S.freed < S.closes ? '99.9' : pct.toFixed(1)) + '%'}</b></div><span class="delta ${S.freed ? 'green' : ''}">${S.gcs.length ? num(S.freed) + ' freed' : 'no GC yet'}</span></div>
    <div class="kpi"><div class="l">Suspects</div><div class="v"><b>${num(openN)}</b>${open.length ? `<span>on ${plural(open.length, 'component')}</span>` : ''}</div><span class="delta ${open.length ? 'red' : ''}">${open.length ? [gcH ? `${gcH} held after GC` : '', setS ? `${setS} setState` : ''].filter(Boolean).join(' · ') : 'none open'}</span></div>
    <div class="kpi"><div class="l">Confirmed leaks</div><div class="v"><b>${r ? r.leaks.length : '—'}</b>${k.nat != null ? `<span>${k.nat} native</span>` : ''}</div><span class="delta ${r ? (r.leaks.length ? 'red' : 'green') : ''}">${r ? `checked ${clock(r.at)}` : S.check && S.check.state === 'running' ? 'checking…' : 'not checked'}</span></div>
    <div class="kpi" title="The app's JS thread blocked by leaktrail's GCs and snapshots, measured in the app; plus the Android native heap dump"><div class="l">App paused by leaktrail</div><div class="v"><b>${secs(S.pausedMs)}</b></div><span class="delta">${nChecks ? `in ${plural(nChecks, 'check')} only` : 'never so far'}</span></div>`;
}
let chartX = (null as ((t: number) => number) | null);
// Time window of the chart: 'all' (idle gaps folded), '5m', '1m', or a dragged range.
const VIEW: { range: string; from: number|null; to: number|null; } = { range: 'all', from: null, to: null };
let dragging = (null as { x0: number, x1?: number, r: DOMRect, box: HTMLDivElement, svgLeft: number } | null);
const IDLE_S = 60, BREAK_W = 58, PAD_S = 4;
function idleLabel(sec: number) { return sec >= 3600 ? `${Math.round(sec / 360) / 10} h` : sec >= 60 ? `${Math.round(sec / 60)} min` : `${Math.round(sec)} s`; }
function chart() {
  if (dragging) return; // keep the selection box while the user drags
  const U = null; // (the mockup could replay a moment of a session; the product always shows live)
  const card = $('chartCard'), W = Math.max(320, card.clientWidth - 48), H = 210, t = U || now();
  // window
  let t0 = 0, t1 = Math.max(t, 30);
  if (VIEW.range === '5m') t0 = Math.max(0, t - 300);
  else if (VIEW.range === '1m') t0 = Math.max(0, t - 60);
  else if (VIEW.range === 'zoom') { t0 = (VIEW.from as number); t1 = (VIEW.to as number); }
  const all = S.series.filter((p) => !U || p[0] <= U);
  let pts = all.filter((p) => p[0] >= t0 && p[0] <= t1);
  const before = all.filter((p) => p[0] < t0).pop(); // value carried into the window
  if (before) pts.unshift([t0, ...before.slice(1)]);
  if (pts.length) pts.push([Math.min(t, t1), ...pts[pts.length - 1].slice(1)]);
  // markers in the window
  const inWin = (x: number) => x >= t0 && x <= t1 && (!U || x <= U);
  const marks: Array<{ t: number; label: string; bg: string; fg: string; title?: string; gc?: number; }> = [];
  for (const r of S.reloads) if (inWin(r.at)) marks.push({ t: r.at, label: '↻', bg: '#e8f1fe', fg: BLUE, title: `${r.why} ${clock(r.at)}` });
  for (const r of S.resetsList) if (inWin(r.at)) marks.push({ t: r.at, label: 'reset', bg: '#efeff1', fg: '#5f5f66', title: `${r.why} ${clock(r.at)}` });
  for (const c of S.checks) if (inWin(c.at)) marks.push({ t: c.at, label: 'Check', bg: '#141416', fg: '#fff', title: `Confirm${c.name ? ' · ' + c.name : ''} ${clock(c.at)}` });
  if (S.showGc) S.gcs.forEach((g, i) => { if (inWin(g.at)) marks.push({ t: g.at, label: 'GC', bg: g.forced ? '#5f5f66' : '#efeff1', fg: g.forced ? '#fff' : '#5f5f66', gc: i }); });
  marks.sort((a, b) => a.t - b.t);
  // fold stretches with nothing happening (longer than IDLE_S) into a narrow break,
  // so a 40 s flow is not squeezed into the left edge of a 30 min session
  // activity = a value changed, a marker or a screen close (periodic samples with the same values are not activity)
  const changed = pts.filter((p, i) => !i || p.slice(1).some((v, k) => v !== pts[i - 1][k + 1])).map((p) => p[0]);
  const times = [...changed, ...marks.map((m) => m.t), ...S.screens.filter((c) => inWin(c.at)).map((c) => c.at), t0, Math.min(t, t1)].sort((a, b) => a - b);
  const spans: Array<[number,number]> = [];
  let a0 = t0;
  if (t1 - t0 > 180) for (let i = 1; i < times.length; i++) if (times[i] - times[i - 1] > IDLE_S) { spans.push([a0, times[i - 1] + PAD_S]); a0 = times[i] - PAD_S; }
  spans.push([a0, t1]);
  const PW = W - 70, act = spans.reduce((n, sp) => n + (sp[1] - sp[0]), 0) || 1, pps = (PW - (spans.length - 1) * BREAK_W) / act;
  const lefts: number[] = []; { let x = 40; for (const sp of spans) { lefts.push(x); x += (sp[1] - sp[0]) * pps + BREAK_W; } }
  const X = (x: number) => {
    for (let i = 0; i < spans.length; i++) {
      const [a, b] = spans[i];
      if (x <= b || i === spans.length - 1) {
        if (x >= a || i === 0) return lefts[i] + (Math.max(a, Math.min(b, x)) - a) * pps;
        const gb = spans[i - 1][1], ge = a, gx = lefts[i] - BREAK_W; // inside the fold
        return gx + ((x - gb) / (ge - gb)) * BREAK_W;
      }
    }
    return 40 + PW;
  };
  const Xinv = (px: number) => {
    for (let i = 0; i < spans.length; i++) {
      const [a, b] = spans[i], w = (b - a) * pps;
      if (px <= lefts[i] + w || i === spans.length - 1) return px < lefts[i] && i > 0 ? spans[i - 1][1] : a + Math.max(0, px - lefts[i]) / pps;
    }
    return t1;
  };
  chartXinv = Xinv;
  const ymax = Math.max(10, ...pts.map((p) => p[1]));
  const topExp = Math.ceil(Math.log10(ymax + 1)), L = (v: number) => Math.log10(1 + Math.max(0, v)) / topExp; // log-like: a 2,000-row list closing must not flatten 3 leaking badges
  const Y = (y: number) => 34 + (1 - L(y)) * (H - 58);
  chartX = X;
  // three stacked layers, bottom up: suspects (red), kept by React DevTools (gray),
  // waiting for a GC (light): only the first two survived a GC
  const lay = pts.map((p) => { const held = p[1], sus = Math.min(p[2], held), dt = Math.min((p[3] || 0) + (p[4] || 0), held - sus); return [p[0], sus, sus + dt, held, Math.min(p[4] || 0, dt)]; });
  const path = (k: number) => { let q = ''; lay.forEach((p, i) => { const x = X(p[0]).toFixed(1), y = Y(p[k]).toFixed(1); q += i ? 'H' + x + 'V' + y : 'M' + x + ' ' + y; }); return q; };
  const d = path(3), dg = path(2), dr = path(1);
  const last = pts[pts.length - 1] || [t, 0, 0];
  let s = `<svg id="chartSvg" width="${W}" height="${H}" style="display:block;margin-top:8px;cursor:crosshair">`;
  // time ticks, at least ~90 px apart, inside each stretch
  const step = [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600].find((v) => v * pps >= 90) || 7200;
  spans.forEach(([a, b]) => { for (let m = Math.ceil(a / step) * step; m <= b; m += step) { const x = X(m); if (x - X(a) < 24 && a > t0) continue; if (X(b) - x < 24 && b < t1) continue; s += `<line x1="${x}" x2="${x}" y1="30" y2="${Y(0)}" stroke="#dedee2" stroke-dasharray="2 4"/><text x="${x}" y="${H - 6}" text-anchor="middle">${clock(m)}</text>`; } });
  for (let e = 1; e <= topExp; e++) { const v = Math.pow(10, e); s += `<line x1="40" x2="${W - 24}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e4e4e8" stroke-dasharray="5 4"/><text x="34" y="${Y(v) + 4}" text-anchor="end">${num(v)}</text>`; }
  s += `<text x="34" y="${Y(0) + 4}" text-anchor="end">0</text>`;
  if (S.showClose) for (const c of S.screens) if (inWin(c.at)) s += `<line x1="${X(c.at)}" x2="${X(c.at)}" y1="${Y(0) - 6}" y2="${Y(0)}" stroke="#a9a9b0"><title>${esc(c.screen)} closed ${clock(c.at)}</title></line>`;
  const close = (q: string) => `${q}L${X(last[0])} ${Y(0)}L${X(pts[0][0])} ${Y(0)}Z`;
  if (pts.length > 1) s += `<path d="${close(d)}" fill="#f0f0f2"/><path d="${d}" fill="none" stroke="#c4c4ca" stroke-width="1.5"/>`
    + `<path d="${close(dg)}" fill="#d9d9de"/><path d="${dg}" fill="none" stroke="#8e8e95" stroke-width="2"/>`
    + `<path d="${close(dr)}" fill="rgba(217,58,63,.16)"/><path d="${dr}" fill="none" stroke="${RED}" stroke-width="2"/>`;
  for (let i = 1; i < spans.length; i++) {
    const gx = lefts[i] - BREAK_W, sec = spans[i][0] - spans[i - 1][1];
    s += `<rect x="${gx + 3}" y="28" width="${BREAK_W - 6}" height="${Y(0) - 28}" fill="#fff"/><line x1="${gx + 3}" x2="${gx + 3}" y1="30" y2="${Y(0)}" stroke="#c9c9ce" stroke-dasharray="3 3"/><line x1="${gx + BREAK_W - 3}" x2="${gx + BREAK_W - 3}" y1="30" y2="${Y(0)}" stroke="#c9c9ce" stroke-dasharray="3 3"/><text x="${gx + BREAK_W / 2}" y="${(Y(0) + 34) / 2 - 4}" text-anchor="middle" style="fill:#8e8e95">${idleLabel(sec)}</text><text x="${gx + BREAK_W / 2}" y="${(Y(0) + 34) / 2 + 11}" text-anchor="middle" style="fill:#a9a9b0">idle</text><title>Nothing happened for ${idleLabel(sec)} (folded)</title>`;
  }
  s += `<line x1="40" x2="${W - 24}" y1="${Y(0)}" y2="${Y(0)}" stroke="#e1e1e5"/>`;
  const L0 = lay[lay.length - 1] || [t, 0, 0, 0];
  if (t <= t1) s += `<circle cx="${X(last[0])}" cy="${Y(L0[2])}" r="3.5" fill="#5f5f66"/><text x="${X(last[0]) + 7}" y="${Y(L0[2]) - 7}">now</text>`;
  // markers on two lanes so close ones do not cover each other
  const lanes = [-1e9, -1e9];
  for (const m of marks) {
    const x = X(m.t), w = m.label.length > 2 ? 42 : 30;
    const lane = x - lanes[0] >= 36 ? 0 : x - lanes[1] >= 36 ? 1 : -1;
    const y = lane === 1 ? 26 : 4;
    if (lane >= 0) lanes[lane] = x;
    s += `<g${m.gc != null ? ` class="gcm" data-i="${m.gc}"` : ''}><line x1="${x}" x2="${x}" y1="${lane < 0 ? 30 : y + 18}" y2="${Y(0)}" stroke="${m.bg === '#efeff1' ? '#a9a9b0' : m.bg}" stroke-dasharray="2 3" opacity=".6"/>${lane >= 0 ? `<rect x="${x - w / 2}" y="${y}" width="${w}" height="18" rx="9" fill="${m.bg}"/><text x="${x}" y="${y + 12.5}" style="fill:${m.fg};font-weight:600;font-size:10.5px" text-anchor="middle">${m.label}</text>` : `<rect x="${x - 4}" y="4" width="8" height="40" fill="transparent"/>`}${m.title ? `<title>${esc(m.title)}</title>` : ''}</g>`;
  }
  s += '</svg>';
  const sus = [...S.paths.values()];
  const waiting = sus.reduce((a, p) => a + Math.max(0, p.n - p.freed - p.dt - flagged(p)), 0);
  const setS = sus.reduce((a, p) => a + (p.active && !resolved(p) ? flagged(p) : 0), 0);
  const gcHeld = sus.reduce((a, p) => a + (!p.active && p.suspect && !resolved(p) ? flagged(p) : 0), 0);
  const lg = [...S.gcs].filter((g) => g.at <= Math.min(t, t1) && (!U || g.at <= U)).pop(); // the last GC of the window shown
  const nowL = lay[lay.length - 1] || [t, 0, 0, 0], afterGc = nowL[2], wait = nowL[3] - nowL[2], dtNow = nowL[2] - nowL[1], susNow = nowL[1];
  card.html = `<div class="ct">Still in memory after a GC ${tip("Closed components the app's GC did not free. Gray: React DevTools keeps them (development builds only), not your app. Red: nothing but your app explains it, a suspect. Light: closed but not through a GC yet, normal; most go at the app's next GC.")}<span class="seg" style="margin-left:auto">${['all', '5m', '1m'].map((r) => `<button data-range="${r}" class="${VIEW.range === r ? 'on' : ''}">${r === 'all' ? 'All' : r}</button>`).join('')}</span>${VIEW.range === 'zoom' ? `<button class="link" data-range="all">Back to live</button>` : ''}</div>
  <div class="big">${num(afterGc)}</div>
  <div class="note" style="margin-top:0"><span style="color:${susNow ? RED : '#3a3a3c'}">${num(susNow)} suspect${susNow === 1 ? '' : 's'}</span> · ${num(dtNow - (nowL[4] || 0))} kept by React DevTools${nowL[4] ? ` · ${num(nowL[4])} cleared by Confirm` : ''} · <span style="color:#8e8e95">${num(wait)} waiting for a GC</span>${lg ? ` · last GC ${clock(lg.at)}: ${num(lg.freed)} freed` : ''}</div>
  ${waiting > 0 && S.auto !== false && !S.e2eMode && S.autoState === 'busy' ? `<div class="note" style="color:#3a3a3c">${num(waiting)} closed component${waiting === 1 ? ' is' : 's are'} waiting: the app is in use, so no GC is forced. Auto check runs once the app has been quiet for 1 s.</div>` : ''}
  ${waiting > 0 && (S.auto === false || S.e2eMode) && (!lg || t - lg.at > 15) ? `<div class="note" style="color:#3a3a3c">${num(waiting)} closed component${waiting === 1 ? ' is' : 's are'} waiting to be judged: ${lg ? `the app has not run a GC for ${Math.round(t - lg.at)} s` : 'the app has not run a GC yet'} (an idle app rarely does). <button class="link" data-act="quick">Check now</button> runs a GC${S.lastQuick && S.lastQuick.pause ? ` (last time the app paused ${S.lastQuick.pause.maxBlockMs} ms)` : ''}.</div>` : ''}
  ${s}
  <div class="chart-hint">${VIEW.range === 'zoom' ? `${clock(t0)} – ${clock(t1)} · double-click to see everything` : 'Drag across the chart to zoom in'}</div>
  <div class="legend"><span><i style="background:${RED}"></i>Suspects</span><span><i style="background:#8e8e95"></i>Kept by DevTools or cleared by Confirm</span><span><i style="background:#dcdce0"></i>Waiting for a GC (normal)</span><span><i style="background:#c9c9ce"></i>App GC</span><span><i style="background:#5f5f66"></i>GC by leaktrail</span><span><i style="background:#141416"></i>Confirm</span>${S.reloads.length ? `<span><i style="background:${BLUE}"></i>Reload</span>` : ''}</div>
`;
}
let chartXinv = (null as ((px: number) => number) | null);
document.addEventListener('click', (ev) => {
  const b = ((ev.target as Element).closest('[data-range]') as HTMLElement | null);
  if (!b) return;
  VIEW.range = (b.dataset.range as string); VIEW.from = VIEW.to = null; chart();
});
document.addEventListener('mousedown', (ev) => {
  const svg = (ev.target as Element).closest('#chartSvg');
  if (!svg || ev.button !== 0 || (ev.target as Element).closest('.gcm')) return;
  if (ev.detail >= 2) { VIEW.range = 'all'; VIEW.from = VIEW.to = null; chart(); return; } // double-click: everything again (the chart redraws between clicks, so no dblclick event)
  const r = svg.getBoundingClientRect(), wrap = (svg.parentElement as HTMLElement);
  if (getComputedStyle(wrap).position === 'static') wrap.style.position = 'relative';
  const box = document.createElement('div'); box.className = 'selbox';
  const wr = wrap.getBoundingClientRect(); // positions inside the card, measured on screen
  box.style.top = (r.top - wr.top + 28) + 'px'; box.style.bottom = 'auto'; box.style.height = (r.height - 52) + 'px';
  wrap.appendChild(box);
  dragging = { x0: ev.clientX - r.left, r, box, svgLeft: r.left - wr.left };
  ev.preventDefault();
});
document.addEventListener('mousemove', (ev) => {
  if (!dragging) return;
  const x = Math.max(40, Math.min(dragging.r.width - 30, ev.clientX - dragging.r.left)), a = Math.min(x, dragging.x0), w = Math.abs(x - dragging.x0);
  dragging.box.style.left = (dragging.svgLeft + a) + 'px'; dragging.box.style.width = w + 'px'; dragging.x1 = x;
});
document.addEventListener('mouseup', () => {
  if (!dragging) return;
  const d = dragging; dragging = null; d.box.remove();
  if (d.x1 != null && Math.abs(d.x1 - d.x0) > 8 && chartXinv) {
    const f = chartXinv(Math.min(d.x0, d.x1)), to = chartXinv(Math.max(d.x0, d.x1));
    if (to - f >= 3) { VIEW.range = 'zoom'; VIEW.from = f; VIEW.to = to; }
  }
  chart();
});
const flashed = new Map();
function suspects() {
  const rows = [...S.paths.values()].filter((p) => flagged(p) > 0).sort((a, b) => ((resolved(a) as unknown) as number) - ((resolved(b) as unknown) as number) || (a.flagAt as number) - (b.flagAt as number));
  const open = rows.filter((p) => !resolved(p)).length;
  let h = `<div class="ct">Leak suspects ${tip("Signals while you use the app, not proof. Confirm takes a heap snapshot and shows who holds each one.")}<span class="badge${open ? ' red' : ''}">${open} open${rows.length > open ? ` · ${rows.length - open} cleared by Confirm` : ''}</span></div>`;
  if (!rows.length) h += `<div class="empty">No suspects. Use the app — screens you close show up in the chart as they happen.</div>`;
  else {
    h += `<table class="rt"><tr><th>Component</th><th class="num">Closed</th><th class="num">Still held</th><th>Signal</th><th>Flagged</th><th style="width:260px"></th></tr>`;
    for (const p of rows) {
      const fresh = flashed.get(p.path) !== p.lastFlag; flashed.set(p.path, p.lastFlag);
      const done = resolved(p);
      h += `<tr class="${fresh ? 'flash' : ''}" style="${done ? 'opacity:.55' : ''}"><td><b style="font-weight:600">${esc(p.name)}</b><small>${p.screen && p.screen !== p.name ? 'on ' + esc(p.screen) : 'the screen itself'}</small></td><td class="num" data-l="Closed">${p.n}</td><td class="num" data-l="Still held" style="color:${done ? 'var(--mid)' : RED};font-weight:600">${flagged(p)}</td><td data-l="Signal" title="${esc(p.signalBy || '')}">${p.signal}</td><td class="gray" data-l="Flagged">${clock((p.flagAt as number))}</td><td class="wide">${verdict(p)}</td></tr>`;
    }
    h += `</table>`;
  }
  // components React DevTools also keeps (dev builds): watching cannot tell whether the app holds them too
  const dts = [...S.paths.values()].filter((p) => p.dt > 0 && !(S.report && S.report.at >= (p.dtAt || 0)));
  if (dts.length) h += `<div class="note">Also still in memory, but React DevTools keeps them too, so watching cannot tell whether your app holds them: ${dts.map((p) => `${esc(p.name)} ×${p.dt}`).join(', ')}. <button class="link" data-act="confirm">Confirm</button> separates leaks from these.</div>`;
  $('suspects').html = h;
}
function checksCol() {
  const done = S.checks.filter((c) => c.state !== 'running' || true);
  let h = `<div class="caps">Checks · ${S.checks.length + (S.quicks.length ? 1 : 0)}</div>`;
  if (!S.checks.length && !S.quicks.length) h += `<div class="note">No check yet. <b>Check now</b> runs one GC (tens of ms); <b>Confirm now</b> takes a heap snapshot (the app pauses ${pauseInfo().short}) and finds who holds each suspect.</div>`;
  else {
    h += `<table class="kvt">`;
    for (const c of done.slice(-6)) {
      const r = c.report, a = r && r.stats.appPause, nd = r && r.native && r.native.dump;
      h += `<tr><td>${esc(c.name || 'Confirm')}<span class="s">${clock(c.at)}${r ? ` · snapshot ${kb(r.stats.snapshotBytes || 0)}` : ''}</span></td>${c.state === 'running' ? `<td class="num" colspan="3" style="font-weight:400">running…<div class="pb" style="margin-left:auto"><i></i></div></td>` : c.state === 'error' ? `<td class="num" colspan="3" style="color:${RED};font-weight:400">${esc(c.error || 'failed')}</td>` : `<td class="num">${a ? secs(a.maxBlockMs) : '—'}<span class="s">JS paused</span></td><td class="num">${nd ? secs(nd.pauseMs) : '—'}<span class="s">native dump</span></td><td class="num">${(r as LeakReport).stats.totalMs ? secs((r as LeakReport).stats.totalMs) : '—'}<span class="s">in all</span></td>`}</tr>`;
    }
    if (S.quicks.length) h += `<tr><td>Check now / auto check<span class="s">${plural(S.quicks.length, 'GC')} · last ${clock(S.quicks[S.quicks.length - 1].at)}</span></td><td class="num">${num(S.quickMax)} ms<span class="s">max JS paused</span></td><td class="num">${num(S.quickBlocked)} ms<span class="s">total</span></td><td></td></tr>`;
    h += `</table>`;
    if (S.report && S.report.stats.phasesMs) h += `<div class="note">${confirmTiming(S.report)}</div>`;
  }
  const c = S.cost, t = Math.max(0, Math.floor(now() - (S.conn.since || 0)));
  const used = c ? c.unmountMsTotal + c.flushMsTotal + c.tickMsTotal + (c.scanMsTotal || 0) : 0;
  const maxStep = c ? Math.max(c.flushMaxSliceMs, c.tickMaxSliceMs) : null;
  h += `<div class="caps" style="margin-top:22px">leaktrail's own cost ${tip("Measured in the app, not counting GC checks")}</div>
  <table class="kvt"><tr><td>JS time since attach (${t} s)</td><td class="num">${used.toFixed(1)} ms</td></tr><tr><td>Longest background step</td><td class="num">${maxStep == null ? '—' : maxStep.toFixed(2) + ' ms'}</td></tr><tr><td>During commits, total</td><td class="num">${c ? c.unmountMsTotal.toFixed(1) + ' ms' : '—'}</td></tr><tr><td>Steps over 1 ms</td><td class="num">${c ? c.slicesOver1ms - c.slicesOver1msWithGC : '—'}</td></tr><tr><td>Watching now</td><td class="num">${c ? num(c.watchesHeld) : '—'}</td></tr><tr><td>Installed in the app</td><td class="num">nothing</td></tr></table>`;
  $('checks').html = h;
}
function topCol() {
  const r = S.report;
  let h = `<div class="caps">Leaks${r ? ` · ${r.leaks.length} confirmed` : ''}${r && r.native && r.native.suspects ? ` · ${r.native.suspects.length} native` : ''}${r && r.leaks.length ? `<a class="lk" href="#/leak/${encodeURIComponent(r.leaks[0].id)}">Open →</a>` : ''}</div>`;
  if (S.check && S.check.state === 'error') h += `<div class="note red">Check failed: ${esc(S.check.error)}</div>`;
  if (!r && SAVED) h += `<div class="note">Suspects are signals, not proof. No Confirm was run before this report was saved.</div>`;
  else if (!r) h += `<div class="note">Suspects are signals, not proof. <button class="link" data-act="confirm">Confirm now</button> takes a heap snapshot of this app (it pauses ${pauseInfo().long}) and shows who holds each one.</div>`;
  else if (!r.leaks.length) h += `<div class="note">No leaks: everything closed so far is freed or held only by tools.</div>`;
  else {
    h += '<div style="margin-top:6px">';
    for (const l of r.leaks) h += `<a class="issue" href="#/leak/${encodeURIComponent(l.id)}"><div class="m"><b>${esc(l.component)}</b><span>${esc(l.type)} · ${esc(base(l.culprit.file))}${l.culprit.line ? ':' + l.culprit.line : ''}</span></div><div class="c"><b>${esc(heldShort(l))}</b><span>${kb(l.retainedBytes)}</span></div></a>`;
    h += '</div>';
  }
  if (r) {
    const dt = r.notLeaks.keptByDevTools, rt = r.notLeaks.reactTransient, dv = r.notLeaks.devBuildOnly || [];
    if (dv.length) {
      // one line per component: how many, and why only development builds keep them
      type DevGroup = { n: number, vars: Set<string>, fields: Set<string>, link: boolean };
      const by: Map<string|undefined,DevGroup> = new Map();
      for (const x of dv) {
        const k = lastName(x.componentPath), g = ((by.get(k) || by.set(k, { n: 0, vars: new Set(), fields: new Set(), link: false }).get(k)) as DevGroup);
        g.n += x.fibers;
        if (x.variable) g.vars.add(x.variable); else if (x.field) g.fields.add(x.field); else if (x.scopeLink) g.link = true;
      }
      const why = (g: DevGroup) => [g.vars.size ? `unused variable${g.vars.size > 1 ? 's' : ''} ${[...g.vars].map((v) => '<span class="mono">' + esc(v) + '</span>').join(', ')} kept by Hermes debug scopes` : '', g.fields.size ? `React dev field${g.fields.size > 1 ? 's' : ''} ${[...g.fields].map((v) => '<span class="mono">' + esc(v) + '</span>').join(', ')}` : '', g.link ? 'Hermes debug scope linked to the enclosing call' : ''].filter(Boolean).join('; ') || 'development-only reference';
      h += `<div class="note">Development build only (release builds do not keep these): ${[...by].map(([k, g]) => `${esc(k)} ×${g.n} — ${why(g)}`).join(' · ')}.</div>`;
    }
    const sf = r.stats && r.stats.snapshotRepair;
    if (sf && !sf.ok) h += `<div class="note red">The heap snapshot is inconsistent (${sf.extraEdges} edges without a node): retainer paths may be wrong. Run Confirm again.</div>`;
    const dw = r.stats && r.stats.devOnly;
    if (dw && dw.available === false) h += `<div class="note">Development-only references were not filtered (${esc(dw.reason)}): a path may exist only in development builds.</div>`;
    const wk = r.notLeaks.heldByWorklets || [];
    if (wk.length) h += `<div class="note">Not app leaks: kept by the worklet runtime until it collects garbage (callbacks handed to a worklet with scheduleOnRN / runOnJS, by your code or a library; nothing to clean up in your code): ${wk.map((x: NotLeak) => `${esc(lastName(x.componentPath))} ×${x.fibers} <span class="mono">${esc(base(x.file))}:${x.line}</span>`).join(', ')}.</div>`;
    if (dt.length || rt.length) h += `<div class="note">Not app leaks: ${dt.length ? `kept only by React DevTools (dev builds only): ${dt.map((x) => esc(lastName(x.componentPath))).join(', ')}. ` : ''}${rt.length ? `React internal, released on the next render: ${rt.map((x) => esc(lastName(x.componentPath))).join(', ')}.` : ''}</div>`;
    if (r.ignored && r.ignored.length) h += `<div class="note">Ignored (leaktrail.config.json): ${r.ignored.map((x: IgnoredLeak) => `<span class="mono">${esc(x.signature)}</span> — ${esc(x.reason)}`).join('; ')}</div>`;
  }
  $('top').html = h;
}
// Work after close: closed screens that keep doing things (setState, repeating timers)
function workCard() {
  const w = S.work;
  const busy = w ? w.screens.filter((x) => x.updates > 0) : [];
  const many = w ? w.timers.filter((t) => t.file && t.running > 1) : [];
  let h = `<div class="ct">Closed screens still working ${tip("Timers, subscriptions and setState that outlive their screen cost CPU and battery even when the memory is small.")}<span class="badge${busy.length || many.length ? ' red' : ''}">${w ? `${plural(busy.length, 'screen')} · ${num(w.intervalsRunning)} setInterval running` : SAVED ? 'not recorded' : 'waiting for the app'}</span></div>`;
  if (!w || (!busy.length && !many.length)) {
    $('work').html = h + `<div class="empty">Nothing keeps running after a screen closes. Timers, subscriptions and setState that outlive their screen show up here.</div>`;
    return;
  }
  const linked = (file: string|null, line: number|null) => (S.report ? S.report.leaks.find((l) => l.culprit.file === file && l.culprit.line === line) : null);
  if (busy.length) {
    h += `<table class="rt"><tr><th>Closed screen</th><th>Still receiving setState</th><th class="num">setState after close</th><th class="num">Per minute</th></tr>`;
    for (const x of busy) h += `<tr><td><b>${esc(x.screen)}</b></td><td class="wide">${x.components.map((c: { name: string; receiving: number; }) => `${esc(c.name)}${c.receiving > 1 ? ` <span class="gray">×${c.receiving}</span>` : ''}`).join(', ')}</td><td class="num" data-l="setState after close" style="color:${RED};font-weight:600">${num(x.updates)}</td><td class="num" data-l="per minute">${x.perMin ? '~' + num(x.perMin) : '—'}</td></tr>`;
    h += `</table>`;
  }
  if (many.length) {
    h += `<table class="rt" style="margin-top:12px"><tr><th>Repeating timer (setInterval)</th><th class="num">Copies running</th><th class="num">Oldest</th><th>Note</th></tr>`;
    for (const t of many) {
      const l = linked(t.file, t.line);
      h += `<tr><td class="mono">${esc(t.file)}:${t.line}</td><td class="num" data-l="copies" style="color:${RED};font-weight:600">${t.running}</td><td class="num" data-l="oldest">${Math.round((Date.now() - t.oldestAt) / 1000)} s</td><td class="gray wide">created again on each visit, never cleared${l ? ` · <a href="#/leak/${encodeURIComponent(l.id)}" style="color:${BLUE}">${esc(l.id)} ${esc(l.component)}</a>` : ''}</td></tr>`;
    }
    h += `</table>`;
  }
  h += `<div class="note">React never processes setState on a closed component: the call is wasted and the update stays queued in memory. Counts move on the app's next render. Measured in the app with pointer checks only; nothing is wrapped.</div>`;
  $('work').html = h;
}
// Ignore rules: leaks the team accepted, from leaktrail.config.json
function rulesCard() {
  const L = S.ignores || [];
  let h = `<div class="ct">Ignore rules<span class="badge">leaktrail.config.json</span></div>`;
  if (!L.length) h += `<div class="empty">No rules yet. A leak that is intended (an app-wide cache, a ticker) can be marked with <b>Ignore…</b> on its page, with a reason; it is saved here for the team and left out of the next checks.</div>`;
  else {
    h += `<table class="rt"><tr><th>Leak</th><th>Why it is intended</th></tr>`;
    for (const x of L) h += `<tr><td class="mono">${esc(x.signature || x.component || '—')}</td><td class="wide" data-l="why">${esc(x.reason || '—')}</td></tr>`;
    h += `</table><div class="note">To remove a rule, delete it from leaktrail.config.json.</div>`;
  }
  $('rules').html = h;
}
function nativeCard() {
  const n = S.native;
  if (n && n.platform === 'android') return androidNativeCard(n);
  let h = `<div class="ct">Native views<span class="badge">${n ? `iOS simulator · ${esc(n.bundle)}` : 'not running'}</span></div>`;
  if (!n) h += `<div class="empty">Native views React Native deleted but something still holds. iOS simulator: launch the app with <span class="mono">leaktrail native --launch</span> (nothing is added to the project). Android debug build: press Confirm (heap dump).</div>`;
  else {
    const heldN = n.suspects.reduce((a, x) => a + x.count, 0);
    h += `<div class="stats" style="grid-template-columns:repeat(4,minmax(0,1fr))"><div><div class="l">Deleted</div><div class="v">${num(n.deleted)}</div></div><div><div class="l">Pooled for reuse</div><div class="v">${num(n.pooled)}</div></div><div><div class="l">Freed</div><div class="v">${num(n.freed)}</div></div><div><div class="l">Held after ${n.graceS} s</div><div class="v${heldN ? ' r' : ''}">${heldN}</div></div></div>`;
    if (n.suspects.length) {
      h += `<table class="rt"><tr><th>View class</th><th>testID / nativeID</th><th class="num">Still alive</th><th class="num">Oldest</th><th>Note</th></tr>`;
      for (const x of n.suspects) h += `<tr><td class="mono">${esc(x.class)}</td><td data-l="testID">${esc(x.testID || '—')}<small>${esc(x.nativeID || '')}</small></td><td class="num" data-l="alive" style="color:${RED};font-weight:600">${x.count}</td><td class="num" data-l="oldest">${x.oldestS} s</td><td class="gray wide">${x.hasSuperview ? 'still attached to a superview' : 'held by native code (library, delegate or observer)'}</td></tr>`;
      h += `</table>`;
    }
    h += `<div class="note">Cost in the app: ${n.cost.hookMsTotal} ms during commits (max ${n.cost.hookMaxFrameMs} ms in a frame), ${n.cost.scanMsTotal} ms scanning every 2 s (max ${n.cost.scanMaxMs} ms).</div>`;
  }
  $('native').html = h;
}
function androidNativeCard(n: AndroidNative) {
  let h = `<div class="ct">Native views<span class="badge">Android · ${esc(n.app || '')}</span></div>`;
  if (n.skipped) h += `<div class="empty">Not checked: ${esc(n.skipped)}</div>`;
  else {
    const heldN = n.suspects.reduce((a, x) => a + x.count, 0);
    h += `<div class="stats" style="grid-template-columns:repeat(3,minmax(0,1fr))"><div><div class="l">React Native views in memory</div><div class="v">${num(n.viewsFromRN)}</div></div><div><div class="l">On screen or kept by React Native</div><div class="v">${num(n.liveInRN)}</div></div><div><div class="l">Deleted but still held</div><div class="v${heldN ? ' r' : ''}">${heldN}</div></div></div>`;
    if (n.suspects.length) {
      h += `<table class="rt"><tr><th>View</th><th>testID / component</th><th class="num">Held</th><th>Held by</th><th class="num">Memory</th></tr>`;
      for (const x of n.suspects) h += `<tr><td class="mono">${esc(x.class.split('.').pop())}<small>${esc(x.type.replace('native-', ''))}</small></td><td data-l="testID">${esc(x.testID || '—')}<small>${esc(x.component || '')}</small></td><td class="num" data-l="held" style="color:${RED};font-weight:600">${x.count}</td><td class="mono wide" data-l="held by">${esc(x.holder || 'native code')}</td><td class="num" data-l="memory">${(x.retainedBytes / 1024).toFixed(1)} KB${x.imageBytes ? `<small>+ about ${(x.imageBytes / 1048576).toFixed(1)} MB pictures</small>` : ''}</td></tr>`;
      h += `</table>`;
    }
    h += imagesPart(n);
    h += `<div class="note">From a heap dump taken at Confirm (debug build): ${(n.dump.bytes / 1e6).toFixed(0)} MB, the app paused ${(n.dump.pauseMs / 1000).toFixed(1)} s, ${((n.dump.ms + n.dump.parseMs) / 1000).toFixed(1)} s in all. Nothing runs in the app between Confirms.</div>`;
  }
  $('native').html = h;
}

// ===== App memory, grows every visit, pictures (docs/31) =====
const MB = (kb: number) => (Math.abs(kb) >= 1024 ? (kb / 1024).toFixed(1) + ' MB' : Math.round(kb) + ' KB');
const sgn = (kb: number) => (kb > 0 ? '+' : kb < 0 ? '−' : '') + MB(Math.abs(kb));
const MEM_LINES: Array<[keyof MemSample,string,string]> = [['totalKB', 'Whole app', '#141416'], ['nativeKB', 'Native heap', BLUE], ['bitmapsKB', 'Bitmaps', '#e0838a'], ['graphicsKB', 'Graphics', '#9b8ae6'], ['jsAllocKB', 'JS heap', '#8b8b93']];
// one kind's readings against its first one; readings without a value (the JS heap
// while the app was paused) are left out instead of drawn as a drop to zero
function memDeltas(M: Array<{ at: number; s: MemSample; }>, k: keyof MemSample) {
  const v: Array<[number,number]> = [];
  for (const m of M) { const x = m.s[k]; if (x != null) v.push([m.at, x]); }
  return v.map(([t, x]) => [t, x - v[0][1]]);
}
function memCard() {
  const M = S.mem || [], last = M[M.length - 1];
  let h = `<div class="ct">App memory ${tip('The whole app, read from outside it every 10 s (Android: dumpsys meminfo, iOS simulator: footprint). Nothing runs in the app and it never pauses. JS heap is the part React Native code uses; native heap and bitmaps are native modules and pictures.')}<span class="badge">${last ? `${esc(S.memPlatform === 'android' ? 'Android · dumpsys meminfo' : 'iOS simulator · footprint')} · every 10 s` : SAVED ? 'not recorded' : 'waiting for the app'}</span></div>`;
  if (!last) { $('memory').html = h + `<div class="empty">The app's whole memory by kind ${SAVED ? 'was not recorded in this report.' : 'shows here once an app is connected (Android emulator or device, iOS simulator).'}</div>`; return; }
  const shown = MEM_LINES.filter(([k]) => last.s[k] != null);
  h += `<div class="stats" style="grid-template-columns:repeat(${shown.length},minmax(0,1fr))">${shown.map(([k, l, c]) => `<div><div class="l"><i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${c};margin-right:6px"></i>${l}</div><div class="v">${MB((last.s[k] as number))}</div></div>`).join('')}</div>`;
  // small chart: each kind against its own first reading (so a 3 MB rise in a 250 MB app is visible)
  const W = Math.max(320, $('memory').clientWidth - 48), H = 130, t0 = M[0].at, t1 = Math.max(last.at, t0 + 30);
  const X = (t: number) => 64 + ((t - t0) / (t1 - t0)) * (W - 104);
  const deltas = shown.filter(([k]) => k !== 'graphicsKB' || last.s[k]).map(([k, , c]) => ({ k, c, pts: memDeltas(M, k) }));
  const hi = Math.max(1024, ...deltas.flatMap((d) => d.pts.map((p) => p[1]))), lo = Math.min(0, ...deltas.flatMap((d) => d.pts.map((p) => p[1])));
  const Y = (v: number) => 14 + (1 - (v - lo) / (hi - lo)) * (H - 34);
  let svg = `<svg width="${W}" height="${H}" style="display:block;margin-top:14px">`;
  for (const v of [lo, 0, hi].filter((v) => v === 0 || Math.abs(Y(v) - Y(0)) > 16)) svg += `<line x1="64" x2="${W - 40}" y1="${Y(v)}" y2="${Y(v)}" stroke="#efeff1"/><text x="58" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="#8b8b93">${v ? sgn(v) : '0'}</text>`;
  for (const c of S.screens) if (c.at >= t0 && c.at <= t1) svg += `<line x1="${X(c.at)}" x2="${X(c.at)}" y1="12" y2="${H - 18}" stroke="#e7e7ea" stroke-dasharray="2 3"/>`;
  for (const c of S.checks) if (c.at >= t0 && c.at <= t1) svg += `<line x1="${X(c.at)}" x2="${X(c.at)}" y1="12" y2="${H - 18}" stroke="#141416" stroke-width="1"/><rect x="${X(c.at) - 30}" y="0" width="60" height="16" rx="8" fill="#141416"/><text x="${X(c.at)}" y="12" font-size="10.5" fill="#fff" text-anchor="middle">Confirm</text>`;
  for (const d of deltas) svg += `<polyline fill="none" stroke="${d.c}" stroke-width="${d.k === 'totalKB' ? 2 : 1.6}" points="${d.pts.map((p) => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ')}"/>`;
  svg += `<text x="64" y="${H - 2}" font-size="11" fill="#8b8b93">${clock(t0)}</text><text x="${W - 40}" y="${H - 2}" font-size="11" fill="#8b8b93" text-anchor="end">${clock(last.at)}</text></svg>`;
  h += svg + `<div class="legend">change since the first reading · dashed lines are screen closes · Confirm on Android adds the heap dump's own memory</div>`;
  const T = S.memTrend || [];
  if (T.length) {
    const by: Map<string,MemGrowth[]> = new Map();
    for (const x of T) { if (!by.has(x.screen)) by.set(x.screen, []); (by.get(x.screen) as MemGrowth[]).push(x); }
    h += `<table class="rt" style="margin-top:14px"><tr><th>Goes up after every visit</th><th>Per visit</th><th class="num">Visits</th><th>Likely cause</th></tr>`;
    for (const [scr, xs] of by) {
      const js = xs.some((x) => x.jsAlsoGrows);
      h += `<tr><td><b>${esc(scr)}</b></td><td class="wide" data-l="per visit">${xs.map((x) => `${esc(x.label)} <b style="color:${RED}">${sgn(x.perVisitKB)}</b>`).join(' · ')}</td><td class="num" data-l="visits">${xs[0].visits}</td><td class="gray wide">${js ? 'JS objects: run Grows every visit below' : 'JS heap flat: native code or pictures (see Native views)'}</td></tr>`;
    }
    h += `</table>`;
  }
  h += `<div class="note">Observed, not proof: caches fill during the first visits, and emulator and simulator numbers differ from phones.</div>`;
  $('memory').html = h;
}
// Grows every visit (docs/31 §1, docs/32, mock/native-v1): one screen per check;
// every check stays in the list (newest first) so screens checked one after
// another sit side by side. Native: who keeps native memory (Android debug
// builds) or objects by class (iOS simulator with --ios-classes).
function growthCard() {
  const g = S.growth || {}, H = S.gHist;
  const state = S.gBusy === 'start' ? 'taking the first snapshot…' : g.state === 'running' || S.gBusy === 'check' ? 'checking…' : g.state === 'started' ? `first snapshot ${clock((g.at as number))}` : H.length ? `${plural(H.length, 'screen')} checked` : 'not started';
  const off = S.conn.state !== 'connected' || !!S.gBusy || g.state === 'running' || (S.check && S.check.state === 'running') ? ' disabled' : '';
  const bad = H.some((x) => x.growth.grows.length || (x.native && (x.native.rows.length || x.native.classes.length)));
  let h = `<div class="ct">Grows every visit ${tip('Open a screen, take the first snapshot, open and close the screen several times, then check. JavaScript: what gained at least one entry per visit. Native, on Android debug builds: memory allocated during the visits and still held after a Java GC, by the app code that allocated it. On the iOS simulator (leaktrail --ios-classes): native objects by class. Each snapshot pauses the app like Confirm.')}<span class="badge${bad ? ' red' : ''}">${state}</span></div>`;
  if (g.state === 'error' && g.error) h += `<div class="note" style="color:${RED}">${esc(g.error)}</div>`;
  if (g.state === 'started' || g.state === 'running') {
    const c = g.closes || [];
    h += `<div class="row" style="margin-top:14px;gap:10px"><span class="lead" style="font-size:14px">Open and close the screen 3 or more times, then</span><span style="flex:1"></span><label class="gray" style="font-size:13.5px">Visits <input id="gVisits" type="number" min="1" value="${S.gVisits || ''}" placeholder="auto" style="width:56px;height:32px;border:1px solid #dcdce0;border-radius:10px;padding:0 8px;font:inherit;margin-left:6px"></label><button class="dark sm" data-act="growth-check"${off}>Check</button></div>`;
    const rec = g.native === 'android' ? ' Recording native memory on the device (debug build, about 2% slower).' : g.native === 'ios' ? ' Native objects by class: each scan takes about 10 s, the app keeps running.' : '';
    h += `<div class="note" style="margin-top:10px">Closed since the first snapshot: ${c.map(([s, n]) => `<b>${esc(s)}</b> ${n}`).join(' · ') || 'none yet'}.${rec}</div>`;
    if (c.length > 1) h += `<div class="note" style="color:${RED}">${c.length} screens closed: one check covers all of them, so the per-visit numbers mix. Check one screen at a time; every check stays in the list below.</div>`;
  } else {
    if (!SAVED) h += `<div class="row" style="margin-top:14px;gap:10px"><span class="lead gray" style="font-size:14px;font-weight:400">Open the screen once first (caches fill on the first visit), then take the first snapshot.</span><span style="flex:1"></span><button class="out sm" data-act="growth-start"${off}>${H.length ? 'Check another screen' : 'Start'}</button></div>`;
  }
  for (const x of H) h += growthPart(x);
  $('growth').html = h;
}
function growthPart(r: GrowthHist) {
  const gr = (r.growth as Growth), n = r.native;
  let h = `<div class="ct" style="font-size:15px;margin-top:24px">${r.screen ? esc(r.screen) : '<span class="gray">Screen (visits entered by hand)</span>'} <span class="badge">${plural(r.visits || gr.steps, 'visit')} · ${clock(r.at)}${r.device ? ' · ' + esc(r.device) : ''}</span></div>`;
  h += `<div class="gsub">JavaScript</div>`;
  if (!gr.grows.length) h += `<div class="gray" style="font-size:13.5px;margin:6px 0 4px">Nothing gained an entry on every visit · JS heap after GC ${gr.heapGrowthPerVisit != null ? sgn(gr.heapGrowthPerVisit / 1024) : '—'} per visit</div>`;
  else {
    h += `<table class="rt"><tr><th>What grows</th><th>Where</th><th class="num">Entries</th><th class="num">Per visit</th><th>One entry</th></tr>`;
    for (const x of gr.grows) h += `<tr><td><b>${esc(x.kind)}</b><small>${x.path.some((p) => / module /.test(p)) ? 'module-level variable' : x.path.some((p) => /native code/.test(p)) ? 'kept by a timer or callback' : esc(x.holder)}</small></td><td class="mono wide" data-l="where">${esc(x.module || x.holder)}</td><td class="num" data-l="entries">${x.entriesBefore} → ${x.entriesAfter}</td><td class="num" data-l="per visit" style="color:${RED};font-weight:600">+${x.perVisit} · ${MB(x.bytesPerVisit / 1024)}</td><td class="mono gray wide" data-l="entry">${esc(x.sample || '—')}${x.closedComponents ? ' · holds closed screens' : ''}${x.nativeObjects ? ' · owns native objects: real size is in native memory' : ''}${x.wasEmpty ? ' · was empty at the start' : ''}</td></tr>`;
    h += `</table>`;
  }
  const dev = gr.devOnly.length ? `${gr.devOnly.length} more in development-build tools (${[...new Set(gr.devOnly.map((x) => x.devOnly))].join(', ')}), not your app. ` : '';
  if (dev || gr.grows.length) h += `<div class="note">${dev}JS heap after GC ${gr.heapGrowthPerVisit != null ? sgn(gr.heapGrowthPerVisit / 1024) : '—'} per visit. Each snapshot paused the app about ${secs(r.snapshotMs || 0)}.</div>`;
  if (n) {
    h += `<div class="gsub">Native <span class="gray" style="font-weight:400">· ${esc(n.how)}</span></div>`;
    if (n.rows.length) {
      h += `<table class="rt fx"><tr><th>Who keeps it</th><th>Kind</th><th class="num">Per visit</th><th>Started by</th></tr>`;
      for (const x of n.rows) h += `<tr><td><span class="mono"><b>${esc(x.owner)}</b></span><small class="mono">${esc(x.where)}</small>${x.stack ? `<small class="mono gray">${esc(x.stack)}</small>` : ''}</td><td class="wide" data-l="kind">${esc(x.kind)}${x.cache ? '<small>a cache: may stop at its limit</small>' : ''}</td><td class="num" data-l="per visit" style="color:${RED};font-weight:600">${esc(x.per)}</td><td class="wide" data-l="started by">${x.from ? `<span class="mono">${esc(x.from.cls)}</span>${x.from.pkg ? `<small class="mono gray">${esc(x.from.pkg)}</small>` : ''}` : '—'}</td></tr>`;
      h += `</table>`;
    }
    if (n.classes.length) {
      h += `<table class="rt fx"><tr><th>Class</th><th>From</th><th class="num">Objects</th><th class="num">Per visit</th></tr>`;
      for (const c of n.classes) h += `<tr><td class="mono"><b>${esc(c.cls)}</b><small>${esc(c.type)}</small></td><td class="mono wide" data-l="from">${esc(c.binary)}</td><td class="num" data-l="objects">${esc(c.objects)}</td><td class="num" data-l="per visit" style="color:${RED};font-weight:600">${esc(c.per)}</td></tr>`;
      h += `</table>`;
    }
    if (n.none) h += `<div class="gray" style="font-size:13.5px;margin:6px 0 4px">${esc(n.none)}</div>`;
    if (n.notes.length) h += `<div class="note">${n.notes.map(esc).join(' ')}</div>`;
  }
  return h;
}
function imagesPart(n: AndroidNative) {
  const im = n.images;
  if (!im || !im.count) return '';
  const kinds: Record<string,string> = { 'deleted-view': 'Kept by a deleted view', 'static-field': 'In a static field', 'image-cache': 'Image library cache', 'on-screen': 'On screen', other: 'Other' };
  let h = `<div class="ct" style="font-size:15px;margin-top:22px">Pictures (bitmaps) <span class="badge">${num(im.count)} · about ${(im.bytes / 1048576).toFixed(1)} MB</span></div>`;
  h += `<div class="stats" style="grid-template-columns:repeat(4,minmax(0,1fr))">${['deleted-view', 'static-field', 'image-cache', 'on-screen'].map((k) => `<div><div class="l">${kinds[k]}</div><div class="v${(k === 'deleted-view' || k === 'static-field') && im.byKind[k].count ? ' r' : ''}">${im.byKind[k].count ? `${im.byKind[k].count} · ${(im.byKind[k].bytes / 1048576).toFixed(1)} MB` : '0'}</div></div>`).join('')}</div>`;
  const rows = [...im.kept.map((x) => ({ ...x, why: kinds[x.kind] })), ...im.oversized.map((x) => ({ ...x, count: 1, holder: x.class, why: `drawn at ${x.view} px: decoded far larger` }))];
  if (rows.length) {
    h += `<table class="rt"><tr><th>Picture</th><th>Held by</th><th class="num">Count</th><th class="num">Memory (about)</th><th>Shown in</th></tr>`;
    for (const x of rows) h += `<tr><td class="mono">${esc(x.size)}<small>${esc(x.why)}</small></td><td class="mono wide" data-l="held by">${esc((x.holder || '').replace(/^.*\.(\w+ \.static)/, '$1'))}</td><td class="num" data-l="count" style="color:${RED};font-weight:600">${x.count}</td><td class="num" data-l="memory">${(x.bytes / 1048576).toFixed(1)} MB</td><td class="wide" data-l="shown in">${esc(x.testID || '—')}<small>${esc(x.component || '')}</small></td></tr>`;
    h += `</table>`;
  }
  h += `<div class="note">Sizes are width × height × 4 bytes. A picture decoded much larger than it is drawn wastes memory on every screen that shows it: resize it first, or use <span class="mono">resizeMethod="resize"</span>.</div>`;
  return h;
}

async function growthAct(which: 'start'|'check') {
  S.gBusy = which; mark();
  try {
    const r = await fetch('/api/growth/' + which + devQ(), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(which === 'check' ? { visits: Number(S.gVisits) || undefined } : {}) });
    if (!r.ok) toast((await r.json()).error);
  } catch (e) { toast(e instanceof Error ? e.message : String(e)); }
  S.gBusy = null; mark();
}
document.addEventListener('input', (ev) => { if ((ev.target as HTMLInputElement).id === 'gVisits') S.gVisits = (ev.target as HTMLInputElement).value; });

// ===== Leak detail =====
function buildLeak() {
  $('view').innerHTML = `<div class="top"><a href="#/live"><button class="back">${ic('back')}Back</button></a><span style="flex:1"></span><button id="copyLeak">${ic('copy')}Copy for agent</button></div><div id="leakBody"></div>`;
  $('copyLeak').onclick = () => { const l = curLeak(); if (l) copy(leakText(l), 'Copied this leak. Paste it into your agent.'); };
}
const curLeak: () => PageLeak|null|undefined = (): PageLeak|null|undefined => (S.report ? S.report.leaks.find((x) => x.id === R.id) : null);
function leakText(l: PageLeak) {
  return `leaktrail: memory leak in a React Native app (development build, Metro :${S.port})\n\n${l.id} ${l.component} [${l.type}] ${kb(l.retainedBytes)} — ${heldText(l)}\nwhere: ${l.componentPath}\nculprit: ${l.culprit.file}${l.culprit.line ? ':' + l.culprit.line : ''} — ${l.culprit.what}${madeAtText(l)}\npath: ${pathText(l.path, l.component)}\nhint: ${l.hint || '—'}\nsignature: ${l.signature}\n\nExplain the cause and propose a fix. Do not change code unless I ask.`;
}
function renderLeak() {
  const l = curLeak(), r = (S.report as PageReport); // set whenever l is
  const key = `${r ? r.at : ''}|${R.id}|${S.closes}|${S.gcs.length}`;
  if (key === viewKey) return;
  viewKey = key;
  if (!l) {
    $('leakBody').html = `<div class="empty">${r ? `${esc(R.id)} is not in the latest check (${clock(r.at)}).` : 'No check yet.'} <a href="#/live" style="color:${BLUE};font-weight:600">Back to ${SAVED ? 'Report' : 'Live'}</a></div>`;
    return;
  }
  const ps = [...S.paths.values()].filter((p) => p.name === l.component);
  // held over time for this component: closes up, frees down
  const ev = ps.flatMap((p) => [...p.closes.map(([at, n]) => [at, n]), ...p.frees.map(([at, n]) => [at, -n])]).sort((a, b) => a[0] - b[0]);
  let v = 0;
  const series = [[0, 0]];
  for (const [at, dn] of ev) { series.push([at, v]); v = Math.max(0, v + dn); series.push([at, v]); }
  const end = Math.max(r.at, now()); series.push([end, v]);
  const firstFlag = Math.min(...ps.map((p) => (p.flags[0] ? p.flags[0].at : Infinity)));
  const checkIdx = S.checks.filter((c) => c.state === 'done').findIndex((c) => c.report === r.__src) + 1;
  const nChecks = S.checks.filter((c) => c.state === 'done').length;
  const dw = r.stats && r.stats.devOnly;
  const W = Math.max(320, $('view').clientWidth - 120), H = 180;
  const ymax = Math.max(1, ...series.map((p) => p[1])), X = (t: number) => 30 + (t / end) * (W - 50), Y = (y: number) => 20 + (1 - y / ymax) * (H - 44);
  let d = ''; series.forEach((p, i) => { d += i ? `H${X(p[0]).toFixed(1)}V${Y(p[1]).toFixed(1)}` : `M${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`; });
  let s = `<svg width="${W}" height="${H}" style="display:block;margin-top:10px">`;
  const step = end > 1200 ? 300 : end > 600 ? 120 : end > 240 ? 60 : 15;
  for (let m = step; m <= end - 5; m += step) s += `<line x1="${X(m)}" x2="${X(m)}" y1="14" y2="${Y(0)}" stroke="#dedee2" stroke-dasharray="2 4"/><text x="${X(m)}" y="${H - 6}" text-anchor="middle">${clock(m)}</text>`;
  s += `<line x1="30" x2="${W - 20}" y1="${Y(ymax)}" y2="${Y(ymax)}" stroke="#e4e4e8" stroke-dasharray="5 4"/><text x="24" y="${Y(ymax) + 4}" text-anchor="end">${ymax}</text><text x="24" y="${Y(0) + 4}" text-anchor="end">0</text>`;
  s += `<path d="${d}L${X(end)} ${Y(0)}L${X(0)} ${Y(0)}Z" fill="rgba(217,58,63,.10)"/><path d="${d}" fill="none" stroke="${RED}" stroke-width="2"/><line x1="30" x2="${W - 20}" y1="${Y(0)}" y2="${Y(0)}" stroke="#e1e1e5"/>`;
  for (const c of S.checks.filter((c) => c.state === 'done')) s += `<line x1="${X(c.at)}" x2="${X(c.at)}" y1="20" y2="${Y(0)}" stroke="#141416" stroke-dasharray="2 3" opacity=".6"/><rect x="${X(c.at) - 21}" y="2" width="42" height="18" rx="9" fill="#141416"/><text x="${X(c.at)}" y="14.5" style="fill:#fff;font-weight:600;font-size:10.5px" text-anchor="middle">Check</text>`;
  s += '</svg>';
  // who holds it: culprit first, then the path from the GC roots, the middle folded
  const steps = (l.path || []).filter((x) => !(x.kind === 'scope' && !x.module) && !/^(ArrayStorage|HiddenClass|PropStorage|DictPropertyMap|Environment)/.test(x.name || ''));
  const stepLine = (x: PathStep) => x.kind === 'closure' ? `<span class="k">fn</span>${esc(x.name && x.name !== 'JSFunction' ? x.name : '(anonymous)')}  <u>${esc(x.file)}:${x.line}</u>` : x.kind === 'bound' ? `<span class="k">bound</span>setState` : x.name === 'FiberNode' ? `<span class="k">fiber</span><em>${esc(l.component)}</em>` : `<span class="k">${x.kind === 'synthetic' ? 'root' : 'object'}</span>${esc(x.name)}`;
  const head = steps.slice(0, 2), tail = steps.slice(-6), mid = steps.slice(2, -6);
  const pathHtml = steps.length <= 9 ? steps.map((x) => `<div class="ln">${stepLine(x)}</div>`).join('') : `${head.map((x) => `<div class="ln">${stepLine(x)}</div>`).join('')}<details><summary>${mid.length} more steps</summary>${mid.map((x) => `<div class="ln">${stepLine(x)}</div>`).join('')}</details>${tail.map((x) => `<div class="ln">${stepLine(x)}</div>`).join('')}`;
  const hb = l.culprit.heldBy;
  // functions on the path, by package
  const fns = (l.path || []).filter((x) => x.kind === 'closure');
  const byPkg = new Map(); for (const f of fns) { const k = pkgOf(f.file, l); byPkg.set(k, (byPkg.get(k) || 0) + 1); }
  const pk = [...byPkg].sort((a, b) => b[1] - a[1]);
  const nClosed = ps.reduce((a, p) => a + p.n, 0), nFreed = ps.reduce((a, p) => a + p.freed, 0);
  // this run: closes, the first GC that did not free it, the check
  const items = [];
  const cl = ps.flatMap((p) => p.closes).sort((a, b) => a[0] - b[0]);
  cl.forEach(([at, n], i) => items.push({ at, h: `<b>Closed</b>${cl.length > 1 ? ` (visit ${i + 1})` : ''}<span>${plural(n, 'instance')}</span>` }));
  const g = cl.length ? S.gcs.find((x) => x.at > cl[0][0]) : null;
  if (g) items.push({ at: g.at, h: `<b>${g.forced ? 'GC by leaktrail' : 'App GC'}</b><span>${num(g.heldBefore)} → ${num(g.heldBefore - g.freed)} closed components left · ${esc(l.component)} not freed</span>` });
  if (Number.isFinite(firstFlag)) items.push({ at: firstFlag, h: `<b>Flagged</b><span>${esc((ps.find((p) => p.flags[0] && p.flags[0].at === firstFlag) as PathRec).flags[0].signal)}</span>` });
  items.push({ at: r.at, h: `<b>Confirmed</b><span>${esc(heldText(l))} · path found in the heap snapshot</span>` });
  items.sort((a, b) => a.at - b.at);
  $('leakBody').html = `
  <div style="font-size:26px;font-weight:600;margin:20px 0 14px;letter-spacing:-.01em;overflow-wrap:anywhere">${esc(l.component)}</div>
  <div class="card cb">
    <div class="row" style="gap:8px"><span class="tag red">Confirmed</span><span class="tag">${esc(l.type)}</span><span class="tag">JS</span>${l.grows ? '<span class="tag red">grows every visit</span>' : ''}</div>
    <div style="font-size:17px;font-weight:600;margin:12px 0 0;line-height:1.4">${esc(l.culprit.what)}</div>
    ${s}
    <div class="stats" style="grid-template-columns:repeat(5,minmax(0,1fr))">
      <div><div class="l">Closed</div><div class="v">${num(l.closed ?? nClosed)}</div></div>
      <div><div class="l">Still held</div><div class="v r">${esc(heldShort(l))}</div></div>
      <div><div class="l">Retained</div><div class="v">${kb(l.retainedBytes)}</div></div>
      <div><div class="l">First flagged</div><div class="v">${Number.isFinite(firstFlag) ? clock(firstFlag) : '—'}</div></div>
      <div title="Whether a release build keeps the same reference: compared with the same Hermes compiler at -O, not run"><div class="l">Release build</div><div class="v">${dw && dw.available ? 'kept (inferred)' : 'not checked'}</div></div>
    </div>
  </div>
  <div class="gap" style="height:26px"></div>
  <div class="row" style="justify-content:space-between"><div><div class="h2">Check ${checkIdx || nChecks || 1} of ${Math.max(1, nChecks)} ${tip("The Confirm this leak comes from")}</div><div class="note" style="margin-top:2px">${clock(r.at)}${(S.checks.find((c) => c.report === r.__src) || {}).name ? ' · ' + esc((S.checks.find((c) => c.report === r.__src) as CheckRec).name) : ''} · snapshot ${kb(r.stats.snapshotBytes || 0)}${r.stats.appPause ? ` · JS paused ${secs(r.stats.appPause.maxBlockMs)}` : ''}</div></div></div>
  <div class="gap" style="height:12px"></div>
  <div class="stack">
    <div class="t">${ic('term')} Who holds it <button class="sm" data-act="copy-path">${ic('copy')}Copy</button></div>
    <div class="ln first"><span class="k">culprit</span><em>${esc(l.culprit.file)}${l.culprit.line ? ':' + l.culprit.line : ''}</em></div>
    ${madeAt(l, r)}
    ${hb ? `<div class="ln"><span class="k">kept by</span>${esc(hb.function || '')}  <u>${esc(hb.file)}${hb.line ? ':' + hb.line : ''}${hb.package ? ' · ' + esc(hb.package) : ''}${hb.variable ? ' · via ' + esc(hb.variable) : ''}</u></div>` : ''}
    <div class="ln"><span class="k">where</span>${esc(l.componentPath)}</div>
    <div class="ln" style="margin-top:10px"><u>path from the GC roots (${steps.length} steps)</u></div>
    ${pathHtml}
  </div>
  <div class="gap"></div>
  <div class="card list">
    <div class="h">${ic('warn')} How to fix</div>
    <div class="it"><div class="m">${esc(l.hint || '—')}</div></div>
    <div class="it"><div class="m"><span class="mono" style="color:var(--mid)">${esc(l.signature)}</span></div><button class="sm out" data-act="ignore" data-sig="${esc(l.signature)}">Ignore…</button></div>
  </div>
  <div class="gap"></div>
  <div class="card list">
    <div class="h">${ic('clock')} In this session <a href="#/timeline"><button class="sm">${tlName()} →</button></a></div>
    ${items.map((x) => `<div class="it"><div class="m">${x.h}</div><div class="w">${clock(x.at)}</div></div>`).join('')}
  </div>
  <div class="gap" style="height:26px"></div>
  <div class="h2" style="margin-bottom:12px">Breakdown ${tip("From the retainer path in the heap snapshot and from watching the app")}</div>
  <div class="bk">
    <div class="card"><div class="h">${ic('bars')} Functions on the path</div>
      ${pk.length ? pk.map(([k, n]) => `<div class="bar"><div class="lab">${esc(k)}<span>${n} · ${Math.round((n / fns.length) * 100)}%</span></div><div class="tr"><i style="width:${(n / fns.length) * 100}%"></i></div></div>`).join('') : '<div class="bar"><div class="lab gray">no functions on the path</div></div>'}
    </div>
    <div class="card"><div class="h">${ic('bars')} Instances</div>
      <div class="bar"><div class="lab">Still held<span>${num(Math.max(0, nClosed - nFreed))} of ${num(nClosed)}</span></div><div class="tr"><i style="width:${nClosed ? ((nClosed - nFreed) / nClosed) * 100 : 0}%;background:${RED}"></i></div></div>
      <div class="bar"><div class="lab">Freed<span>${num(nFreed)} of ${num(nClosed)}</span></div><div class="tr"><i style="width:${nClosed ? (nFreed / nClosed) * 100 : 0}%"></i></div></div>
    </div>
  </div>`;
}

// ===== Timeline / E2E run =====
const TL: Array<{ k: string; label: string; icon: keyof typeof ICON; }> = [
  { k: 'close', label: 'Screens closed', icon: 'close' },
  { k: 'gc', label: 'GCs', icon: 'gc' },
  { k: 'check', label: 'Checks', icon: 'search' },
  { k: 'flag', label: 'Suspects and leaks', icon: 'warn' },
  { k: 'relaunch', label: 'Reloads and relaunches', icon: 'relaunch' },
  { k: 'reset', label: 'Resets', icon: 'reset' },
  { k: 'run', label: 'Run and connection', icon: 'play' },
];
/** One row of the timeline. go: where clicking it leads. */
type TlEvent = { k: string, at: number, icon: keyof typeof ICON, t: string | undefined, d?: string, sub?: string, tag: string, red?: boolean, go?: string | null };
function timelineEvents(): TlEvent[] {
  const E: TlEvent[] = [];
  for (const a of S.attaches) E.push({ k: 'run', at: a.at, icon: 'plug', t: 'Connected', sub: a.device || '', tag: 'Connect' });
  for (const x of S.e2eLog) {
    if (x.state === 'running') E.push({ k: 'run', at: x.at, icon: 'play', t: 'Runner started', sub: cmdShort(x.command), tag: 'E2E' });
    if (x.state === 'runner-exit') E.push({ k: 'run', at: x.at, icon: 'play', t: 'Runner finished', d: `exit ${x.code}`, tag: 'E2E', red: !!x.code });
    if (x.state === 'done') E.push({ k: 'run', at: x.at, icon: x.code ? 'warn' : 'play', t: x.code ? `Run failed · exit ${x.code}` : 'Run passed', sub: `${plural(x.checks, 'check')}${x.failing ? ` · ${plural(x.failing, 'leak')}` : ''}`, tag: 'Result', red: !!x.code });
  }
  for (const r of S.reloads) E.push({ k: 'relaunch', at: r.at, icon: 'relaunch', t: /closed|relaunch/.test(r.why || '') ? 'App closed or relaunched' : 'App reloaded', sub: r.why, tag: 'Relaunch' });
  for (const r of S.resetsList) E.push({ k: 'reset', at: r.at, icon: 'reset', t: 'Record cleared', sub: r.why, tag: 'Reset' });
  for (const c of S.screens) E.push({ k: 'close', at: c.at, icon: 'close', t: c.screen, d: num(c.n), sub: c.n === 1 ? 'component unmounted' : 'components unmounted', tag: 'Screen closed' });
  const flags = [...S.paths.values()].flatMap((p) => p.flags.map((f) => ({ ...f, name: p.name })));
  for (const g of S.gcs) {
    if (g.forced) continue; // shown as the check that ran it
    if (!g.heldBefore) continue; // nothing closed was waiting: says nothing
    const nf = flags.filter((f) => f.signal === 'held after GC' && f.at >= g.at && f.at - g.at < 1.5);
    E.push({ k: 'gc', at: g.at, icon: 'gc', t: 'App GC', d: `${num(g.heldBefore)} → ${num(g.heldBefore - g.freed)}`, sub: nf.length ? `${nf.map((f) => f.name).join(', ')} not freed` : '', tag: 'GC', red: nf.length > 0 });
  }
  for (const f of flags) if (f.signal !== 'held after GC') E.push({ k: 'flag', at: f.at, icon: 'warn', t: f.name, sub: f.signal, tag: 'Suspect', red: true });
  for (const q of S.quicks) E.push({ k: 'check', at: q.at, icon: 'gc', t: q.auto ? 'Auto check' : 'Check now', d: q.pause ? `JS paused ${num(q.pause.maxBlockMs)} ms` : '', sub: `one GC · ${num(q.held ?? 0)} still held`, tag: 'GC by leaktrail' });
  for (const c of S.checks) {
    const r = c.report;
    E.push({ k: 'check', at: c.at, icon: 'search', t: `Confirm${c.name ? ' · ' + c.name : ''}`, d: r && r.stats.totalMs ? secs(r.stats.totalMs) : c.state === 'running' ? 'running…' : '', sub: r ? `JS paused ${r.stats.appPause ? secs(r.stats.appPause.maxBlockMs) : '—'}${r.native && r.native.dump ? ` · native dump ${secs(r.native.dump.pauseMs)}` : ''} · snapshot ${kb(r.stats.snapshotBytes || 0)}` : c.state === 'error' ? c.error : '', tag: 'Check', red: c.state === 'error' });
    if (r) E.push({ k: 'flag', at: (c.end as number), icon: 'warn', t: r.leaks.length ? plural(r.leaks.length, 'leak') : 'No leaks', d: r.leaks.map((l) => l.component).join(' · '), tag: 'Result', red: r.leaks.length > 0, go: r.leaks.length ? `#/leak/${encodeURIComponent(r.leaks[0].id)}` : null });
  }
  return E.sort((a, b) => a.at - b.at);
}
function buildTimeline() {
  $('view').innerHTML = `<div class="top"><h1 id="tlTitle"></h1><button id="handoff">${ic('copy')}Copy for agent</button></div><div class="gap"></div><div class="card summ" id="tlSumm"></div><div class="tl"><div class="card filter" id="tlFilter"></div><div class="evs" id="tlList"></div></div>`;
  $('handoff').onclick = handoff;
}
function renderTimeline() {
  const E = timelineEvents();
  const key = `${E.length}|${E.length ? E[E.length - 1].at : 0}|${JSON.stringify(S.tlHide)}|${S.e2e ? S.e2e.state : ''}|${S.conn.state}|${Math.floor(now() / 5)}`;
  if (key === viewKey) return;
  viewKey = key;
  const e2e = S.e2eMode || S.e2e;
  const start = S.e2eLog[0] ? S.e2eLog[0].at : 0;
  const end = S.e2e && S.e2e.state === 'done' ? S.e2eLog[S.e2eLog.length - 1].at : now();
  $('tlTitle').textContent = tlName();
  const st = S.e2e ? (S.e2e.state === 'done' ? (S.e2e.code ? `<span class="tag red">exit ${S.e2e.code}${S.e2e.failing ? ` · ${plural(S.e2e.failing, 'leak')}` : ''}</span>` : '<span class="tag green">passed</span>') : '<span class="tag blue">running</span>') : `<span class="tag ${S.conn.state === 'connected' ? 'green' : ''}">${S.conn.state === 'connected' ? 'connected' : esc(S.conn.state)}</span>`;
  const dev = S.conn.info ? S.conn.info.device : S.attaches.length ? S.attaches[S.attaches.length - 1].device : '';
  const doneChecks = S.checks.filter((c) => c.state === 'done').length;
  $('tlSumm').html = `<h2>${e2e ? 'Run' : 'Session'} from ${esc(dateTime(start))}</h2><div class="row" style="margin-top:12px;gap:8px">${st}${S.e2e && S.e2e.command ? `<span class="tag" title="${esc(S.e2e.command)}">${esc(cmdShort(S.e2e.command))}</span>` : ''}${dev ? `<span class="tag">${esc(dev)}</span>` : ''}<span class="tag">${Math.max(0, Math.round(end - start))} s</span><span class="tag">${plural(doneChecks, 'check')}</span><span class="tag">${plural(S.screens.length, 'screen')} closed</span></div>`;
  $('tlFilter').html = `<div class="l">Filter</div><div class="fs">${TL.map((f) => `<div class="f${S.tlHide[f.k] ? ' off' : ''}" data-tl="${f.k}">${ic(f.icon)}${f.label}<span>${E.filter((e) => e.k === f.k).length}</span></div>`).join('')}</div>`;
  const shown = E.filter((e) => !S.tlHide[e.k]);
  const LIMIT = 400, cut = Math.max(0, shown.length - LIMIT);
  const T = (at: number) => { const v = at - start; return `T${v < 0 ? '−' : '+'}${Math.abs(v) < 10 ? Math.abs(v).toFixed(1) : Math.round(Math.abs(v))}s`; };
  let h = '<div class="rail"></div>';
  if (cut) h += `<div class="ev"><div></div><div></div><div class="later">… ${num(cut)} earlier records</div></div>`;
  let prev = null;
  for (const e of shown.slice(cut)) {
    if (prev != null && e.at - prev >= 3) h += `<div class="ev"><div></div><div></div><div class="later">${(e.at - prev).toFixed(1)}s later</div></div>`;
    prev = e.at;
    h += `<div class="ev"><div class="ic">${ic(e.icon)}</div><div class="tm" title="${clock(e.at)}">${T(e.at)}</div><div class="box${e.red ? ' red' : ''}${e.go ? ' go' : ''}"${e.go ? ` data-go="${e.go}"` : ''}><div class="m"><b>${esc(e.t)}</b>${e.d ? ` <span class="d">${esc(e.d)}</span>` : ''}${e.sub ? `<span class="sub">${esc(e.sub)}</span>` : ''}</div><span class="tag${e.red ? ' red' : ''}">${esc(e.tag)}</span>${e.go ? '<span class="chev"></span>' : ''}</div></div>`;
  }
  if (!shown.length) h += `<div class="empty">Nothing yet. Use the app: connections, screen closes, GCs and checks show up here as they happen.</div>`;
  $('tlList').html = h;
}

function render() {
  dirty = false;
  if (R.v === 'devices' && G.hello && !many()) { location.hash = '#/live'; return; }
  if (built !== R.v) { ({ live: buildLive, leak: buildLeak, timeline: buildTimeline, devices: buildDevices })[R.v](); built = R.v; }
  sidebar(); tab();
  if (R.v === 'live') renderLive(); else if (R.v === 'leak') renderLeak(); else if (R.v === 'devices') renderDevices(); else renderTimeline();
}
setInterval(() => { if (R.v !== 'leak') mark(); }, 1000); // the "now" end of the chart moves
(function loop() { if (dirty) render(); requestAnimationFrame(loop); })();

// explanation boxes for the "i" icons
function showTip(b: HTMLElement, pinned: boolean) {
  let el = $('tip');
  if (!el) { el = (document.createElement('div') as El); el.id = 'tip'; el.className = 'tip'; el.setAttribute('role', 'tooltip'); document.body.appendChild(el); }
  if (tipFor && tipFor !== b) tipFor.classList.remove('on');
  tipFor = b; tipPinned = pinned; b.classList.add('on');
  el.textContent = (b.dataset.tip as string);
  const r = b.getBoundingClientRect();
  el.style.left = Math.max(8, Math.min(r.left - 8, innerWidth - el.offsetWidth - 8)) + 'px';
  const below = r.bottom + 6;
  el.style.top = (below + el.offsetHeight > innerHeight - 8 ? r.top - el.offsetHeight - 6 : below) + 'px';
}
function hideTip() { const el = $('tip'); if (el) el.remove(); if (tipFor) tipFor.classList.remove('on'); tipFor = null; tipPinned = false; }
document.addEventListener('mouseover', (ev) => { const b = (ev.target as Element).closest && ((ev.target as Element).closest('.q') as HTMLElement | null); if (b && !tipPinned) showTip(b, false); });
document.addEventListener('mouseout', (ev) => { const b = (ev.target as Element).closest && ((ev.target as Element).closest('.q') as HTMLElement | null); if (b && !tipPinned && !b.contains((ev.relatedTarget as Node | null))) hideTip(); });
document.addEventListener('click', (ev) => {
  const b = ((ev.target as Element).closest('.q') as HTMLElement | null);
  if (b) { ev.stopPropagation(); if (tipFor === b && tipPinned) hideTip(); else showTip(b, true); return; }
  if (tipPinned && !(ev.target as Element).closest('#tip')) hideTip();
}, true);
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') hideTip(); });
window.addEventListener('scroll', () => tipFor && hideTip(), { passive: true });

// GC marker popover
document.addEventListener('mousemove', (ev) => {
  const g = (ev.target as Element).closest && ((ev.target as Element).closest('.gcm') as SVGElement | null);
  let pop = $('pop');
  if (!g) { if (pop) pop.remove(); return; }
  const gc = S.gcs[+(g.dataset.i as string)];
  if (!pop) { pop = (document.createElement('div') as El); pop.id = 'pop'; pop.className = 'pop'; document.body.appendChild(pop); }
  pop.style.left = Math.min(ev.clientX + 14, innerWidth - 260) + 'px'; pop.style.top = ev.clientY + 14 + 'px';
  pop.html = `<b>${gc.forced ? 'GC by leaktrail' : 'App GC'}</b> · ${clock(gc.at)}<br>${gc.forced ? 'Auto check while the app was idle, or Check now' : 'Run by the app itself (not leaktrail)'}<br><b>${num(gc.freed)}</b> freed · <b>${num(gc.heldBefore - gc.freed)}</b> still held`;
});

// actions
/** toast keeps its hide timer on itself. */
type Timer = typeof toast & { h?: ReturnType<typeof setTimeout> };
function toast(t: string) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout((toast as Timer).h); (toast as Timer).h = setTimeout(() => el.classList.remove('on'), 2600); }
async function copy(text: string, msg: string) { await navigator.clipboard.writeText(text); toast(msg); }
async function quickNow() {
  const st = S;
  st.quickRunning = true; mark();
  try {
    const r = await fetch('/api/quick' + devQ(), { method: 'POST' });
    const d = await r.json();
    if (!r.ok) toast(d.error); else toast(`Checked: ${d.held} still held after a GC · JS thread blocked ${d.pause ? num(d.pause.maxBlockMs) : '?'} ms`);
  } finally { st.quickRunning = false; mark(); }
}
async function confirmNow() {
  const r = await fetch('/api/check' + devQ(), { method: 'POST' });
  if (!r.ok) toast((await r.json()).error);
}
function handoff() {
  const sus = [...S.paths.values()].filter((p) => flagged(p) > 0 && !resolved(p)).map((p) => `- ${p.name} (${p.screen}): ${flagged(p)} of ${p.n} still held, ${p.signal} — ${p.path}`);
  const lk = S.report ? S.report.leaks.map((l) => `- ${l.id} ${l.component} [${l.type}] ${kb(l.retainedBytes)} — culprit ${l.culprit.file}${l.culprit.line ? ':' + l.culprit.line : ''} (${l.culprit.what}); path: ${pathText(l.path, l.component)}; signature ${l.signature}`) : [];
  const w = S.work;
  const wk = w ? [...w.screens.filter((x) => x.updates > 0).map((x) => `- ${x.screen}: ${x.updates} setState after close (~${x.perMin}/min) on ${x.components.map((c: { name: string; }) => c.name).join(', ')}`), ...w.timers.filter((t) => t.file && t.running > 1).map((t) => `- setInterval at ${t.file}:${t.line}: ${t.running} copies running, never cleared`)] : [];
  const mt = (S.memTrend || []).map((x) => `- ${x.screen}: ${x.label} +${Math.round(x.perVisitKB)} KB per visit over ${x.visits} visits${x.jsAlsoGrows ? '' : ' (JS heap flat: native code or pictures)'}`);
  const gr = S.growth && S.growth.report ? (S.growth.report.growth as Growth).grows.map((x) => `- ${x.kind} in ${x.module || x.holder}: ${x.entriesBefore} → ${x.entriesAfter} entries (+${x.perVisit}/visit, ${kb(x.bytesPerVisit)}/visit), entry ${x.sample || '?'}${x.nativeObjects ? ', entries own native objects (size here is the JS side only)' : ''}${x.wasEmpty ? ', was empty at the start (may be a cache still filling)' : ''}`) : [];
  const run = S.e2e ? `E2E run: ${cmdShort(S.e2e.command)}${S.e2e.state === 'done' ? ` (exit ${S.e2e.code})` : ' (running)'}\n\n` : '';
  const text = `leaktrail session (React Native app on Metro :${S.port})\n\n${run}${wk.length ? `Closed screens still working:\n${wk.join('\n')}\n\n` : ''}${mt.length ? `App memory that goes up every visit (observed, not proof):\n${mt.join('\n')}\n\n` : ''}${gr.length ? `JS memory that grows every visit (observed, not proof):\n${gr.join('\n')}\n\n` : ''}${lk.length ? `Confirmed leaks:\n${lk.join('\n')}\n\n` : S.report ? 'Confirmed leaks: none\n\n' : ''}${sus.length ? `Live suspects (not proof; confirm with leaktrail_check):\n${sus.join('\n')}` : 'No live suspects.'}\n\nReport each leak to me (where, type, size, evidence). Do not change code unless I ask.`;
  copy(text, 'Copied. Paste it into your agent.');
}
document.addEventListener('click', async (ev) => {
  const dv = ((ev.target as Element).closest('[data-dev]') as HTMLElement | null);
  if (dv) { selectDev((dv.dataset.dev as DevId)); if (R.v === 'devices' || R.v === 'leak') location.hash = '#/live'; return; }
  const go = ((ev.target as Element).closest('[data-go]') as HTMLElement | null);
  if (go) { location.hash = (go.dataset.go as string); return; }
  const f = ((ev.target as Element).closest('[data-tl]') as HTMLElement | null);
  if (f) { S.tlHide[(f.dataset.tl as string)] = !S.tlHide[(f.dataset.tl as string)]; viewKey = ''; mark(); return; }
  const nav = (ev.target as Element).closest('a[href^="#/live/"]');
  if (nav && location.hash === nav.getAttribute('href')) { R.scrolled = false; mark(); }
  const b = ((ev.target as Element).closest('[data-act]') as HTMLElement | null);
  if (!b) return;
  if (b.dataset.act === 'confirm') confirmNow();
  if (b.dataset.act === 'quick') quickNow();
  if (b.dataset.act === 'growth-start') growthAct('start');
  if (b.dataset.act === 'growth-check') growthAct('check');
  if (b.dataset.act === 'copy-path') { const l = curLeak(); if (l) copy(`${l.culprit.file}${l.culprit.line ? ':' + l.culprit.line : ''} — ${l.culprit.what}${madeAtText(l)}\n${pathText(l.path, l.component)}`, 'Copied the culprit and the path.'); }
  if (b.dataset.act === 'ignore') {
    const reason = prompt(`Accept ${b.dataset.sig}?\nWhy is it intended? (saved in leaktrail.config.json for the team)`);
    if (!reason) return;
    const r = await fetch('/api/ignore', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ signature: b.dataset.sig, reason }) });
    toast(r.ok ? 'Saved. It stays out of the next checks.' : (await r.json()).error);
  }
});

// stream
const es = new EventSource('/events');
es.onmessage = (m) => {
  const d: ServerMsg = JSON.parse(m.data);
  if (d.type === 'hello') {
    if (G.hello) return location.reload();
    G.hello = true; T0 = Date.now() - d.at * 1000;
    Object.assign(G, { port: d.port, ports: d.ports || [d.port], multi: !!d.multi, ignoreN: d.ignore, ignores: d.ignoreList || [], auto: d.auto, e2eMode: d.e2e });
    Object.assign(S0, { port: d.port, ignoreN: d.ignore, ignores: d.ignoreList || [], auto: d.auto, e2eMode: d.e2e });
    return mark();
  }
  if (d.type === 'ports') { G.portState = d.ports; return mark(); }
  if (d.type === 'device') { stateOf(d.dev, d.port); return mark(); }
  // messages about one app go to its state; the rest (auto, ignore rules, bye, E2E) to every app's
  if (d.dev) withS(stateOf(d.dev), () => handle(d));
  else for (const st of allStates()) withS(st, () => handle(d));
  S = cur();
  mark();
};
function stateOf(dev: DevId, port?: number) {
  let st = SS.get(dev);
  if (!st) {
    st = newState(dev, port || G.port);
    SS.set(dev, st);
    if (!SEL || (!SS.has(SEL) && SEL !== WANT)) SEL = dev;
    if (S !== cur()) { built = null; viewKey = ''; }
    S = cur();
  }
  return st;
}
/** handle keeps its reload poller on itself (after bye). */
type Poller = typeof handle & { polling?: ReturnType<typeof setInterval> };
function handle(d: ServerMsg) {
  // pause times are measured inside the app, which any device on Metro's network can be:
  // they are only ever numbers here, never markup
  const m = d as any;
  if (m.pause) m.pause.maxBlockMs = ms(m.pause.maxBlockMs);
  const st = m.report && m.report.stats;
  if (st && st.appPause) st.appPause.maxBlockMs = ms(st.appPause.maxBlockMs);
  if (m.report && m.report.native && m.report.native.dump) m.report.native.dump.pauseMs = ms(m.report.native.dump.pauseMs);
  if (d.type === 'auto') S.auto = d.on;
  else if (d.type === 'autoState') S.autoState = d.state;
  else if (d.type === 'ev') apply(d.ev);
  else if (d.type === 'conn') {
    S.conn = { ...d, since: d.state === 'connected' ? d.at : S.conn.since };
    if (d.info) S.lastInfo = d.info;
    if (d.state === 'connected') { S.cost = null; if (!d.reloaded) { S.attaches.push({ at: d.at, device: d.info ? d.info.device : d.device }); S.mem = []; S.memTrend = []; } }
    if (d.reloaded && S.growth && S.growth.state === 'started') S.growth = { ...S.growth, state: 'error', error: 'The app reloaded: the first snapshot is gone. Start again.' };
    if (d.reloaded || d.state === 'reconnecting') {
      forget(d.at, d.reloaded || d.reason);
      if (!S.e2eMode) S.report = null; // an E2E run keeps each check's result across relaunches
    }
  }
  else if (d.type === 'reset') { S.resets = (S.resets || 0) + 1; S.resetsList.push({ at: d.at, why: d.why }); forget(d.at, d.why, 'reset'); }
  else if (d.type === 'e2e') {
    S.e2e = { ...S.e2e, ...d };
    S.e2eLog.push(d);
    if (d.state === 'checked') S.e2eChecks.push(d);
  }
  else if (d.type === 'cost') S.cost = d.cost;
  else if (d.type === 'native') S.native = d.native;
  else if (d.type === 'work') S.work = d.work;
  else if (d.type === 'mem') { S.mem.push({ at: d.at, s: d.sample }); if (S.mem.length > 1500) S.mem.splice(0, 300); S.memPlatform = d.platform; }
  else if (d.type === 'memtrend') S.memTrend = d.items;
  else if (d.type === 'growth') S.growth = { ...(S.growth || {}), ...d, report: (d as GrowthState).report || (d.state === 'started' ? null : (S.growth || {}).report) };
  if (d.type === 'growth' && d.state === 'done' && d.report) S.gHist.unshift({ ...d.report, at: d.at, snapshotMs: (S.growth || {}).snapshotMs });
  else if (d.type === 'check') {
    S.check = d;
    let c = S.checks.find((x) => x.id === d.id);
    if (!c) S.checks.push((c = { id: d.id, at: d.at, name: d.name }));
    c.state = d.state; c.error = d.error;
    if (d.pause) c.pause = d.pause;
    if (d.state === 'done') {
      // a done check always carries its report (ui-server.ts)
      c.end = d.at; c.report = d.report;
      S.report = { ...d.report, at: d.at, __src: d.report };
      if (d.report.stats.appPause) S.lastPause = d.report.stats.appPause.maxBlockMs;
      S.snapshots++;
      S.pausedMs += (d.report.stats.appPause ? d.report.stats.appPause.maxBlockMs : 0) + (d.report.native && d.report.native.dump ? d.report.native.dump.pauseMs : 0);
    }
  }
  else if (d.type === 'ignored') { S.ignoreN = d.count; if (d.list) S.ignores = d.list; }
  else if (d.type === 'bye') {
    // leaktrail stopped (the E2E run ended): keep these results on screen and
    // follow the next run once a new leaktrail serves this address
    es.close();
    S.conn = { state: 'reconnecting', reason: S.e2e ? 'E2E run ended' : 'leaktrail stopped' };
    if (!(handle as Poller).polling) (handle as Poller).polling = setInterval(() => fetch('/', { cache: 'no-store' }).then((r) => r.ok && (clearInterval((handle as Poller).polling), location.reload())).catch(() => {}), 2000);
  }
  else if (d.type === 'quick') {
    S.lastQuick = d; S.quicks.push(d);
    const p = d.pause ? d.pause.maxBlockMs : 0;
    S.quickN = (S.quickN || 0) + 1; S.quickBlocked = (S.quickBlocked || 0) + p; S.quickMax = Math.max(S.quickMax || 0, p); S.pausedMs += p;
  }
}
es.onerror = () => { for (const st of allStates()) st.conn = { state: 'reconnecting', reason: st.e2e ? 'E2E run ended' : 'leaktrail ui stopped' }; mark(); };
