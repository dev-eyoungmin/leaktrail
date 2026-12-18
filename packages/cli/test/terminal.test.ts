// The terminal side of `leaktrail` when it is not a terminal (pipe, CI):
// plain lines, no keys, no escape codes. And `leaktrail init`'s output.
// The interactive screen (logo animation, keys) is checked by hand in a pty
// (docs/30 §10). No device is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BIN = fileURLToPath(new URL('../src/bin/leaktrail.ts', import.meta.url));
const TERM = new URL('../src/lib/terminal.ts', import.meta.url).href;
const NODE = process.execPath;
const ENV = { ...process.env, PATH: path.dirname(NODE), CI: '1' };

function run(args: string[], { ms = 15000, killAfter }: { ms?: number; killAfter?: number; } = {}): Promise<{ code: number|null; out: string; err: string; }> {
  return new Promise((resolve, reject) => {
    const p = spawn(NODE, args, { env: ENV, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    const t = setTimeout(() => { p.kill('SIGKILL'); reject(new Error('timeout\n' + err)); }, ms);
    if (killAfter) setTimeout(() => p.kill('SIGTERM'), killAfter);
    p.on('exit', (code) => { clearTimeout(t); resolve({ code, out, err }); });
  });
}

// a fake dashboard server: the same messages serveUi pushes
const FAKE = `
import { startTerminal } from ${JSON.stringify(TERM)};
const L = new Set(), emit = (m) => { for (const f of L) f(m); };
startTerminal({ url: 'http://127.0.0.1:4410', on: (f) => (L.add(f), () => L.delete(f)) }, { port: 8081, version: '9.9.9' });
emit({ type: 'conn', state: 'waiting' });
emit({ type: 'conn', state: 'choose', choices: [{ id: 'a', app: 'com.a', device: 'iPhone 17' }, { id: 'b', app: 'com.b', device: 'Pixel 9' }] });
emit({ type: 'conn', state: 'connected', info: { appId: 'com.a', device: 'iPhone 17', os: 'iOS 26.2', reactNative: '0.83.0' } });
emit({ type: 'ev', ev: { e: 'closed', items: [{ name: 'DetailScreen', path: 'App > DetailScreen', n: 1 }, { name: 'Row', path: 'App > DetailScreen > Row', n: 3 }] } });
emit({ type: 'ev', ev: { e: 'gc', forced: true } });
emit({ type: 'ev', ev: { e: 'freed', items: [{ path: 'App > DetailScreen > Row', n: 3 }] } });
emit({ type: 'quick', held: 1, pause: { maxBlockMs: 30 } });
emit({ type: 'ev', ev: { e: 'suspect', name: 'DetailScreen', path: 'App > DetailScreen', suspect: 1 } });
emit({ type: 'ev', ev: { e: 'suspect', name: 'DetailScreen', path: 'App > DetailScreen', suspect: 1 } });
emit({ type: 'check', state: 'running', pause: { estMs: 2000 } });
emit({ type: 'check', state: 'done', report: { leaks: [{ id: 'L1', component: 'DetailScreen', type: 'listener', retainedBytes: 2048, culprit: { file: '/x/src/Detail.tsx', line: 7 } }], stats: { appPause: { maxBlockMs: 1900 } } } });
emit({ type: 'conn', state: 'waiting' });
setTimeout(() => process.exit(0), 600);
`;

test('not a terminal: plain lines for each event, no escape codes', async () => {
  const { out } = await run(['--input-type=module', '-e', FAKE]);
  assert.doesNotMatch(out, /\x1b\[/);
  const lines = out.trim().split('\n');
  assert.match(lines[0], /^leaktrail 9\.9\.9 · dashboard http:\/\/127\.0\.0\.1:4410 · Metro :8081$/);
  const kinds = lines.slice(1).map((l) => (l.match(/^\d\d:\d\d:\d\d {2}(\S+)/) || [])[1]).filter(Boolean);
  assert.deepEqual(kinds, ['waiting', 'choose', 'connected', 'closed', 'checked', 'suspect', 'confirm', 'leak', 'closed']);
  assert.match(out, /choose .*com\.a \(iPhone 17\), com\.b \(Pixel 9\) · pick one with --device/);
  assert.match(out, /connected +com\.a · iPhone 17 · iOS 26\.2 · RN 0\.83\.0/);
  assert.match(out, /closed +DetailScreen and 3 components/, 'one line per closed screen');
  assert.match(out, /checked +after a GC: 3 freed · 1 still held · JS blocked 30 ms/);
  assert.equal((out.match(/suspect +DetailScreen/g) || []).length, 1, 'one line per suspect, not per event');
  assert.match(out, /leak +L1 DetailScreen · listener · 2 KB · src\/Detail\.tsx:7\n {21,}details http:\/\/127\.0\.0\.1:4410\/#\/leak\/L1/);
  assert.match(out, /closed +the app closed or relaunched/);
});

test('`leaktrail` with no app and no terminal: header, then a waiting line', async () => {
  const { out } = await run([BIN, '--port', '8198', '--ui-port', '4498', '--no-open'], { killAfter: 3500 });
  assert.match(out, /^leaktrail \S+ · dashboard http:\/\/127\.0\.0\.1:4498 · Metro :8198\n/);
  assert.match(out, /waiting +for a development app on Metro :8198/);
  assert.doesNotMatch(out, /\x1b\[/);
});

test('init: lists what it wrote, then the next step; says when .mcp.json already had it', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lt-init-'));
  try {
    const a = await run([BIN, 'init', '--root', root]);
    assert.match(a.out, /✓ \.claude\/skills\/leaktrail\/SKILL\.md +skill for Claude Code/);
    assert.match(a.out, /✓ \.mcp\.json +MCP server "leaktrail"/);
    assert.match(a.out, /Next: +npx leaktrail/);
    assert.doesNotMatch(a.out, /\x1b\[/);
    const b = await run([BIN, 'init', '--root', root]);
    assert.match(b.out, /· \.mcp\.json +MCP server "leaktrail" was already there/);
    assert.ok(fs.existsSync(path.join(root, '.agents/skills/leaktrail/SKILL.md')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// docs/31: the app's memory going up every visit, and growth check results
const FAKE_MEM = `
import { startTerminal } from ${JSON.stringify(TERM)};
const L = new Set(), emit = (m) => { for (const f of L) f(m); };
startTerminal({ url: 'http://127.0.0.1:4410', on: (f) => (L.add(f), () => L.delete(f)) }, { port: 8081, version: '9.9.9' });
emit({ type: 'conn', state: 'connected', info: { appId: 'com.a', device: 'Pixel 9' } });
emit({ type: 'mem', sample: { totalKB: 300000, nativeKB: 190000, bitmapsKB: 50000, jsAllocKB: 4000 } });
const t = (m, kb) => ({ screen: 'PhotoScreen', metric: m, label: { totalKB: 'whole app', nativeKB: 'native heap', bitmapsKB: 'bitmaps' }[m], visits: 4, perVisitKB: kb, jsAlsoGrows: false });
emit({ type: 'memtrend', items: [t('nativeKB', 3000), t('bitmapsKB', 2800), t('totalKB', 3700)] });
emit({ type: 'memtrend', items: [t('totalKB', 3800)] });
emit({ type: 'growth', state: 'started' });
emit({ type: 'growth', state: 'done', report: { growth: { steps: 3, grows: [
  { kind: 'map', module: 'src/feed/cache.ts', perVisit: 1, entriesBefore: 16, entriesAfter: 19, bytesPerVisit: 4944 },
  { kind: 'array', module: 'src/feed/log.ts', perVisit: 1, entriesBefore: 0, entriesAfter: 3, bytesPerVisit: 3520, wasEmpty: true }],
  devOnly: [{ devOnly: 'React DevTools' }] } } });
setTimeout(() => process.exit(0), 600);
`;

test('not a terminal: memory that goes up every visit and growth results, once per screen', async () => {
  const { out } = await run(['--input-type=module', '-e', FAKE_MEM]);
  assert.equal((out.match(/memory {4}/g) || []).length, 1, out);
  assert.match(out, /memory +PhotoScreen · app \+3\.6 MB every visit \(4\) · native, bitmaps · JS flat/);
  assert.match(out, /growth +snapshot taken · open and close the screen 3\+ times, then press g/);
  assert.match(out, /growth +map in feed\/cache\.ts \+1 entry every visit \(16 → 19\) · 5 KB per visit/);
  assert.match(out, /\n {21}array in feed\/log\.ts \+1 entry every visit \(0 → 3\) · 3 KB per visit · was empty at the start/);
  assert.match(out, /1 more in development-build tools \(React DevTools\), not your app/);
});

// docs/32: who keeps native memory, under the growth result
const FAKE_NATIVE = `
import { startTerminal } from ${JSON.stringify(TERM)};
const L = new Set(), emit = (m) => { for (const f of L) f(m); };
startTerminal({ url: 'http://127.0.0.1:4410', on: (f) => (L.add(f), () => L.delete(f)) }, { port: 8081, version: '9.9.9' });
emit({ type: 'conn', state: 'connected', info: { appId: 'com.a', device: 'Pixel 9' } });
emit({ type: 'growth', state: 'started', native: 'android', closes: [] });
emit({ type: 'growth', state: 'started', native: 'android', closes: [['ThumbnailGrid', 2], ['Settings', 1]] });
emit({ type: 'growth', state: 'done', report: { screen: 'ThumbnailGrid', growth: { steps: 3, grows: [], devOnly: [] }, native: {
  how: 'Android heapprofd', classes: [], none: null,
  rows: [{ owner: 'thumb_cache_add', where: 'src/main/cpp/thumbs.cpp:42 · libthumbs.so', per: '512 KB', kind: 'native code (C/C++)', stack: 'a ← b', from: { cls: 'ThumbsModule', pkg: 'expo.modules.thumbs' } }],
  notes: ['Not your app: React Native’s debug LeakChecker 2.3 MB/visit (development builds only).', 'Allocations under 64 KB are sampled, so their sizes are about.'] } } });
setTimeout(() => process.exit(0), 600);
`;

test('not a terminal: native owners under the growth result, and a warning when screens mix', async () => {
  const { out } = await run(['--input-type=module', '-e', FAKE_NATIVE]);
  assert.match(out, /growth +snapshot taken · recording native memory · open and close/);
  assert.equal((out.match(/snapshot taken/g) || []).length, 1, out);
  assert.match(out, /2 screens closed since the snapshot: their per-visit numbers mix/);
  assert.match(out, /growth +ThumbnailGrid · JS: nothing grew by one entry every visit \(3 visits\)/);
  assert.match(out, /native {2}thumb_cache_add {2}thumbs\.cpp:42 · 512 KB every visit · ThumbsModule/);
  assert.match(out, /native {2}not your app: React Native’s debug LeakChecker 2\.3 MB\/visit/);
});
