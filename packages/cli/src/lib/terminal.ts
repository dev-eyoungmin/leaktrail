// The terminal side of `leaktrail` / `leaktrail ui` (mock/terminal-v2, approved
// 12-15). It follows the same messages the dashboard page gets:
//   - top: the mark (its drop drips while waiting for the app, settles once
//     connected, turns red while a suspect or leak is open), then Dashboard /
//     App / Confirm rows
//   - below: one line per thing worth knowing (closed, checked, suspect, leak...)
//   - keys: o dashboard, c check now, s confirm, a copy for agent, q quit
// Not a terminal (pipe, CI): the same lines, plain, no keys and no animation.
// NO_COLOR: no colors.
import { execFile, spawn } from 'node:child_process';
import { LOGO } from './logo.ts';
import { pauseEstimateMs } from './core.ts';
import { asError } from './errors.ts';
import type { AppInfo, EvItem, MemSample, RuntimeEv, ServerMsg, UiServer } from './types.ts';
import type { Growth, GrowthItem, NativeClassRow, NativeRow, NativeRows, Report } from './format.ts';

const FRAME_MS = 70;
const SGR = ({ b: '1', d: '90', r: '91', g: '92', k: '1', m: '', dw: '90', dn: '1', dr: '91', u: '4' } as Record<string, string>);
const clock = () => new Date().toTimeString().slice(0, 8);
const kb = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const base = (f: string|null|undefined) => String(f || '').split('/').slice(-2).join('/');
const screenOf = (path: string) => { const s = String(path).split(' > '); for (let i = s.length - 1; i >= 0; i--) if (/Screen$/.test(s[i])) return s[i]; return s[Math.max(0, s.length - 2)] || s[0]; };

/** Copies text to the system clipboard (macOS, Windows, Linux with wl-copy or xclip). */
function toClipboard(text: string) {
  const cmd: [string,string[]] = process.platform === 'darwin' ? ['pbcopy', []] : process.platform === 'win32' ? ['clip', []] : process.env.WAYLAND_DISPLAY ? ['wl-copy', []] : ['xclip', ['-selection', 'clipboard']];
  return new Promise((resolve) => {
    try {
      const p = spawn(cmd[0], cmd[1], { stdio: ['pipe', 'ignore', 'ignore'] });
      p.on('error', () => resolve(false));
      p.on('close', (code) => resolve(code === 0));
      p.stdin.end(text);
    } catch { resolve(false); }
  });
}
// Metro answers /status with "packager-status:running"
const metroUp = (port: number) => new Promise<boolean>((r) => execFile('curl', ['-s', '-m', '1', `http://127.0.0.1:${port}/status`], (e, out) => r(!e && /running/.test(out || ''))));

const mbk = (k: number, round?: boolean) => (Math.abs(k) >= 1024 ? `${round ? Math.round(k / 1024) : (k / 1024).toFixed(1)} MB` : `${Math.round(k)} KB`);

/** One app's state in the terminal (several apps: docs/33). */
export type DevState = {
  dev: string | null, n: number, tag: string, conn: string, port: number,
  choices: Array<{ id: string, app: string, device: string }>,
  chooseWhy?: string,
  info: AppInfo | null,
  warm: any, heap: number | null, lastPause: any, checking: boolean,
  mem: MemSample | null, trendSeen: Set<string>, trend: any[],
  growth: 'started' | 'running' | null, growthReport: any, askVisits: boolean,
  paths: Map<string, { name?: string, screen: string, n: number, freed: number, flagged: boolean }>,
  report: Report | null, freedSinceGc: number, pendingClose: { screen: string, n: number } | null,
  connectedAt: number | null, workSeen: Set<string>, [k: string]: any
};
export type Line = { at: string, kind: string, text: string, extra?: string | null, red?: boolean, tag: string };
/** A server message (every type: types.ts). */
export type Msg = ServerMsg;
/** A runtime event (items: on closed and freed events). */
export type Ev = RuntimeEv;
export type PortState = { port: number, up: boolean, apps: number };

/** Why the terminal asks which app: --device matched none, matched several, or was not given. */
export function chooseText(code: string|undefined, want: string|undefined, n: number, port: number) {
  const apps = n === 1 ? '1 app' : `${n} apps`;
  if (code === 'NO_MATCH' && want) return `no app matches "${want}" on Metro :${port}. Choose one`;
  if (want) return `"${want}" matches ${apps} on Metro :${port}. Which one?`;
  return `${apps} ${n === 1 ? 'is' : 'are'} on Metro :${port}. Which one?`;
}

