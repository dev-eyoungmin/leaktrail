// The CLI as a process: help, the E2E wrapper's exit codes and control
// endpoint, the in-test client, and the MCP server over stdio.
// No device is needed: Metro is pointed at a port where nothing listens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as esmClient from '../src/e2e-client.ts';
import type { AddressInfo } from 'node:net';

// the two entries of leaktrail/e2e-client: the ES module (TypeScript) and the CommonJS twin for `require`
const cjsClient: typeof esmClient = createRequire(import.meta.url)('../e2e-client.cjs');
const BIN = fileURLToPath(new URL('../src/bin/leaktrail.ts', import.meta.url));
const NODE = process.execPath;
// no adb on PATH: never touch a connected phone or emulator (adb reverse)
const ENV = { ...process.env, PATH: path.dirname(NODE), CI: '1', LEAKTRAIL_URL: '' };
const FREE_METRO = '8197';

function cli(args: string[], { input, timeoutMs = 30000 }: { input?: string; timeoutMs?: number; } = {}): Promise<{ code: number|null; out: string; err: string; }> {
  return new Promise((resolve, reject) => {
    const p = spawn(NODE, [BIN, ...args], { env: ENV, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    const t = setTimeout(() => { p.kill('SIGKILL'); reject(new Error(`timeout: leaktrail ${args.join(' ')}\n${err}`)); }, timeoutMs);
    p.on('exit', (code) => { clearTimeout(t); resolve({ code, out, err }); });
    if (input) p.stdin.end(input); else p.stdin.end();
  });
}

test('help lists every command', async () => {
  const { code, out } = await cli(['--help']);
  assert.equal(code, 0);
  for (const c of ['watch', 'ui', 'status', 'run', 'e2e', 'check', 'native', 'ignore', 'mcp', 'init']) assert.match(out, new RegExp(`leaktrail ${c}\\b`));
});

test('e2e passes the runner\'s failing exit code through', async () => {
  const r = await cli(['e2e', '--port', FREE_METRO, '--ctl-port', '0', '--no-ui', '--no-final-check', '--', NODE, '-e', 'process.exit(3)']);
  assert.equal(r.code, 3, r.err);
  assert.match(r.err, /E2E command failed \(exit 3\)/);
});

test('e2e gives the runner LEAKTRAIL_URL with a status endpoint', async () => {
  const script = `fetch(process.env.LEAKTRAIL_URL + '/status').then(r => r.json()).then(s => { console.log(JSON.stringify(s)); process.exit(s.attached === false ? 0 : 9); })`;
  const r = await cli(['e2e', '--port', FREE_METRO, '--ctl-port', '0', '--no-ui', '--no-final-check', '--', NODE, '-e', script]);
  assert.equal(r.code, 0, r.err + r.out);
  assert.match(r.out, /"attached":false/);
});

test('e2e with its control port taken: says so and exits instead of hanging', async () => {
  const taken = http.createServer();
  await new Promise((r) => taken.listen(0, '127.0.0.1', () => r(null)));
  try {
    const busy = String((taken.address() as AddressInfo).port);
    const r = await cli(['e2e', '--port', FREE_METRO, '--ctl-port', busy, '--no-ui', '--no-final-check', '--', NODE, '-e', 'process.exit(0)'], { timeoutMs: 10000 });
    assert.notEqual(r.code, 0);
    assert.match(r.err, /EADDRINUSE/);
  } finally {
    taken.close();
  }
});

test('e2e without a running app after the runner: says no check ran, exits 0', async () => {
  const r = await cli(['e2e', '--port', FREE_METRO, '--ctl-port', '0', '--no-ui', '--', NODE, '-e', 'process.exit(0)']);
  assert.equal(r.code, 0, r.err);
  assert.match(r.err, /no check ran/);
});

for (const [entry, { leaktrailCheck, leaktrailReset }] of [['import', esmClient], ['require', cjsClient]] as const) {
  test(`the in-test client (${entry}) is a no-op outside leaktrail e2e`, async () => {
    assert.equal((await leaktrailCheck({ url: '' })).skipped, true);
    assert.equal((await leaktrailReset({ url: '' })).skipped, true);
  });

  test(`the in-test client (${entry}) fails the test on leaks and passes the name and visits`, async () => {
    let body = null;
    const srv = http.createServer((req, res) => {
      let b = '';
      req.on('data', (d) => (b += d));
      req.on('end', () => {
        body = b ? JSON.parse(b) : null;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(req.url === '/check' ? { ok: false, againstBaseline: false, leaks: [{ isNew: true }], text: 'L1 Chat' } : { ok: true }));
      });
    });
    await (new Promise((r) => srv.listen(0, '127.0.0.1', r)) as Promise<void>);
    const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
    try {
      await assert.rejects(leaktrailCheck({ url, name: 'chat flow', visits: 3 }), /1 leak\(s\) — L1 Chat/);
      assert.deepEqual(body, { name: 'chat flow', visits: 3 });
      assert.equal((await leaktrailCheck({ url, fail: false })).ok, false);
      assert.equal((await leaktrailReset({ url })).ok, true);
    } finally {
      srv.close();
    }
  });
}

test('MCP server: initialize, list tools, unknown method', async () => {
  const lines = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'nope' },
  ].map((m) => JSON.stringify(m)).join('\n') + '\n';
  const { code, out } = await cli(['mcp'], { input: lines });
  assert.equal(code, 0);
  const msgs = out.trim().split('\n').map((l: string) => JSON.parse(l));
  assert.equal(msgs.length, 3); // no reply to a notification
  assert.equal(msgs[0].result.serverInfo.name, 'leaktrail');
  const names = msgs[1].result.tools.map((t: { name: string; }) => t.name);
  for (const n of ['leaktrail_status', 'leaktrail_check', 'leaktrail_get_leak', 'leaktrail_ignore']) assert.ok(names.includes(n), n);
  assert.equal(msgs[2].error.code, -32601);
});
