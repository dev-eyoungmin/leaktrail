#!/usr/bin/env node
// leaktrail performance benchmark (reproducible). Drives the fixture app (examples/fixture-app) over
// Metro's debugger connection; no app UI interaction needed.
//   node bench/perf.mjs [--port 8090] [--rounds 2] [--session 45000]   (after `npm run build:cli`)
// Phases:
//   1. dev-session cost: identical navigation sessions with leaktrail OFF (not
//      injected) vs ON (injected, watching). JS frame gaps (rAF), old-gen GCs,
//      live heap after the session. Alternating rounds, fresh JS reload each.
//   2. injection cost, watch poll cost, background slice costs, detection latency.
//   3. unmount-phase A/B on the 10k-fiber screens (setEnabled on/off).
//   4. microbenchmark of leaktrail's own unmount work.
import fs from 'node:fs';
import path from 'node:path';
import { connect } from '../packages/cli/dist/lib/cdp.js';

const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map((s) => s.trim().split(/\s+/)));
const PORT = Number(args.port || 8090), ROUNDS = Number(args.rounds || 2), SESSION = Number(args.session || 45000);
const PHASES = String(args.phases || 'accuracy,session,ab,micro,proof').split(','), ABN = Number(args.abn || 10);
const INJECT = fs.readFileSync(new URL('../packages/runtime/dist/inject.js', import.meta.url), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.error(new Date().toTimeString().slice(0, 8), ...a);
let c = await connect({ port: PORT, device: args.device });
const ev = (e) => c.evaluate(e);

async function freshApp() {
  await ev('setTimeout(function(){ nativeModuleProxy.DevSettings.reload() }, 30), 1');
  await sleep(1500);
  for (let i = 0; i < 60; i++) {
    try {
      if ((await ev('typeof __spike_nav')) === 'function') break;
    } catch {
      try { c.close(); } catch {}
      try { c = await connect({ port: PORT, device: args.device }); } catch {}
    }
    await sleep(500);
  }
  await sleep(2000); // let startup settle
  if ((await ev('typeof __leaktrail__')) !== 'undefined') throw new Error('leaktrail still present after reload (in-app import?)');
}

const FRAME_MONITOR = `(function(){var s=globalThis.__frames={gaps:[],run:true};var last=0;function f(t){if(last)s.gaps.push(t-last);last=t;if(s.run)requestAnimationFrame(f)}requestAnimationFrame(f);return 1})()`;
const SCREENS = ['timer', 'store', 'wrong', 'listener', 'global', 'hook', 'heavy', 'async', 'clean', 'big', 'bigstate'];

const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };
const r2 = (x) => Math.round(x * 100) / 100;

