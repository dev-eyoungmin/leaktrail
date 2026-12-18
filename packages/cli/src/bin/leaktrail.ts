#!/usr/bin/env node
// leaktrail CLI
//   leaktrail run   --flow flow.json [--visits 3] [--port 8081] [--json out.json] [--keep-snapshot file] [--settle 3000 (max ms)]
//       Test instance: proof mode → run the flow N times → settle → GC → snapshot → analyze.
//   leaktrail check [--port 8081] [--json out.json]
//       Test instance: analyze everything unmounted so far (after your own E2E flow).
//   leaktrail watch [--port 8081]
//       Your running dev app: attach (inject the runtime if it is not there),
//       print suspects as the app's own GCs find them, re-attach after reloads.
//       Never pauses the app.
//   leaktrail suspects [--port 8081]
//       Any instance: read watch-mode suspects once. Never pauses the app.
// Nothing has to be installed in the app: the runtime is sent in over the
// debugger connection (an npm import of @leaktrail/runtime also works).
import fs from 'node:fs';
import { pkgUrl } from '../lib/paths.ts';
import path from 'node:path';
import { connect } from '../lib/cdp.ts';
import { ensureRuntime } from '../lib/inject.ts';
import { formatReport } from '../lib/format.ts';
import { check, status } from '../lib/core.ts';
import { workOn } from '../lib/work.ts';
import { loadConfig, addIgnore, newSince } from '../lib/config.ts';
import { ensureReverse, appInfo } from '../lib/device.ts';
import { asError } from '../lib/errors.ts';

const USAGE = `usage (several apps on one Metro: add --device "<name>", --serial <adb serial> or --udid <simulator>):
  leaktrail          [--port 8081] [--no-open]     same as \`leaktrail ui\`: opens the live dashboard in your browser
  leaktrail watch    [--port 8081] [--cost]        your running dev app: live suspects, never pauses it
  leaktrail ui       [--port 8081] [--ui-port 4410] live dashboard in the browser (same, with a GUI)
       [--stacks]                                   record where objects are made while attached, for Check now / e2e (slows the app)
       [--toast]                                    one line in the app when Confirm finds leaks (dev builds; iOS: simulator with native --launch)
  leaktrail status   [--port 8081]                 JSON: what watch mode has seen so far
  leaktrail run      --flow flow.json [--visits 3] test instance: run a flow, snapshot, judge
       [--no-growth]                                3+ visits: also what grows every visit and the app's memory per visit
       [--no-native-heap]                           Android debug builds: skip recording who keeps native memory
       [--ios-classes]                              iOS simulator: native objects by class, before and after (adds about 10 s per scan)
       [--stacks]                                   also where each leaked object was made (slows allocation in the app while it runs)
       [--toast]                                    one line in the app when leaks are found (dev builds; iOS: simulator with native --launch)
  leaktrail growth   [--visits N] [--json out.json] memory that grows every visit: snapshot, you open and close
                                                    the screen, snapshot (+ the app's whole memory)
  leaktrail e2e      [options] -- <E2E command>    run Maestro / Detox / e2e.com / any runner with leaktrail watching;
       [--visits 3] [--ctl-port 4420]               judge after it (or from the test: POST $LEAKTRAIL_URL/check),
       [--no-final-check]                           exit 1 on leaks (same --json / --html / --fail-on-new / --no-native as check)
       [--ui-port 4410] [--no-open] [--no-ui]       live dashboard during the run (opens unless CI is set)
  leaktrail check    [--json out.json] [--visits N] test instance: judge everything unmounted so far
       [--fail-on-new --baseline old.json]         exit 1 only for leaks not in the baseline
       [--no-native] [--keep-dump f.hprof]         Android debug builds: skip / keep the heap dump of native views
       [--html report.html]                        also the dashboard as one file (opens offline; for CI artifacts)
  leaktrail html     <report.json> [--out f.html]  a saved --json report (check, run, e2e) as the dashboard in one file
  leaktrail native   [--launch] [--bundle id]      iOS simulator: native views that outlive React Native's delete
  leaktrail ignore   <signature> --reason "..."    accept a leak (leaktrail.config.json)
  leaktrail mcp                                    MCP server over stdio (for coding agents)
  leaktrail init                                   write the agent skill into this project`;

