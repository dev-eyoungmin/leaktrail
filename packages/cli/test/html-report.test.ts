import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { htmlReport, messagesForReports } from '../src/lib/html-report.ts';

const report = { schemaVersion: 1, app: { title: 'dev.example', device: 'iPhone' }, leaks: [{ id: 'L1', component: 'Ticker</script><b>x', type: 'timer' }], notLeaks: { keptByDevTools: [], reactTransient: [] }, stats: { snapshotBytes: 1 }, flow: { name: null } };

test('html report: one file, page and script inlined, nothing loaded from a server', () => {
  const h = htmlReport(messagesForReports([report]), { savedAt: 1797490000000, version: '9.9.9' });
  assert.ok(h.startsWith('<!DOCTYPE html>') || h.startsWith('<!doctype html>'));
  assert.ok(!h.includes('<script src='), 'no external script');
  assert.ok(!/<link[^>]+href="http/i.test(h), 'no external stylesheet');
  assert.ok(h.includes('1797490000000'), 'the clock is frozen at the save time');
  assert.ok(h.includes('leaktrail 9.9.9'));
});

test('html report: data that contains </script> cannot end the script early', () => {
  const h = htmlReport(messagesForReports([report]));
  const scripts = h.split('<script>').length - 1, ends = h.split('</script>').length - 1;
  assert.equal(scripts, ends, 'every <script> has exactly one </script>');
  assert.ok(h.includes('Ticker<\\/script><b>x'));
});

test('messages for saved reports: hello, connected app, then one finished check per report', () => {
  const m = (messagesForReports([report, { ...report, flow: { name: 'login' } }], { port: 8092 }) as any[]);
  assert.deepEqual(m.map((x) => x.type), ['hello', 'conn', 'check', 'check', 'check', 'check']);
  assert.equal(m[0].port, 8092);
  assert.equal(m[1].app, 'dev.example');
  assert.equal(m[3].state, 'done');
  assert.equal(m[5].name, 'login');
});

test('html report: the page knows it is saved, so it hides what needs a running app', () => {
  const h = htmlReport([{ type: 'hello' }], { savedAt: 1797550000000, version: '0.1.0' });
  assert.match(h, /window\.__LT_SAVED__ = \{ at: SAVED, version: "0\.1\.0" \}/);
  assert.match(h, /classList\.add\('saved'\)/);
  assert.match(h, /\.saved #quick,\.saved #confirm/);
});

test('html report: a content security policy that runs only its own two scripts', () => {
  const h = htmlReport(messagesForReports([report]));
  const csp = (h.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/) || [])[1] || '';
  assert.match(csp, /default-src 'none'/);
  const scripts = [...h.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
  assert.equal(scripts.length, 2);
  for (const s of scripts) assert.ok(csp.includes(s), `${s} in ${csp}`);
  assert.doesNotMatch(csp, /unsafe-inline'[^;]*script|script-src[^;]*unsafe/);
});