async function session(on) {
  const out = { on };
  if (on) {
    const [how, ms] = await ev(`(function(){var t=performance.now();var r=eval(${JSON.stringify(INJECT)});return [r, performance.now()-t]})()`);
    out.injectMs = r2(ms);
    await ev('__leaktrail__.setLog(false), 1');
  }
  const s0 = await ev('HermesInternal.getInstrumentedStats()');
  await ev(FRAME_MONITOR);
  const t0 = Date.now();
  let firstSuspectAt = null, firstActiveAt = null, firstGcAt = null, firstLeakVisitAt = null, poll = 0;
  const pollMs = [];
  while (Date.now() - t0 < SESSION) {
    for (const sc of SCREENS) {
      if (sc === 'timer' && firstLeakVisitAt === null) firstLeakVisitAt = Date.now();
      await ev(`__spike_nav("${sc}"), 1`);
      await sleep(1200);
      await ev('__spike_nav("home"), 1');
      await sleep(400);
      if (on && Date.now() - poll >= 5000) {
        // exactly what `leaktrail watch` does every 5 s, timed inside the app
        poll = Date.now();
        const [n, ms, nActive, nGC] = await ev('(function(){var t=performance.now();var l=__leaktrail__.suspects();var a=l.filter(function(s){return s.active>=1}).length,g=l.filter(function(s){return s.suspect>=2}).length;return [Math.max(a,g), performance.now()-t, a, g]})()');
        pollMs.push(ms);
        if (n && firstSuspectAt === null) firstSuspectAt = Date.now();
        if (nActive && firstActiveAt === null) firstActiveAt = Date.now();
        if (nGC && firstGcAt === null) firstGcAt = Date.now();
      }
      if (Date.now() - t0 >= SESSION) break;
    }
  }
  await ev('__spike_nav("home"), 1');
  await sleep(1500);
  const gaps = await ev('(function(){__frames.run=false;return __frames.gaps})()');
  const s1 = await ev('HermesInternal.getInstrumentedStats()');
  out.frames = gaps.length;
  out.frameGapMs = { p50: r2(pct(gaps, 0.5)), p95: r2(pct(gaps, 0.95)), p99: r2(pct(gaps, 0.99)), max: r2(Math.max(...gaps)) };
  out.framesOver33ms = gaps.filter((g) => g > 33.4).length;
  out.framesOver100ms = gaps.filter((g) => g > 100).length;
  out.naturalOldGenGCs = s1.js_gcSpecific.js_numOGCollections - s0.js_gcSpecific.js_numOGCollections;
  out.gcs = s1.js_numGCs - s0.js_numGCs;
  out.maxGCPauseMs = r2(s1.js_maxGCTime * 1000);
  if (on) {
    const p = await ev('__leaktrail__.perf()');
    out.leaktrail = {
      unmountCalls: p.unmountCalls,
      maxFlushSliceMs: r2(p.maxFlushMs),
      maxTickSliceMs: r2(p.maxTickMs),
      flushes: p.flushes,
      avgTickMs: r2(p.tickMs / Math.max(1, p.ticks)),
      ticks: p.ticks,
      watchesHeld: p.watches,
      pollMsMax: r2(Math.max(...pollMs)),
      pollMsAvg: r2(pollMs.reduce((a, b) => a + b, 0) / pollMs.length),
      detectionLatencyS: firstSuspectAt ? Math.round((firstSuspectAt - firstLeakVisitAt) / 1000) : null,
      firstBySetStateS: firstActiveAt ? Math.round((firstActiveAt - firstLeakVisitAt) / 1000) : null,
      firstByGcS: firstGcAt ? Math.round((firstGcAt - firstLeakVisitAt) / 1000) : null,
      suspectsAtEnd: (await ev('__leaktrail__.suspects()')).filter((x) => x.active >= 1 || x.suspect >= 2).map((x) => `${x.name}:${x.active >= 1 ? 'setState' : 'gc'}`),
      selfCost: await ev('__leaktrail__.selfCost()'),
    };
  }
  // live heap after the session (forced GC is fine here: this is a test instance)
  await c.send('HeapProfiler.collectGarbage');
  await c.send('HeapProfiler.collectGarbage');
  out.liveHeapMB = r2((await ev('HermesInternal.getInstrumentedStats()')).js_allocatedBytes / 1048576);
  return out;
}

const result = { date: new Date().toISOString(), phases: PHASES, env: {}, accuracy: [], sessions: [], ab: {}, micro: [], proof: [] };
const props = await ev('HermesInternal.getRuntimeProperties()');
result.env = { hermes: props['OSS Release Version'] || props['Build'] || null, gc: props.GC, target: c.target.title };

// 0. accuracy: every fixture flow on a fresh app; expected type + culprit
const EXPECT = {
  timer: ['TickerBadge timer App.tsx:10'],
  store: ['StoreCounter subscription App.tsx:27'],
  wrong: ['WrongCleanupCounter subscription App.tsx:46'],
  listener: ['AppStateBadge event-listener App.tsx:66'],
  global: ['LastSetterLabel global-reference App.tsx:80'],
  hook: ['ClockLabel timer src/hooks.ts:7'],
  heavy: ['HeavyFeed subscription App.tsx:118'],
  selrow: ['SelectableRow subscription App.tsx:213'],
  async: [], clean: [], big: [], bigstate: [],
};
async function runFlow(flow) {
  const { execFileSync } = await import('node:child_process');
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const json = path.join(root, 'bench/results', `proof-${flow}.json`);
  const t0 = Date.now();
  try {
    execFileSync('node', [path.join(root, 'packages/cli/dist/bin/leaktrail.js'), 'run', '--flow', path.join(root, 'examples/fixture-app/flows', `${flow}.json`), '--port', String(PORT), '--root', path.join(root, 'examples/fixture-app'), '--json', json], { stdio: 'ignore' });
  } catch {} // exit code 1 = leaks found
  const wall = Date.now() - t0;
  const rep = JSON.parse(fs.readFileSync(json, 'utf8'));
  const flowDef = JSON.parse(fs.readFileSync(path.join(root, 'examples/fixture-app/flows', `${flow}.json`), 'utf8'));
  const scripted = (flowDef.visit || []).reduce((a, s) => a + (s.wait || 0), 0) * 3 + (flowDef.setup || []).reduce((a, s) => a + (s.wait || 0), 0);
  c.close();
  c = await connect({ port: PORT, device: args.device });
  return { rep, wall, scripted };
}
if (PHASES.includes('accuracy')) log('phase 0: accuracy (fresh app per flow)');
for (const flow of PHASES.includes('accuracy') ? Object.keys(EXPECT) : []) {
  await freshApp();
  const { rep, wall, scripted } = await runFlow(flow);
  const got = rep.leaks.map((l) => `${l.component} ${l.type} ${l.culprit.file}:${l.culprit.line}`).sort();
  const want = [...EXPECT[flow]].sort();
  const a = { flow, pass: JSON.stringify(got) === JSON.stringify(want), got, want, notLeaks: rep.notLeaks, settleMs: rep.stats.settleMs, afterFlowMs: wall - scripted };
  result.accuracy.push(a);
  log(' ', a.pass ? 'PASS' : 'FAIL', flow, JSON.stringify(got), 'settle', a.settleMs, 'ms');
}