// no command (or only options): the dashboard, the usual way to start
const args = process.argv.slice(2);
const [cmd, ...argv] = !args.length || args[0].startsWith('--') && !['--help', '--version'].includes(args[0]) ? ['ui', ...args] : args;
// `leaktrail e2e [options] -- <E2E command>`: everything after -- is the runner's
const dd = argv.indexOf('--');
const rest = dd >= 0 ? argv.slice(0, dd) : argv;
const childCommand = dd >= 0 ? argv.slice(dd + 1) : [];
const opt: Record<string,any> = {};
// on/off flags never take a value: `growth --ios-classes start` keeps `start`
const SWITCHES = new Set(['fail-on-new', 'ios-classes', 'stacks', 'toast', 'no-final-check', 'no-growth', 'no-native-heap', 'no-native', 'no-open', 'no-ui', 'test-retain', 'launch', 'help', 'version']);
for (let i = 0; i < rest.length; i++) if (rest[i].startsWith('--')) { const k = rest[i].slice(2); opt[k] = SWITCHES.has(k) || rest[i + 1]?.startsWith('--') || rest[i + 1] === undefined ? true : rest[++i]; }
// --port 8081,8082: the dashboard watches several Metro servers (docs/33); other commands use the first
const ports = String(opt.port || 8081).split(',').map((x) => Number(x.trim())).filter(Boolean);
const port = ports[0] || 8081;
// which app, when several share Metro: a device (--serial / --udid), then an app on it (--device)
const device = [opt.serial || opt.udid, opt.device].filter(Boolean).join(' & ') || undefined;
// Android apps reach Metro on this Mac through adb reverse (what `expo start --android` does)
const reverse = () => {
  for (const p of cmd === 'ui' ? ports : [port]) {
    const added = ensureReverse(p, opt.serial);
    if (added.length) console.error(`adb reverse tcp:${p} on ${added.join(', ')} (Expo Go: open exp://127.0.0.1:${p})`);
  }
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  if (cmd === '--version' || cmd === 'version' || cmd === '-v') {
    console.log(JSON.parse(fs.readFileSync(pkgUrl('package.json'), 'utf8')).version);
    return;
  }
  if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h' || opt.help || argv.includes('-h')) {
    console.log(USAGE);
    return;
  }
  if (['watch', 'ui', 'status', 'suspects', 'run', 'check'].includes(cmd)) reverse();
  if (cmd === 'e2e') {
    reverse();
    const { runE2E } = await import('../lib/e2e.ts');
    process.exitCode = await runE2E({ port, device, command: childCommand, ctlPort: Number(opt['ctl-port'] || 4420), json: opt.json === true ? 'leaktrail-report.json' : opt.json || null, html: opt.html === true ? 'leaktrail-report.html' : opt.html || null, failOnNew: !!opt['fail-on-new'], baseline: opt.baseline || null, root: opt.root || process.cwd(), native: !opt['no-native'], visits: opt.visits ? Number(opt.visits) : null, settleMs: Number(opt.settle || 3000), finalCheck: !opt['no-final-check'], ui: !opt['no-ui'], uiPort: Number(opt['ui-port'] || 4410), open: !opt['no-open'] && !process.env.CI, stacks: !!opt.stacks, toast: !!opt.toast });
    // never keep a CI job waiting on a leftover socket
    setTimeout(() => process.exit(process.exitCode), 2000).unref();
    return;
  }
  if (cmd === 'html') {
    const src = rest[0] && !rest[0].startsWith('--') ? rest[0] : null;
    if (!src) { console.error('usage: leaktrail html <report.json> [--out report.html]'); process.exitCode = 2; return; }
    const j = JSON.parse(fs.readFileSync(src, 'utf8'));
    const out = typeof opt.out === 'string' ? opt.out : src.replace(/\.json$/i, '') + '.html';
    await writeHtml(out, Array.isArray(j) ? j : [j]);
    console.log(out);
    return;
  }
  if (cmd === 'watch') return watch();
  if (cmd === 'mcp') return (await import('../lib/mcp.ts')).serve();
  if (cmd === 'ui') {
    // the dashboard in the browser + the terminal UI (lib/terminal.ts; plain lines when not a terminal)
    const ui = await (await import('../lib/ui-server.ts')).serveUi({ port, ports, uiPort: Number(opt['ui-port'] || 4410), open: !opt['no-open'], udid: opt.udid, device, quiet: true, iosClasses: !!opt['ios-classes'], stacks: !!opt.stacks, toast: !!opt.toast });
    const version = JSON.parse(fs.readFileSync(pkgUrl('package.json'), 'utf8')).version;
    // started by the Expo DevTools plugin (F18): stop together with `expo start`
    if (opt['parent-pid']) {
      const pp = Number(opt['parent-pid']);
      setInterval(() => { try { process.kill(pp, 0); } catch { process.exit(0); } }, 2000);
    }
    if (opt['parent-pid'] && !process.stdout.isTTY) return; // no terminal UI in the background
    return (await import('../lib/terminal.ts')).startTerminal(ui, { port, version, open: !opt['no-open'] });
  }
  if (cmd === 'growth') {
    // growth check by hand (docs/31 §1): first snapshot, the person opens and closes the screen, second snapshot
    const { withApp, growthStart, growthCheck } = await import('../lib/core.ts');
    const { formatGrowth, formatMemory, formatNativeHeap } = await import('../lib/format.ts');
    ensureReverse(port);
    console.log('leaktrail growth: open the screen once before this (caches fill on the first visit). Taking the first snapshot…');
    const st = await withApp(port, (cdp) => growthStart(cdp, { udid: opt.udid, nativeHeap: !opt['no-native-heap'], iosClasses: !!opt['ios-classes'] }), { device });
    console.log(`leaktrail growth: first snapshot taken (${(st.snapshotMs / 1000).toFixed(1)} s).`);
    console.log('Open and close the screen you suspect 3 or more times, then press Enter (do not reload the app).');
    await new Promise((r) => { process.stdin.resume(); process.stdin.once('data', r); });
    process.stdin.pause();
    const visits = Number(opt.visits) || await new Promise((r) => {
      process.stdout.write('How many times did you open and close it? ');
      process.stdin.resume();
      process.stdin.once('data', (d) => { process.stdin.pause(); r(Number(String(d).trim()) || 1); });
    });
    const r = await withApp(port, (cdp) => growthCheck(cdp, st, { visits }), { device });
    console.log('');
    console.log([...formatGrowth(r.growth), ...(r.memory ? ['', ...formatMemory(r.memory)] : []), ...(r.nativeHeap ? ['', ...formatNativeHeap(r.nativeHeap)] : [])].join('\n'));
    if (opt.json) fs.writeFileSync(opt.json === true ? 'leaktrail-growth.json' : opt.json, JSON.stringify(r, (k, v) => (k === 'samples' ? undefined : v), 2));
    return;
  }
  if (cmd === 'init') return (await import('../lib/init.ts')).init({ root: path.resolve(opt.root || process.cwd()), version: JSON.parse(fs.readFileSync(pkgUrl('package.json'), 'utf8')).version });
  if (cmd === 'native') {
    const n = await import('../lib/native-ios.ts');
    const udid = opt.udid || n.bootedSimulator();
    if (!udid) throw new Error('no booted iOS simulator');
    const bundle = opt.bundle || 'host.exp.Exponent';
    if (opt.launch) {
      n.launchWithNative({ udid, bundle, url: opt.url || (bundle === 'host.exp.Exponent' ? `exp://127.0.0.1:${port}` : null), testRetain: opt['test-retain'] });
      console.log(`launched ${bundle} with the native layer (nothing installed in the project)`);
      return;
    }
    const r = n.readNative({ udid, bundle });
    console.log(opt.json ? JSON.stringify(r, null, 2) : n.formatNative(r));
    process.exitCode = r && r.suspects.length ? 1 : 0;
    return;
  }
  if (cmd === 'ignore') {
    const sig = rest.find((x) => !x.startsWith('--') && x !== opt.reason && x !== opt.component);
    const r = addIgnore(loadConfig(path.resolve(opt.root || process.cwd())), { signature: sig, component: opt.component, reason: opt.reason });
    console.log(`added to ${r.file} (${r.ignore.length} entr${r.ignore.length > 1 ? 'ies' : 'y'})`);
    return;
  }
  if (cmd === 'suspects' || cmd === 'status') {
    console.log(JSON.stringify(await status({ port, udid: opt.udid, device }), null, 2));
    return;
  }
  if (cmd !== 'run' && cmd !== 'check') {
    console.error(`unknown command: ${cmd}\n\n${USAGE}`);
    process.exitCode = 2;
    return;
  }
  const flow = cmd === 'run' ? JSON.parse(fs.readFileSync(opt.flow, 'utf8')) : null;
  if (flow && !flow.name) flow.name = path.basename(opt.flow);
  const report = await check({ port, device, flow, visits: opt.visits, settleMs: Number(opt.settle || 3000), root: opt.root || process.cwd(), keepSnapshot: opt['keep-snapshot'] || null, native: !opt['no-native'], keepDump: opt['keep-dump'] || null, growthCheck: !opt['no-growth'], nativeHeap: !opt['no-native-heap'], iosClasses: !!opt['ios-classes'], stacks: !!opt.stacks, toast: !!opt.toast, udid: opt.udid, onPause: ({ heapBytes, estMs }: { heapBytes: number; estMs: number|null; }) => console.error(`leaktrail: taking a heap snapshot — the app's JS thread pauses ${estMs ? `about ${(estMs / 1000).toFixed(1)} s (estimated from its ${Math.round(heapBytes / 1048576)} MB heap)` : 'a few seconds'}`) });
  if (opt.json) fs.writeFileSync(opt.json === true ? 'leaktrail-report.json' : opt.json, JSON.stringify(report, null, 2));
  if (opt.html) await writeHtml(opt.html === true ? 'leaktrail-report.html' : opt.html, [report]);
  console.log(formatReport(report, { visits: report.flow.visits, flowName: report.flow.name }));
  let failing = report.leaks;
  if (opt['fail-on-new']) {
    const base = opt.baseline && fs.existsSync(opt.baseline) ? JSON.parse(fs.readFileSync(opt.baseline, 'utf8')) : { leaks: [] };
    failing = newSince(report, base);
    console.log(failing.length ? `\n${failing.length} new since ${opt.baseline || 'no baseline'}: ${failing.map((l: { signature: string; }) => l.signature).join(', ')}` : `\nno new leaks since ${opt.baseline || 'no baseline'}`);
  }
  process.exitCode = failing.length ? 1 : 0;
}
/** F15: reports as the dashboard in one file. */
async function writeHtml(file: string, reports: any[]) {
  const { htmlReport, messagesForReports } = await import('../lib/html-report.ts');
  fs.writeFileSync(file, htmlReport(messagesForReports(reports, { port }), { version: JSON.parse(fs.readFileSync(pkgUrl('package.json'), 'utf8')).version }));
}
const clock = () => new Date().toTimeString().slice(0, 8);

