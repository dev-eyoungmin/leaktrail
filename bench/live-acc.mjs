#!/usr/bin/env node
// Live/watch-mode accuracy on the fixture app (examples/fixture-app): no snapshot. Per flow: fresh app, inject,
// open the screen, go home, let the app render + run its own GCs, then read
// what the live signals say (active / suspect / kept-by-DevTools).
//   node bench/live-acc.mjs [--port 8090]   (after `npm run build:cli`)
import { connect } from '../packages/cli/dist/lib/cdp.js';
import { ensureRuntime } from '../packages/cli/dist/lib/inject.js';
const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map((s) => s.trim().split(/\s+/)));
const PORT = Number(args.port || 8090);
const EXPECT = { timer: 'TickerBadge', store: 'StoreCounter', wrong: 'WrongCleanupCounter', listener: 'AppStateBadge', global: 'LastSetterLabel', hook: 'ClockLabel', heavy: 'HeavyFeed', selrow: 'SelectableRow', async: null, clean: null, big: null, bigstate: null };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DEVICE = args.device;
let c = await connect({ port: PORT, device: DEVICE });
const ev = (e) => c.evaluate(e);
async function freshApp() {
  await ev('setTimeout(function(){ nativeModuleProxy.DevSettings.reload() }, 30), 1');
  await sleep(1500);
  for (let i = 0; i < 60; i++) {
    try { if ((await Promise.race([ev('typeof __spike_nav'), sleep(5000).then(() => { throw new Error('timeout'); })])) === 'function') break; } catch { try { c.close(); } catch {} try { c = await connect({ port: PORT, device: DEVICE }); } catch {} }
    await sleep(500);
  }
  await sleep(1500);
}
let pass = 0;
for (const [flow, want] of Object.entries(EXPECT)) {
  await freshApp();
  await ensureRuntime(c, { idle: true });
  await ev('__leaktrail__.live(true), 1');
  await ev(`__spike_nav("${flow}"), 1`);
  await sleep(flow === 'async' ? 4000 : 1500);
  await ev('__spike_nav("home"), 1');
  // the app keeps running: renders (store bumps every 500 ms in this app) and GCs.
  // Forced old-gen GCs stand in for the app's own; tick runs as the heartbeat would.
  for (let i = 0; i < 4; i++) {
    await sleep(700);
    await ev('__spike_nav("clean"), 1'); await sleep(200); await ev('__spike_nav("home"), 1');
    await c.send('HeapProfiler.collectGarbage');
    await ev('__leaktrail__.tick(), 1'); await sleep(50); await ev('__leaktrail__.tick(), 1');
  }
  for (let i = 0; i < 4; i++) { await sleep(100); await ev('__leaktrail__.tick(), 1'); }
  const st = await ev('JSON.stringify(__leaktrail__.stats().filter(function(s){return s.active||s.suspect||s.devtools}).map(function(s){return {n:s.name,a:s.active,s:s.suspect,d:s.devtools,u:s.unmounted}}))');
  const rows = JSON.parse(st);
  const red = rows.filter((r) => r.a >= 1 || r.s >= 1).map((r) => r.n);
  const ok = want ? red.includes(want) && red.every((n) => n === want) : red.length === 0;
  if (ok) pass++;
  console.log(ok ? 'PASS' : 'FAIL', flow, JSON.stringify(rows));
}
console.log(`live accuracy ${pass}/${Object.keys(EXPECT).length}`);
process.exit(0);
