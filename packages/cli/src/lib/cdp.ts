// Minimal CDP client over Metro's inspector proxy.
import WebSocket from 'ws';
import { rnTargets, pickTarget, samePageGroups, pagesOfThisMetro } from './device.ts';
import type { CodedError, ConnectOpts, MetroTarget, Snapshot } from './types.ts';

/** A CDP event: a message with a method (params are CDP's, loosely typed). */
export type CdpEvent = { method: string, params?: any };
/** How the socket closed. */
export type CloseInfo = { code: number, reason: string, pageRemoved: boolean };
/** A connection from connect(). */
export type Cdp = {
  target: MetroTarget,
  /** The Metro this connection came through: the app's bundle and source map URLs are fetched from it. */
  metro?: { host: string, port: number },
  send: (method: string, params?: object) => Promise<any>,
  evaluate: (expression: string) => Promise<any>,
  on: (l: (d: CdpEvent) => void) => () => void,
  onClose: (fn: (c: CloseInfo | null) => void) => void,
  closeInfo: () => CloseInfo | null,
  close: () => void,
  _dbgTurn?: Promise<unknown>,
};
/** The app's bundles (bundleInfo). */
export type BundleInfo = {
  scriptId: number,
  toolScriptIds: number[],
  url: string,
  mapUrl: string,
  scripts: Array<{ scriptId: number, url: string, mapUrl: string, main: boolean }>,
};

/** Expo Go lists the project opened before next to the current one (same app, same device).
 * Keep the page whose bundle this Metro served; the others belong to another Metro.
 */
async function withoutBackgroundPages(targets: MetroTarget[], { port, host }: { port: number; host: string; }) {
  const groups = samePageGroups(targets);
  if (!groups.length) return targets;
  const drop = new Set();
  for (const group of groups) {
    const bundles: Map<string,string[]> = new Map();
    await Promise.all(group.map(async (t) => bundles.set(t.id, await scriptUrls(t, { port, host }).catch(() => []))));
    const ours = pagesOfThisMetro(group, bundles, port);
    if (ours) for (const t of group) if (!ours.includes(t)) drop.add(t);
  }
  return targets.filter((t) => !drop.has(t));
}

/** Script URLs a page has loaded (Debugger.scriptParsed), at most ~1.5 s. */
function scriptUrls(t: MetroTarget, { port, host }: { port: number; host: string; }): Promise<string[]> {
  return new Promise((resolve) => {
    const urls = ([] as string[]);
    const ws = new WebSocket(t.webSocketDebuggerUrl.replace('localhost', host), { origin: `http://${host}:${port}` });
    const done = () => { try { ws.send(JSON.stringify({ id: 2, method: 'Debugger.disable' })); } catch {} ws.close(); resolve(urls); };
    const timer = setTimeout(done, 1500);
    ws.on('error', () => { clearTimeout(timer); resolve(urls); });
    ws.on('open', () => ws.send(JSON.stringify({ id: 1, method: 'Debugger.enable' })));
    ws.on('message', (m) => {
      const d = JSON.parse(String(m));
      if (d.method === 'Debugger.scriptParsed' && d.params.url) urls.push(d.params.url);
      if (d.id === 1) { clearTimeout(timer); setTimeout(done, 300); }
    });
  });
}

