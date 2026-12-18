// Several apps in one dashboard (docs/33), without a device: a fake Metro lists
// two apps, the server makes one session for each; the terminal shows one row
// per app and tags every line with the app it is about.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { serveUi } from '../src/lib/ui-server.ts';
import type { AddressInfo } from 'node:net';
import type { ServerMsg } from '../src/lib/types.ts';

const target = (id: string, app: string, device: string) => ({ id: `${id}-1`, title: `${app} (${device})`, description: 'React Native Bridgeless [C++ connection]', appId: app, type: 'node', deviceName: device, webSocketDebuggerUrl: `ws://127.0.0.1:1/inspector/debug?device=${id}&page=1`, reactNative: { logicalDeviceId: id } });

test('two apps on one Metro and a second Metro with none: one session per app, the idle port reported', async () => {
  const metro = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(req.url === '/json/list' ? [target('aaa', 'com.a', 'iPhone 18'), target('bbb', 'com.a', 'sdk_gphone64_arm64 - 16 - API 36')] : {}));
  });
  await (new Promise((r) => metro.listen(0, '127.0.0.1', r)) as Promise<void>);
  const mport = (metro.address() as AddressInfo).port;
  const ui = await serveUi({ ports: [mport, 1], uiPort: 0, open: false, quiet: true });
  const seen: ServerMsg[] = [];
  const off = ui.on((m) => seen.push(m));
  try {
    for (let i = 0; i < 40 && ui.devices().length < 2; i++) await new Promise((r) => setTimeout(r, 100));
    assert.equal(ui.multi, true);
    assert.deepEqual(ui.devices().map((d) => d.port), [mport, mport]);
    assert.deepEqual(ui.devices().map((d) => d.dev), ['d1', 'd2']);
    // the page gets the list of ports in hello, then which ones have apps
    const hello = await fetch(`${ui.url}/events`).then(async (r) => { const rd = (r.body as ReadableStream<Uint8Array>).getReader(); const { value } = await rd.read(); rd.cancel(); return JSON.parse((new TextDecoder().decode(value).match(/data: (.*)/) as RegExpMatchArray)[1]); });
    assert.deepEqual(hello.ports, [mport, 1]);
    assert.equal(hello.multi, true);
    const ports = ((seen.filter((m) => m.type === 'ports').pop() || (await new Promise((r) => setTimeout(r, 2200)), seen.filter((m) => m.type === 'ports').pop())) as Extract<ServerMsg, { type: 'ports' }>);
    assert.deepEqual(ports.ports, [{ port: mport, up: true, apps: 2 }, { port: 1, up: false, apps: 0 }]);
    // the page and its script (ui/app.js, kept out of the HTML so it is type-checked)
    const page = await fetch(`${ui.url}/`).then((x) => x.text());
    assert.match(page, /<script src="\/app\.js"><\/script>/);
    const js = await fetch(`${ui.url}/app.js`);
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type') || '', /javascript/);
    assert.match(await js.text(), /function selectDev/);
    // a check is asked of one app by its id; an unknown id says so
    const r = await fetch(`${ui.url}/api/quick?dev=d9`, { method: 'POST' });
    assert.equal(r.status, 409);
    assert.equal((await r.json() as { error: string }).error, 'no device d9');
    for (const path of ['/api/check', '/api/growth/start', '/api/growth/check']) {
      const x = await fetch(`${ui.url}${path}?dev=d9`, { method: 'POST' });
      assert.equal(x.status, 409, path);
      assert.equal((await x.json() as { error: string }).error, 'no device d9', path);
    }
    assert.equal(ui.select('d2'), true);
    assert.equal(ui.selected(), 'd2');
  } finally {
    off();
    await ui.close();
    metro.close();
  }
});

const TERM = new URL('../src/lib/terminal.ts', import.meta.url).href;
const FAKE = `
import { startTerminal } from ${JSON.stringify(TERM)};
const L = new Set(), emit = (m) => { for (const f of L) f(m); };
startTerminal({ url: 'http://127.0.0.1:4410', multi: true, ports: [8081, 8082], on: (f) => (L.add(f), () => L.delete(f)) }, { port: 8081, version: '9.9.9' });
emit({ type: 'ports', ports: [{ port: 8081, up: true, apps: 0 }, { port: 8082, up: false, apps: 0 }] });
emit({ type: 'device', dev: 'd1', port: 8081 });
emit({ type: 'device', dev: 'd2', port: 8081 });
emit({ dev: 'd1', type: 'conn', state: 'connected', info: { appId: 'com.a', device: 'iPhone 18 Pro Max', os: 'iOS 27.0' } });
emit({ dev: 'd2', type: 'conn', state: 'connected', info: { appId: 'com.a', device: 'Pixel 9 Pro Fold', os: 'Android 16' } });
emit({ dev: 'd2', type: 'ev', ev: { e: 'suspect', name: 'Badge', path: 'App > ListScreen > Badge', suspect: 1 } });
emit({ dev: 'd1', type: 'quick', held: 0, pause: { maxBlockMs: 9 } });
emit({ dev: 'd2', type: 'check', state: 'done', report: { leaks: [{ id: 'L1', component: 'Badge', type: 'listener', retainedBytes: 2048, culprit: { file: '/x/src/Badge.tsx', line: 3 } }], stats: {} } });
setTimeout(() => process.exit(0), 600);
`;

test('not a terminal, several apps: each line carries the app, a leak link names it', async () => {
  const out = await new Promise<string>((resolve) => {
    const p = spawn(process.execPath, ['--input-type=module', '-e', FAKE], { env: { ...process.env, PATH: path.dirname(process.execPath), CI: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let o = '';
    p.stdout.on('data', (d) => (o += d));
    p.on('exit', () => resolve(o));
  });
  assert.match(out.split('\n')[0], /Metro :8081, :8082$/);
  assert.match(out, /iphone18 +connected +com\.a · iPhone 18 Pro Max/);
  assert.match(out, /pixel9 +connected +com\.a · Pixel 9 Pro Fold/);
  assert.match(out, /pixel9 +suspect +Badge on ListScreen/);
  assert.match(out, /iphone18 +checked +after a GC: 0 freed/);
  assert.match(out, /pixel9 +leak +L1 Badge[^\n]*\n +details http:\/\/127\.0\.0\.1:4410\/\?dev=d2#\/leak\/L1/);
});