async function watch() {
  const every = Number(opt.interval || 5000);
  const seen: Map<string,number>&{ workCache?: object; } = new Map(); // path -> suspect count already printed
  for (;;) {
    let cdp;
    try {
      cdp = await connect({ port, device });
    } catch (err) { const e = asError(err);
      if (e.code === 'AMBIGUOUS' || e.code === 'NO_MATCH') {
        // several apps: say which and stop (no silent pick); waits if the chosen one is not there yet
        if (e.code === 'AMBIGUOUS' || !seen.has('__nomatch')) console.log(`[${clock()}] ${e.message}`);
        if (e.code === 'AMBIGUOUS') return void (process.exitCode = 2);
        seen.set('__nomatch', 1);
        await sleep(3000);
        continue;
      }
      console.log(`[${clock()}] waiting for a development app on Metro :${port} ...`);
      await sleep(3000);
      continue;
    }
    let closed = false;
    cdp.onClose(() => (closed = true));
    try {
      const how = await ensureRuntime(cdp, { idle: true });
      await cdp.evaluate('__leaktrail__.setLog(false), 1'); // we print here instead
      const info = await appInfo(cdp);
      console.log(`[${clock()}] attached to ${info.label} (${how === 'injected' ? 'runtime injected, nothing installed in the app' : 'runtime already in the app'})`);
      console.log(`           watching every stateful component that unmounts; no forced GC, no snapshot, nothing drawn in the app`);
      seen.workCache = {}; // source map and timer places belong to this bundle
      while (!closed) {
        await sleep(every);
        if (closed) break;
        const list = await cdp.evaluate('typeof __leaktrail__ === "object" ? __leaktrail__.suspects() : null');
        if (list === null) {
          seen.clear();
          seen.workCache = {};
          const h = await ensureRuntime(cdp, { idle: true });
          await cdp.evaluate('__leaktrail__.setLog(false), 1');
          console.log(`[${clock()}] app reloaded → re-attached (${h})`);
          continue;
        }
        for (const s of list) {
          // one line when first suspected, then only when the count has doubled
          const level = Math.max(s.active * 2, s.suspect); // one instance that keeps getting setState is enough
          const last = seen.get(s.path) || 0;
          if (level < 2 || (last && level < last * 2)) continue;
          seen.set(s.path, level);
          const why = s.active >= 1 ? `${s.active} of ${s.unmounted} unmounted instance${s.unmounted > 1 ? 's' : ''} still receive setState (a timer or subscription is still wired to ${s.active > 1 ? 'them' : 'it'})` : `${s.suspect} of ${s.unmounted} unmounted instances still alive after the app's own GC`;
          console.log(`[${clock()}] ${last ? 'still growing' : 'suspect'}: ${s.name} — ${why}\n           where ${s.screen && s.screen !== s.name ? s.screen + ' screen ▸ ' : ''}${s.path}`);
        }
        // Work after close: the same setInterval created again on every visit
        const work = await workOn(cdp, { root: opt.root || process.cwd(), cache: (seen.workCache ||= {}) }).catch(() => null);
        for (const t of work?.timers || []) {
          const k = `__t ${t.file}:${t.line}`;
          if (!t.file || t.running < 2 || t.running <= (seen.get(k) || 0)) continue;
          seen.set(k, t.running);
          console.log(`[${clock()}] still running: ${t.running} copies of the setInterval at ${t.file}:${t.line} — created again on each visit, never cleared`);
        }
        // Kept alive by React DevTools itself (react-devtools-core 6.1.x keeps
        // some Fabric host instances after unmount): shown once, never as a leak.
        const dt = await cdp.evaluate('__leaktrail__.stats().reduce(function(n,s){return n+(s.devtools||0)},0)');
        if (dt > 0 && dt >= (seen.get('__dt') || 0) * 2) {
          seen.set('__dt', dt);
          console.log(`[${clock()}] not counted: ${dt} unmounted component${dt > 1 ? 's are' : ' is'} kept alive by React DevTools itself (dev builds only; a known react-devtools-core bug, not your code)`);
        }
        if (list.some((s: { active: number; suspect: number; }) => s.active >= 1 || s.suspect >= 2) && !seen.has('__hint')) {
          seen.set('__hint', 1);
          console.log(`           → why and where: run \`leaktrail run --flow <flow>\` on a test instance (never this app)`);
        }
        if (opt.cost && Date.now() - (seen.get('__cost') || 0) > 60000) {
          seen.set('__cost', Date.now());
          const c = await cdp.evaluate('__leaktrail__.selfCost()');
          console.log(`[${clock()}] leaktrail cost so far: unmount work ${c.unmountMsTotal} ms over ${c.unmountCalls} unmounts · background ${+(c.flushMsTotal + c.tickMsTotal).toFixed(1)} ms (max slice ${Math.max(c.flushMaxSliceMs, c.tickMaxSliceMs)} ms) · ~${Math.round(c.heapBytesEstimate / 1024)} KB · forced GC 0`);
        }
      }
    } catch (err) { const e = asError(err);
      if (!closed && !e.pageRemoved) console.log(`[${clock()}] connection lost (${e.message}); retrying`);
    }
    try { cdp.close(); } catch {}
    // RN 0.89+ names the reason: the app reloaded or quit, so look for its new page
    console.log(`[${clock()}] ${cdp.closeInfo()?.pageRemoved ? 'app reloaded or closed' : 'disconnected'}; reconnecting`);
    await sleep(1500);
  }
}

main().catch((e) => {
  if (process.env.LEAKTRAIL_DEBUG) console.error(e && e.stack);
  console.error('leaktrail:', e.message);
  process.exitCode = 2;
});