/** `device`: which app when several share Metro (see device.ts pickTarget). */
export async function connect({ port = 8081, host = '127.0.0.1', device }: ConnectOpts = {}): Promise<Cdp> {
  const target = pickTarget(await withoutBackgroundPages(await rnTargets({ port, host }), { port, host }), { device, port });
  // Metro rejects "localhost" sockets without a matching Origin; use the IP.
  const url = target.webSocketDebuggerUrl.replace('localhost', host);
  const ws = new WebSocket(url, { origin: `http://${host}:${port}`, maxPayload: 1 << 30 });
  await new Promise((r, j) => {
    ws.once('open', r);
    ws.once('error', j);
  });
  let id = 0;
  const pending = new Map();
  const listeners = new Set<(d: CdpEvent) => void>();
  ws.on('message', (m) => {
    const d = JSON.parse(String(m));
    if (d.id && pending.has(d.id)) {
      pending.get(d.id)(d);
      pending.delete(d.id);
    } else if (d.method) for (const l of listeners) l(d);
  });
  // RN 0.89+: the inspector proxy closes with code 1000 and a reason starting
  // "[PAGE_REMOVED]" when the app reloads or quits. Fail pending calls at once
  // (they would otherwise wait forever) and say why; callers reconnect.
  let closed: CloseInfo|null = null;
  // RN 0.88 on Android: a reload makes a new page and drops the old one from
  // Metro's list without closing its socket (0.89 closes it with [PAGE_REMOVED]).
  // Watch the list and close a socket whose page is gone, so callers reconnect.
  let gone = false;
  const watchdog = setInterval(async () => {
    try {
      const list = (await (await fetch(`http://${host}:${port}/json/list`)).json() as any[]);
      if (!list.some((t) => t.id === target.id)) {
        gone = true;
        ws.terminate();
      }
    } catch {}
  }, 2000);
  watchdog.unref?.();
  ws.on('close', (code, reason) => {
    clearInterval(watchdog);
    const r = String(reason || '');
    const c = closed = { code, reason: gone ? '[PAGE_REMOVED] page left Metro\'s list' : r, pageRemoved: gone || /^\[PAGE_REMOVED\]/.test(r) };
    const e = (new Error(c.pageRemoved ? 'app page removed (reloaded or closed)' : `debugger connection closed (${code}${r ? ' ' + r : ''})`) as CodedError);
    e.pageRemoved = c.pageRemoved;
    for (const f of pending.values()) f({ error: { message: e.message }, closedError: e });
    pending.clear();
  });
  /** CDP results are loose JSON. */
  const send = (method: string, params: object = {}): Promise<any> =>
    new Promise((resolve, reject) => {
      if (closed) return reject(Object.assign(new Error(`${method}: debugger connection closed`), { pageRemoved: closed.pageRemoved }));
      const i = ++id;
      pending.set(i, (d: any) => (d.closedError ? reject(d.closedError) : d.error ? reject(new Error(`${method}: ${d.error.message}`)) : resolve(d.result)));
      ws.send(JSON.stringify({ id: i, method, params }));
    });
  const evaluate = async (expression: string) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`evaluate failed: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
    return r.result.value;
  };
  return {
    target,
    metro: { host, port },
    send,
    evaluate,
    on: (l: (d: CdpEvent) => void) => (listeners.add(l), () => listeners.delete(l)),
    onClose: (fn: (c: CloseInfo|null) => void) => (closed ? fn(closed) : ws.once('close', () => fn(closed))),
    closeInfo: () => closed,
    close: () => ws.close(),
  };
}

/** Main bundle script id + source map URL (from Debugger.scriptParsed). */
// The Debugger domain is turned on and off around each use: callers that run
// at the same time (Confirm, its warm-up, timer places) take turns.
function debuggerTurn<T>(cdp: Cdp, fn: () => Promise<T>): Promise<T> {
  const run = (cdp._dbgTurn || Promise.resolve()).then(fn, fn);
  cdp._dbgTurn = run.catch(() => {});
  return run;
}

/** The app's bundles, or null when none has a source map (not served by Metro). */
export function bundleInfo(cdp: Cdp): Promise<BundleInfo|null> {
  return debuggerTurn(cdp, () => bundleInfoNow(cdp));
}
async function bundleInfoNow(cdp: Cdp): Promise<BundleInfo|null> {
  /** Debugger.scriptParsed params (sourceMapURL may be empty). */
  const scripts: Array<{ scriptId: string; url: string; sourceMapURL: string; }> = [];
  const off = cdp.on((d) => {
    if (d.method === 'Debugger.scriptParsed') scripts.push(d.params);
  });
  await cdp.send('Debugger.enable');
  await new Promise((r) => setTimeout(r, 300));
  await cdp.send('Debugger.disable');
  off();
  // the app names these URLs (a device on the network can name any host): fetch them from our
  // Metro; a script whose URLs cannot be read that way is left out
  const local = (u: string) => (cdp.metro ? onMetro(u, cdp.metro) : u.replace('localhost', '127.0.0.1'));
  const mapOf = (s: { url: string; sourceMapURL: string; }) => {
    let u = s.sourceMapURL;
    try { if (!/^https?:|^data:/.test(u)) u = new URL(u, s.url).href; } catch { return null; }
    return local(u);
  };
  const withMap = scripts
    .filter((s) => /\.bundle/.test(s.url) && s.sourceMapURL)
    .flatMap((s) => { const url = local(s.url), mapUrl = mapOf(s); return url && mapUrl ? [{ scriptId: s.scriptId, url, mapUrl }] : []; });
  // The app bundle is the first one loaded; Fast Refresh and lazy bundles add
  // more scripts later (`modulesOnly=true`). Keep all of them: closures created
  // by refreshed modules live in the later scripts.
  const main = withMap.find((s) => !/[?&]modulesOnly=true/.test(s.url)) || withMap[0];
  if (!main) return null;
  const toolScriptIds = scripts.filter((s) => /leaktrail-runtime/.test(s.url)).map((s) => Number(s.scriptId));
  return {
    scriptId: Number(main.scriptId),
    toolScriptIds,
    url: main.url,
    mapUrl: main.mapUrl,
    scripts: withMap.map((s) => ({ scriptId: Number(s.scriptId), url: s.url, mapUrl: s.mapUrl, main: s === main })),
  };
}

/** The same path and query on the given Metro (the app may name localhost, 10.0.2.2, a LAN
 * address or any other host). Inline (data:) source maps stay as they are; any other kind of
 * URL is null (the script is left out). */
export function onMetro(u: string, metro: { host: string; port: number }): string | null {
  // decide on the parsed URL, as fetch() reads it (it drops leading spaces, tabs and newlines)
  let x: URL;
  try { x = new URL(u); } catch { return null; }
  if (x.protocol === 'data:') return x.href;
  if (x.protocol !== 'http:' && x.protocol !== 'https:') return null;
  x.protocol = 'http:';
  x.hostname = metro.host;
  x.port = String(metro.port);
  return x.href;
}

/** Exact text the app is running (not what Metro would serve now). */
export function scriptSources(cdp: Cdp, scriptIds: Iterable<number|string>) {
  return debuggerTurn(cdp, () => scriptSourcesNow(cdp, scriptIds));
}
async function scriptSourcesNow(cdp: Cdp, scriptIds: Iterable<number|string>) {
  const out: Map<number,string> = new Map();
  await cdp.send('Debugger.enable');
  try {
    for (const id of scriptIds) {
      const r = await cdp.send('Debugger.getScriptSource', { scriptId: String(id) }).catch(() => null);
      if (r?.scriptSource) out.set(Number(id), r.scriptSource);
    }
  } finally {
    await cdp.send('Debugger.disable').catch(() => {});
  }
  return out;
}

import { SnapshotParser } from './snapshot-stream.ts';

/** Takes a heap snapshot, parsing chunks as they arrive (never one big string).
 *  `onChunk` (optional) also receives raw chunks, e.g. to save the file.
 */
export async function takeSnapshot(cdp: Cdp, { onChunk }: { onChunk?: (s: string) => void; } = {}): Promise<Snapshot> {
  const parser = new SnapshotParser();
  let err: unknown = null;
  const off = cdp.on((d) => {
    if (d.method !== 'HeapProfiler.addHeapSnapshotChunk' || err) return;
    try {
      parser.feed(d.params.chunk);
      onChunk?.(d.params.chunk);
    } catch (e) {
      err = e;
    }
  });
  await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
  off();
  if (err) throw err;
  const snap = parser.finish();
  snap.bytes = parser.bytes;
  return snap;
}