if (PHASES.includes('session')) log('phase 1+2: dev sessions', ROUNDS, 'rounds ×', SESSION / 1000, 's');
for (let r = 0; PHASES.includes('session') && r < ROUNDS; r++) {
  for (const on of r % 2 ? [true, false] : [false, true]) {
    await freshApp();
    log(` round ${r + 1} leaktrail ${on ? 'ON ' : 'OFF'}`);
    const s = await session(on);
    s.round = r + 1;
    result.sessions.push(s);
    log('  ', JSON.stringify(s));
  }
}

if (PHASES.includes('ab') || PHASES.includes('micro')) {
  await freshApp();
  await ev(INJECT);
  await ev('__leaktrail__.setLog(false), 1');
}
if (PHASES.includes('ab')) log('phase 3: unmount-phase A/B, n =', ABN, 'each');
for (const screen of PHASES.includes('ab') ? ['big', 'bigstate'] : []) {
  const res = { on: [], off: [] };
  for (let i = 0; i < ABN * 2; i++) {
    const mode = i % 2 ? 'off' : 'on';
    await ev(`__leaktrail__.setEnabled(${mode === 'on'}), 1`);
    await ev(`__spike_nav("${screen}"), 1`); await sleep(1500);
    // unmount phase is timed by the commit hooks, which run even when watching is off
    await ev('__leaktrail__.perfReset(), 1');
    await ev('__spike_nav("home"), 1'); await sleep(900);
    res[mode].push((await ev('__leaktrail__.perf()')).unmountMs);
  }
  await ev('__leaktrail__.setEnabled(true), 1');
  const st = (a) => ({ n: a.length, median: r2(pct(a, 0.5)), mean: r2(a.reduce((x, y) => x + y, 0) / a.length), p90: r2(pct(a, 0.9)), min: r2(Math.min(...a)), max: r2(Math.max(...a)) });
  // bootstrap 95% CI of (on - off) for median and mean: is the difference above the noise?
  const boot = (f) => {
    const d = [];
    const pick = (a) => Array.from(a, () => a[Math.floor(Math.random() * a.length)]);
    for (let b = 0; b < 4000; b++) d.push(f(pick(res.on)) - f(pick(res.off)));
    return [r2(pct(d, 0.025)), r2(pct(d, 0.975))];
  };
  const med = (a) => pct(a, 0.5), mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  result.ab[screen] = { on: st(res.on), off: st(res.off), diffMedianCI95: boot(med), diffMeanCI95: boot(mean), raw: res };
  const { raw, ...shown } = result.ab[screen];
  log(' ', screen, JSON.stringify(shown));
}

if (PHASES.includes('micro')) log('phase 4: microbenchmark');
for (const every of PHASES.includes('micro') ? [1000000, 5, 1] : []) {
  const runs = [];
  for (let i = 0; i < 5; i++) runs.push(await ev(`__leaktrail__.bench(10000, ${every})`));
  const um = runs.map((x) => x.unmountMs), fl = runs.map((x) => x.flushTotalMs);
  result.micro.push({ fibers: 10000, stateful: every === 1 ? '100%' : every === 5 ? '20%' : '0%', unmountMsMedian: r2(pct(um, 0.5)), flushTotalMsMedian: r2(pct(fl, 0.5)) });
}
if (PHASES.includes('micro')) log(' ', JSON.stringify(result.micro));

// 5. proof stage on a fresh test instance: `leaktrail run` end to end
if (PHASES.includes('proof')) log('phase 5: proof runs (fresh app each)');
for (const flow of PHASES.includes('proof') ? ['clean', 'timer', 'all', 'heavy'] : []) {
  await freshApp();
  const { rep, wall, scripted } = await runFlow(flow);
  const p = { flow, leaks: rep.leaks.length, snapshotMB: r2((rep.stats.snapshotBytes || 0) / 1048576), snapshotMs: rep.stats.snapshotMs || 0, analyzeMs: rep.stats.analyzeMs, settleMs: rep.stats.settleMs, wallMs: wall, scriptedWaitMs: scripted, afterFlowMs: wall - scripted };
  result.proof.push(p);
  log(' ', JSON.stringify(p));
}

const file = path.join(path.dirname(new URL(import.meta.url).pathname), 'results', `perf-${result.date.slice(0, 16).replace(/[:T]/g, '')}.json`);
fs.writeFileSync(file, JSON.stringify(result, null, 2));
console.log(file);
c.close();
process.exit(0);
