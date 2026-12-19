// What an app (or anything that registers with Metro: Metro listens on every
// interface, so any device on the network can) reports is not trusted: its app id
// goes into adb shell commands, its bundle URLs are fetched, and the e2e control
// endpoint must not take requests from web pages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';
import { rnTargets } from '../src/lib/device.ts';
import { onMetro } from '../src/lib/cdp.ts';

const BIN = fileURLToPath(new URL('../src/bin/leaktrail.ts', import.meta.url));

test('Metro targets: an app id with shell syntax is dropped, ordinary ids stay', async () => {
  const page = (appId: string) => ({ id: appId, title: 'React Native', description: 'Hermes', appId, webSocketDebuggerUrl: 'ws://127.0.0.1/x' });
  const metro = http.createServer((_req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify([page('com.example.app'), page('host.exp.exponent'), page('dev.app-name_2'), page('x;reboot'), page('$(id)'), page("a' b")]));
  });
  await new Promise((r) => metro.listen(0, '127.0.0.1', () => r(null)));
  try {
    const list = await rnTargets({ port: (metro.address() as AddressInfo).port });
    assert.deepEqual(list.map((t) => t.appId), ['com.example.app', 'host.exp.exponent', 'dev.app-name_2', undefined, undefined, undefined]);
  } finally {
    metro.close();
  }
});

test('bundle and source map URLs always point at the Metro leaktrail attached to', () => {
  const metro = { host: '127.0.0.1', port: 8081 };
  assert.equal(onMetro('http://localhost:8081/index.bundle?platform=ios&dev=true', metro), 'http://127.0.0.1:8081/index.bundle?platform=ios&dev=true');
  assert.equal(onMetro('http://10.0.2.2:8081/index.map?platform=android', metro), 'http://127.0.0.1:8081/index.map?platform=android');
  assert.equal(onMetro('https://evil.example:9999/index.map', metro), 'http://127.0.0.1:8081/index.map');
  assert.equal(onMetro('data:application/json;base64,e30=', metro), 'data:application/json;base64,e30=');
  // what fetch() would still read as another host: leading space, tab, newline
  for (const u of [' http://evil.example:9/x.map', '\thttp://evil.example:9/x.map', '\nhttp://evil.example:9/x.map', 'http://evil.example:9/\nx.map'])
    assert.equal(onMetro(u, metro), 'http://127.0.0.1:8081/x.map', JSON.stringify(u));
  for (const u of ['javascript:alert(1)', 'file:///etc/passwd', 'ftp://evil.example/x', 'not a url']) assert.equal(onMetro(u, metro), null, u);
});

test('e2e control endpoint: a request with a foreign Host or Origin is refused', async () => {
  // the runner checks the endpoint as a DNS-rebound page and as a cross-site POST would
  const script = `const u = new URL(process.env.LEAKTRAIL_URL); const http = require('node:http');
    const ask = (headers, method) => new Promise((r) => http.request({ host: u.hostname, port: u.port, path: '/status', method, headers }, (res) => { res.resume(); r(res.statusCode); }).end());
    Promise.all([ask({}, 'GET'), ask({ host: 'evil.example:' + u.port }, 'GET'), ask({ origin: 'https://evil.example' }, 'POST')])
      .then((c) => { console.log(c.join(',')); process.exit(0); });`;
  const out = await new Promise<string>((resolve, reject) => {
    const p = spawn(process.execPath, [BIN, 'e2e', '--port', '8199', '--ctl-port', '0', '--no-ui', '--no-final-check', '--', process.execPath, '-e', script], { env: { ...process.env, PATH: path.dirname(process.execPath), CI: '1' } });
    let o = '';
    p.stdout.on('data', (d) => (o += d));
    const t = setTimeout(() => { p.kill('SIGKILL'); reject(new Error('timeout')); }, 20000);
    p.on('close', () => { clearTimeout(t); resolve(o); });
  });
  assert.match(out, /^200,403,403$/m);
});