export function startTerminal(ui: UiServer, { port, version, open }: { port: number; version: string; open?: boolean; }) {
  const tty = !!process.stdout.isTTY && !!process.stdin.isTTY && process.env.TERM !== 'dumb';
  const color = tty && !('NO_COLOR' in process.env);
  const t0 = Date.now();
  // one state per app (several apps: docs/33); S is the one a message is about
  // while it is handled, and the selected one otherwise
  const newDev = (dev: string|null): DevState => ({
    dev, n: 0, tag: '', conn: 'waiting', choices: [], info: null, port,
    warm: false, heap: null, lastPause: null, checking: false,
    mem: null, trendSeen: new Set(), trend: [], growth: null, growthReport: null, askVisits: false,
    paths: new Map(), report: null, freedSinceGc: 0, pendingClose: null, connectedAt: null, workSeen: new Set(),
  });
  const G: { lines: Line[]; metro: boolean; ports: Array<{ port: number; up: boolean; apps: number; }>|null; devs: Map<string,DevState>; sel: string|null; saidWaiting?: boolean; } = { lines: [], metro: true, ports: null, devs: new Map(), sel: null };
  const blank = newDev(null);
  let S = blank;
  const selDev = () => (G.sel && G.devs.get(G.sel)) || [...G.devs.values()][0] || blank;
  const many = () => G.devs.size > 1 || (ui.ports && ui.ports.length > 1);
  const openOf = (d: DevState) => [...d.paths.values()].filter((p) => p.flagged).length + (d.report ? d.report.leaks.length : 0);
  const open_ = () => [...G.devs.values()].reduce((a, d) => a + openOf(d), 0);
  // a short name for event lines: "pixel9", "iphone18" (unique among the apps)
  function tagFor(d: DevState) {
    const name = String((d.info && d.info.device) || '').toLowerCase();
    const w = name.split(/[\s_-]+/).filter(Boolean);
    let t = (w[0] || 'app').replace(/[^a-z0-9]/g, '').slice(0, 7) + ((w[1] && /^\d+$/.test(w[1])) ? w[1] : '');
    t = t.slice(0, 9) || 'app';
    // two apps on one device: name them by app instead
    const appTag = () => (String((d.info && d.info.appId) || 'app').split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 9) || 'app';
    if ([...G.devs.values()].some((x) => x !== d && x.tag === t)) t = appTag();
    if ([...G.devs.values()].some((x) => x !== d && x.tag === t)) t = `${t.slice(0, 7)}${d.n}`;
    return t;
  }

  // ---- event lines ----
  function line(kind: string, text: string, extra?: string | null, red?: boolean) {
    const l = { at: clock(), kind, text, extra, red, tag: S.tag || '' };
    G.lines.push(l);
    if (G.lines.length > 400) G.lines.splice(0, 100);
    const tg = many() && l.tag ? `${(kind ? l.tag : '').padEnd(10)}` : '';
    if (!tty) process.stdout.write(`${kind ? l.at : '        '}  ${tg}${kind.padEnd(10)} ${text}${extra ? `\n                     ${extra}` : ''}\n`);
    dirty = true;
  }
  const flushClose = (d = S) => { const c = d.pendingClose; if (!c) return; d.pendingClose = null; const was = S; S = d; line('closed', c.n > 1 ? `${c.screen} and ${c.n - 1} component${c.n > 2 ? 's' : ''}` : c.screen); S = was; };
  /** @param it an event item, or a suspect / active event (it carries path and name itself) */
  const P = (it: { path: string; name?: string; screen?: string; }) => { let p = S.paths.get(it.path); if (!p) S.paths.set(it.path, (p = { name: it.name, screen: it.screen || screenOf(it.path), n: 0, freed: 0, flagged: false })); return p; };
  const forget = () => { S.paths.clear(); S.report = null; S.freedSinceGc = 0; };

  function onEv(e: Ev) {
    if (e.e === 'closed') {
      const scr = e.items[0].screen || screenOf(e.items[0].path), n = e.items.reduce((a, it) => a + it.n, 0);
      for (const it of e.items) P(it).n += it.n;
      if (S.pendingClose && S.pendingClose.screen === scr) S.pendingClose.n += n;
      else { flushClose(); S.pendingClose = { screen: scr, n }; }
      const d = S; clearTimeout(d.flushH); d.flushH = setTimeout(() => flushClose(d), 400);
    } else if (e.e === 'gc') { if (e.forced) S.freedSinceGc = 0; }
    else if (e.e === 'freed') for (const it of e.items) { S.freedSinceGc += it.n; const p = S.paths.get(it.path); if (p) { p.freed += it.n; if (p.freed >= p.n) p.flagged = false; } }
    else if ((e.e === 'suspect' && e.suspect > 0) || (e.e === 'active' && e.active > 0)) {
      const p = P(e);
      if (!p.flagged) {
        p.flagged = true; flushClose();
        line('suspect', `${p.name}${p.screen && p.screen !== p.name ? ' on ' + p.screen : ''} · ${e.e === 'active' ? 'keeps calling setState after closing' : 'still held after a GC (not proof yet)'}`);
      }
    }
  }

  function onMsg(m: Msg) {
    if (m.type === 'ports') {
      G.ports = m.ports;
      G.metro = m.ports.some((p: PortState) => p.up);
      if (!tty && !G.devs.size && !G.saidWaiting) { G.saidWaiting = true; S = blank; line('waiting', `for a development app on Metro :${m.ports.map((p: PortState) => p.port).join(', :')} (is Metro running? npx expo start or npx react-native start)`); }
      dirty = true;
      return;
    }
    if (m.type === 'device') {
      if (!G.devs.has(m.dev)) { const d = newDev(m.dev); d.n = G.devs.size + 1; d.port = m.port; G.devs.set(m.dev, d); if (!G.sel) G.sel = m.dev; }
      dirty = true;
      return;
    }
    if (m.type === 'auto' || m.type === 'ignored' || m.type === 'bye' || m.type === 'autoState' && !m.dev) return;
    const id = m.dev || 'd1'; // an older server (or a test) sends no session id: one app
    if (!G.devs.has(id)) onMsg(({ type: 'device', dev: id, port } as Msg));
    S = G.devs.get(id) || blank;
    try { onDevMsg(m); } finally { S = selDev(); }
  }
  function onDevMsg(m: Msg) {
    if (m.type === 'conn') {
      if (m.state === 'connected') {
        S.conn = 'connected'; S.info = m.info || { appId: m.app, device: m.device }; S.choices = []; S.tag = tagFor(S);
        if (m.reloaded) { forget(); S.warm = false; S.growth = null; S.askVisits = false; line('reloaded', 'the app reloaded · watching the new JS runtime'); }
        else { S.connectedAt = Date.now(); S.warm = false; S.mem = null; S.trendSeen.clear(); S.trend = []; line('connected', appLine()); }
      } else if (m.state === 'choose') {
        S.conn = 'choose'; S.choices = m.choices || []; S.chooseWhy = chooseText(m.code, m.want, S.choices.length, port);
        if (!tty) line('choose', `${S.chooseWhy} · ${S.choices.map((c) => `${c.app} (${c.device})`).join(', ')} · pick one with --device "<name>"`);
      } else {
        if (S.conn === 'connected') { line('closed', `the app closed or relaunched · waiting for it`); forget(); }
        else if (!tty && !S.saidWaiting && !G.saidWaiting) line('waiting', `for a development app on Metro :${S.port} (is Metro running? npx expo start or npx react-native start)`);
        S.saidWaiting = true; S.conn = 'waiting';
      }
    } else if (m.type === 'ev') onEv(m.ev);
    else if (m.type === 'warm') S.warm = true;
    else if (m.type === 'cost' && m.cost && m.cost.heapBytes) S.heap = m.cost.heapBytes;
    else if (m.type === 'quick') {
      flushClose();
      const held = m.held || 0, ms = m.pause ? m.pause.maxBlockMs : null;
      line('checked', `after a GC: ${S.freedSinceGc} freed · ${held ? `${held} still held` : 'nothing left behind'}${ms != null ? ` · JS blocked ${ms} ms` : ''}${m.auto ? ' · auto' : ''}`);
      S.freedSinceGc = 0;
    } else if (m.type === 'check') {
      if (m.state === 'running' && !S.checking) { S.checking = true; const est = (m.pause && m.pause.estMs) || pauseEst(); line('confirm', `taking a heap snapshot${est ? ` · the app pauses about ${(est / 1000).toFixed(1)} s` : ''}`); }
      if (m.state === 'done') {
        S.checking = false; S.report = m.report || null;
        const r = (m.report as Report), ap = r.stats && r.stats.appPause;
        if (ap) S.lastPause = ap.maxBlockMs;
        for (const p of S.paths.values()) if (p.flagged && !r.leaks.some((l) => l.component === p.name)) p.flagged = false;
        if (!r.leaks.length) line('confirmed', `no leaks${ap ? ` · the app paused ${(ap.maxBlockMs / 1000).toFixed(1)} s` : ''}`);
        for (const l of r.leaks.slice(0, 5)) line('leak', `${l.id} ${l.component} · ${l.type} · ${kb(l.retainedBytes || 0)} · ${base(l.culprit.file)}${l.culprit.line ? ':' + l.culprit.line : ''}`, ui.url ? `details ${ui.url}/${many() && S.dev ? `?dev=${S.dev}` : ''}#/leak/${encodeURIComponent(l.id)}` : null);
        if (r.leaks.length > 5) line('leak', `and ${r.leaks.length - 5} more · see the dashboard`);
        if (r.toast) line('notice', r.toast.shown ? 'shown in the app' : `not shown in the app · ${r.toast.why}`);
      }
      if (m.state === 'error') { S.checking = false; line('confirm', `failed: ${m.error}`); }
    } else if (m.type === 'work' && m.work) {
      for (const x of m.work.screens.filter((s: { screen: string; updates: number; }) => s.updates > 0)) if (!S.workSeen.has(x.screen)) { S.workSeen.add(x.screen); line('working', `${x.screen} keeps updating after it closed (${x.updates} setState)`); }
    } else if (m.type === 'reset') forget();
    else if (m.type === 'mem' && m.sample) S.mem = m.sample;
    else if (m.type === 'memtrend') {
      S.trend = m.items || [];
      // one line per screen the first time it goes up every visit
      const by = new Map();
      for (const x of S.trend) { if (!by.has(x.screen)) by.set(x.screen, []); by.get(x.screen).push(x); }
      for (const [scr, xs] of (by as Map<string, any[]>)) {
        if (S.trendSeen.has(scr)) continue;
        S.trendSeen.add(scr);
        const top = xs.find((x) => x.metric === 'totalKB') || xs[0], js = xs.some((x) => x.jsAlsoGrows);
        line('memory', `${scr} · ${top.metric === 'totalKB' ? 'app' : top.label} +${mbk(top.perVisitKB)} every visit (${top.visits}) · ${xs.filter((x) => x !== top).map((x) => x.label.replace(' heap', '')).join(', ') || top.label}${js ? '' : ' · JS flat'}`, null, true);
      }
    } else if (m.type === 'growth') {
      if (m.state === 'started' && S.growth !== 'started') { S.growth = 'started'; line('growth', `snapshot taken${m.native === 'android' ? ' · recording native memory' : m.native === 'ios' ? ' · native classes listed' : ''} · open and close the screen 3+ times, then press g`); }
      if (m.state === 'started' && m.closes && m.closes.length > 1 && !S.mixWarned) { S.mixWarned = true; line('growth', `${m.closes.length} screens closed since the snapshot: their per-visit numbers mix · check one screen at a time`, null, true); }
      if (m.state === 'running') S.growth = 'running';
      if (m.state === 'error') { S.growth = /reload/i.test(m.error) ? null : 'started'; line('growth', `failed: ${m.error}`); }
      if (m.state === 'done') {
        S.growth = null; S.askVisits = false; S.mixWarned = false;
        const g: Growth = m.report.growth;
        S.growthReport = m.report;
        const who = m.report.screen ? `${m.report.screen} · ` : '';
        if (!g.grows.length) line('growth', `${who}JS: nothing grew by one entry every visit (${g.steps} visit${g.steps === 1 ? '' : 's'})`);
        g.grows.slice(0, 4).forEach((x, i) => line(i ? '' : 'growth', `${x.kind} in ${base(x.module || x.holder)} +${x.perVisit} entr${x.perVisit === 1 ? 'y' : 'ies'} every visit (${x.entriesBefore} → ${x.entriesAfter}) · ${kb(x.bytesPerVisit)} per visit${x.wasEmpty ? ' · was empty at the start' : ''}`, null, true));
        if (g.grows.length > 4) line('', `and ${g.grows.length - 4} more · see the dashboard`);
        if (g.devOnly.length) line('', `${g.devOnly.length} more in development-build tools (${[...new Set(g.devOnly.map((x) => x.devOnly))].join(', ')}), not your app`);
        const n: NativeRows|null = m.report.native || null;
        if (n) {
          n.rows.slice(0, 4).forEach((x) => line('', `native  ${x.owner}  ${(x.where.split(' · ')[0] || '').replace(/^.*\//, '')} · ${x.per} every visit${x.from ? ' · ' + x.from.cls : ''}`, null, true));
          n.classes.slice(0, 4).forEach((c) => line('', `native  ${c.cls} (${c.binary}) ${c.objects} objects · ${c.per} every visit`, null, true));
          if (n.rows.length > 4 || n.classes.length > 4) line('', 'native  and more · see the dashboard');
          const not = n.notes.find((x) => /^Not your app/.test(x));
          if (not) line('', `native  ${not.replace(/^Not your app: /, 'not your app: ').replace(/\.$/, '')}`);
          if (n.none) line('', `native  ${n.none.replace(/\.$/, '')}`);
        }
      }
    }
    dirty = true;
  }
  const pauseEst = () => S.lastPause || pauseEstimateMs(S.heap);
  const appLineOf = (d: DevState) => { const i = d.info || {}; return [i.app === 'Expo Go' ? 'Expo Go' : i.appId || 'app', i.device, i.os, i.reactNative ? 'RN ' + i.reactNative : null].filter(Boolean).join(' · '); };
  const appLine = () => appLineOf(S);

  // ---- screen ----
  function logoAt(now: number) {
    const f = Math.floor((now - t0) / FRAME_MS), intro = LOGO.intro.length, open = open_() > 0;
    if (S.conn !== 'connected') {
      if (f < intro) return { frame: LOGO.intro[f], drop: 'dw', moving: true };
      const cycle = [...LOGO.rest, ...LOGO.rest, ...LOGO.rest, ...LOGO.rest, ...LOGO.fall, ...LOGO.empty, ...LOGO.empty, ...LOGO.form];
      return { frame: cycle[(f - intro) % cycle.length], drop: 'dw', moving: true };
    }
    const g = Math.floor((now - (S.connectedAt || 0)) / FRAME_MS);
    if (g < LOGO.form.length) return { frame: LOGO.form[g], drop: open ? 'dr' : 'dn', moving: true };
    return { frame: LOGO.rest[0], drop: open ? 'dr' : 'dn', moving: false };
  }
  const portsText = () => (ui.ports && ui.ports.length > 1 ? ui.ports.join(', :') : String(S.port || port));
  function deviceRow(d: DevState) {
    const sel = d === S, on = d.conn === 'connected', i = d.info || {};
    const text = on ? appLineOf(d) : d.conn === 'reconnecting' || d.info ? `${appLineOf(d)} · closed or relaunching, waiting` : `waiting for the app on Metro :${d.port}`;
    const memText = on && d.mem && d.mem.totalKB != null ? `  ${mbk(d.mem.totalKB, true)}` : '';
    const n = openOf(d);
    return [[sel ? ' ▸ ' : '   ', sel ? 'b' : 'd'], [on ? '● ' : '○ ', on ? 'g' : 'd'], [`${d.n} `, 'k'], [(d.tag || '').padEnd(10), sel ? 'b' : 'd'], [text, on ? '' : 'd'], [memText, 'd'], [n ? `  ${n} open` : '', 'r']];
  }
  function screen(now: number, rows: number) {
    const { frame, drop, moving } = logoAt(now);
    const L = [];
    // LOGO cells are [char, isDrop]
    const logo = (i: number) => [[' ', ''], ...frame[i].map(([c, isDrop]) => [(c as string), isDrop ? drop : 'm']), ['    ', '']];
    L.push(logo(0));
    L.push([...logo(1), ['leaktrail', 'b'], [` ${version}`, 'd']]);
    L.push([...logo(2), ['memory leaks in your React Native dev app', 'd']]);
    L.push([...logo(3), [many() ? `watching Metro :${portsText()} · ${[...G.devs.values()].filter((d) => d.conn === 'connected').length} apps attached` : 'nothing is added to your app', 'd']]);
    L.push(logo(4));
    L.push([]);
    L.push([['   Dashboard  ', 'd'], [ui.url || '—', ''], [open ? '  opened in your browser' : '  press o to open', 'd']]);
    if (many() && G.devs.size) {
      for (const d of G.devs.values()) L.push(deviceRow(d));
      // Metro ports with no app yet
      for (const p of (G.ports || []).filter((x) => !x.apps && ![...G.devs.values()].some((d) => d.port === x.port))) L.push([['   ', ''], ['○ ', 'd'], ['  ', ''], [''.padEnd(10), ''], [p.up ? `waiting for an app on Metro :${p.port}` : `Metro :${p.port} is not running`, 'd']]);
      if (S.conn === 'connected') {
        const est = pauseEst();
        L.push(S.checking ? [['   Confirm    ', 'd'], [`taking a heap snapshot of ${S.tag}…`, '']]
          : !S.warm ? [['   Confirm    ', 'd'], ['getting ready…', 'd']]
          : [['   Confirm    ', 'd'], [`pauses only the selected app · ${S.tag}${est ? ` about ${(est / 1000).toFixed(1)} s` : ''}`, '']]);
      }
    } else if (S.conn === 'connected') {
      L.push([[' ● ', 'g'], ['App        ', 'd'], [appLine(), '']]);
      const est = pauseEst();
      L.push(S.checking ? [['   Confirm    ', 'd'], ['taking a heap snapshot…', '']]
        : !S.warm ? [['   Confirm    ', 'd'], ['getting ready…', 'd']]
        : [['   Confirm    ', 'd'], [`ready${est ? ` · pauses the app about ${(est / 1000).toFixed(1)} s` : ''}`, ''], [S.lastPause ? '  (measured at the last Confirm)' : S.heap ? `  (${Math.round(S.heap / 1048576)} MB heap)` : '', 'd']]);
      if (S.mem) {
        const m = S.mem, parts = [['whole app', m.totalKB], ['native', m.nativeKB], ['bitmaps', m.bitmapsKB], ['graphics', m.bitmapsKB == null ? m.graphicsKB : null], ['JS', m.jsAllocKB]].filter((x) => x[1] != null);
        L.push([['   Memory     ', 'd'], [parts.map(([l, v]) => `${l} ${mbk((v as number), true)}`).join(' · '), ''], ['  every 10 s, read from outside', 'd']]);
      }
    } else if (S.conn === 'choose') {
      L.push([[' ○ ', 'd'], ['App        ', 'd'], [S.chooseWhy || chooseText(undefined, undefined, S.choices.length, port), '']]);
      S.choices.slice(0, 9).forEach((c, i) => L.push([[`              ${i + 1}`, 'k'], [`  ${c.app}`, ''], [`   ${c.device}`, 'd']]));
      if (S.choices[0]) L.push([['              next time: ', 'd'], [`npx leaktrail --device "${S.choices[0].device || S.choices[0].app}"`, '']]);
    } else if (!G.metro) {
      L.push([[' ✕ ', 'r'], ['Metro      ', 'd'], [`not running on :${portsText()}`, '']]);
      L.push([['              start your app first: ', 'd'], ['npx expo start', ''], ['  or  ', 'd'], ['npx react-native start', '']]);
      L.push([['              Metro on another port: ', 'd'], [`npx leaktrail --port ${port === 8081 ? 8082 : 8081}`, '']]);
      L.push([['              leaktrail keeps waiting and connects when Metro starts', 'd']]);
    } else {
      L.push([[' ○ ', 'd'], ['App        ', 'd'], [`waiting for a development app on Metro :${portsText()}`, '']]);
      L.push([['              open your app in a simulator or on a device', 'd']]);
    }
    L.push([]);
    const room = Math.max(0, rows - L.length - 2);
    const ev = [];
    const tagged = many(), pad = tagged ? ' '.repeat(10) : '';
    for (const l of G.lines) {
      const red = l.kind === 'suspect' || l.kind === 'leak' || l.red;
      const nm = !l.kind && l.text.match(/^native  (.*)$/);
      if (nm) { ev.push([['                      ' + pad, ''], ['native ', l.red ? 'r' : 'd'], [nm[1], l.red ? '' : 'd']]); continue; }
      const tg = tagged ? [[(l.kind ? l.tag : '').padEnd(10), l.tag && l.tag === S.tag ? 'b' : 'd']] : [];
      ev.push([[l.kind ? ' ' + l.at + '  ' : '           ', 'd'], ...tg, [l.kind.padEnd(10), red ? 'r' : ''], [' ' + l.text, red ? '' : 'd']]);
      if (l.extra) ev.push([['                      ' + pad + l.extra.replace(/(https?:\S+)/, ''), 'd'], [(l.extra.match(/https?:\S+/) || [''])[0], 'u']]);
    }
    L.push(...ev.slice(-room));
    while (L.length < rows - 1) L.push([]);
    const pickKey = G.devs.size > 1 ? [[`1–${Math.min(9, G.devs.size)}`, 'k'], [' pick app   ', 'd']] : [];
    L.push(S.conn === 'connected'
      ? [[' ', ''], ...pickKey, ['o', 'k'], [' dashboard   ', 'd'], ['c', 'k'], [' check now   ', 'd'], ['s', 'k'], [many() ? ' confirm   ' : ' confirm (snapshot)   ', 'd'], ['a', 'k'], [' copy for agent   ', 'd'], ['g', 'k'], [S.askVisits ? ' 1–9 visits   ' : S.growth ? ' check growth   ' : many() ? ' growth   ' : ' growth (snapshot)   ', 'd'], ['q', 'k'], [' quit', 'd']]
      : S.conn === 'choose' ? [[' ', ''], [`1–${Math.min(9, S.choices.length)}`, 'k'], [' choose the app   ', 'd'], ['o', 'k'], [' dashboard   ', 'd'], ['q', 'k'], [' quit', 'd']]
      : [[' ', ''], ...pickKey, ['o', 'k'], [' open dashboard   ', 'd'], ['q', 'k'], [' quit', 'd']]);
    return { L, moving };
  }
  // one row, cut to the terminal width (every glyph used here is one column wide)
  /** @param segs [text, style] pairs */
  function paintRow(segs: string[][], width: number) {
    let out = '', w = 0;
    for (const [t, s] of segs) {
      if (w >= width) break;
      const text = t.length + w > width ? t.slice(0, width - w) : t;
      w += text.length;
      out += color && SGR[s] ? `\x1b[${SGR[s]}m${text}\x1b[0m` : text;
    }
    return out + '\x1b[K';
  }

  // ---- plain mode: no terminal ----
  let dirty = true;
  const off = ui.on(onMsg);
  if (!tty) {
    process.stdout.write(`leaktrail ${version} · dashboard ${ui.url || '—'} · Metro :${portsText()}\n`);
    return { stop: () => off() };
  }

  // ---- interactive ----
  const out = process.stdout;
  out.write('\x1b[?1049h\x1b[?25l');
  let lastMoving = true, lastDraw = 0;
  const draw = () => {
    const now = Date.now(), rows = out.rows || 30, width = out.columns || 100;
    const { L, moving } = screen(now, rows);
    out.write('\x1b[H' + L.slice(0, rows).map((r) => paintRow(r, width)).join('\n'));
    dirty = false; lastMoving = moving; lastDraw = now;
  };
  const timer = setInterval(() => { if (dirty || lastMoving || Date.now() - lastDraw > 1000) draw(); }, FRAME_MS);
  out.on('resize', () => { out.write('\x1b[2J'); draw(); });
  // several apps: the server reports which Metro ports are up ('ports' messages)
  const metroTimer = setInterval(async () => { if (!ui.multi && S.conn !== 'connected') { const up = await metroUp(port); if (up !== G.metro) { G.metro = up; dirty = true; } } }, 2000);
  if (!ui.multi) metroUp(port).then((up) => { G.metro = up; dirty = true; });

  let quitting = false;
  async function quit() {
    if (quitting) return;
    quitting = true;
    clearInterval(timer); clearInterval(metroTimer); off();
    out.write('\x1b[?25h\x1b[?1049l');
    // keep what happened in the scrollback
    const last = G.lines.slice(-12);
    out.write(`leaktrail ${version} · stopped${last.length ? '' : '\n'}\n`);
    for (const l of last) out.write(`${l.kind ? l.at : '        '}  ${many() ? (l.kind ? l.tag : '').padEnd(10) : ''}${l.kind.padEnd(10)} ${l.text}\n`);
    try { process.stdin.setRawMode(false); } catch {}
    await ui.close().catch(() => {});
    process.exit(0);
  }
  async function act(fn: () => Promise<unknown>, busyMsg?: string) {
    try { await fn(); } catch (err) { const e = asError(err); line('not now', e.message || busyMsg || 'failed'); }
  }
  function handoff() {
    const sus = [...S.paths.values()].filter((p) => p.flagged).map((p) => `- ${p.name} (${p.screen}): ${p.n - p.freed} of ${p.n} still held`);
    const lk = S.report ? S.report.leaks.map((l) => `- ${l.id} ${l.component} [${l.type}] ${kb(l.retainedBytes || 0)} — culprit ${l.culprit.file}${l.culprit.line ? ':' + l.culprit.line : ''} (${l.culprit.what}); signature ${l.signature}`) : [];
    const mt = S.trend.map((x) => `- ${x.screen}: ${x.label} +${Math.round(x.perVisitKB)} KB per visit over ${x.visits} visits${x.jsAlsoGrows ? '' : ' (JS heap flat: native code or pictures)'}`);
    const gr = S.growthReport ? S.growthReport.growth.grows.map((x: GrowthItem) => `- ${x.kind} in ${x.module || x.holder}: ${x.entriesBefore} → ${x.entriesAfter} entries (+${x.perVisit}/visit, ${kb(x.bytesPerVisit)}/visit), entry ${x.sample || '?'}`) : [];
    const nr = S.growthReport && S.growthReport.native ? [...S.growthReport.native.rows.map((x: NativeRow) => `- ${x.owner} (${x.where}): ${x.per} per visit, ${x.kind}${x.from ? `, started by ${x.from.pkg ? x.from.pkg + '.' : ''}${x.from.cls}` : ''}; stack ${x.stack}`), ...S.growthReport.native.classes.map((c: NativeClassRow) => `- ${c.cls} (${c.type}, ${c.binary}): ${c.objects} objects, ${c.per} per visit`)] : [];
    const more = `${nr.length ? `Native memory kept every visit (observed, ${S.growthReport.native.how}):\n${nr.join('\n')}\n\n` : ''}${mt.length ? `App memory that goes up every visit (observed, not proof):\n${mt.join('\n')}\n\n` : ''}${gr.length ? `JS memory that grows every visit (observed, not proof):\n${gr.join('\n')}\n\n` : ''}`;
    return `leaktrail session (React Native app on Metro :${S.port || port}${S.info ? ', ' + appLine() : ''})\n\n${more}${lk.length ? `Confirmed leaks:\n${lk.join('\n')}\n\n` : S.report ? 'Confirmed leaks: none\n\n' : ''}${sus.length ? `Live suspects (not proof; confirm with leaktrail_check):\n${sus.join('\n')}` : 'No live suspects.'}\n\nReport each leak to me (where, type, size, evidence). Do not change code unless I ask.`;
  }
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.on('data', (b) => {
    const k = b.toString();
    if (k === '\x03' || k === 'q') return quit();
    if (k === 'o') { ui.openDashboard(); return; }
    if (G.devs.size > 1 && /^[1-9]$/.test(k) && !S.askVisits) {
      const d = [...G.devs.values()][+k - 1];
      if (d && d.dev) { G.sel = d.dev; ui.select && ui.select(d.dev); S = d; dirty = true; }
      return;
    }
    if (S.conn === 'choose' && /^[1-9]$/.test(k)) { const c = S.choices[+k - 1]; if (c) { ui.choose(c.id); line('chosen', `${c.app} · ${c.device}`); } return; }
    if (S.conn !== 'connected') return;
    if (S.askVisits && /^[1-9]$/.test(k)) { S.askVisits = false; act(() => ui.growthCheck(+k)); return; }
    if (k === 'g') {
      if (!S.growth) act(() => ui.growthStart());
      else if (S.growth === 'started') act(async () => {
        try { await ui.growthCheck(); } catch (err) { const e = asError(err);
          if (!/visits/i.test(e.message)) throw err;
          S.askVisits = true; line('growth', 'how many times did you open and close the screen? press 1–9');
        }
      });
      return;
    }
    if (k === 'c') act(() => ui.quick());
    if (k === 's') act(() => ui.confirm());
    if (k === 'a') toClipboard(handoff()).then((ok) => line('copied', ok ? 'a summary for your coding agent · paste it there' : 'no clipboard tool found (pbcopy, clip, wl-copy or xclip)'));
  });
  process.on('SIGTERM', quit);
  process.on('SIGHUP', quit);
  draw();
  return { stop: quit };
}
