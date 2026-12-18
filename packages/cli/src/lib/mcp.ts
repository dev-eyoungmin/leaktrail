// `leaktrail mcp`: MCP server over stdio (newline-delimited JSON-RPC 2.0), no
// dependencies. Tools (PRD F9): status, check, get_leak, ignore, and the
// growth check (docs/31): growth_start, growth_check.
// Answers are short: a summary line, then where / type / size / evidence path.
import fs from 'node:fs';
import { pkgUrl } from './paths.ts';
import path from 'node:path';
import readline from 'node:readline';
import { check, status, withApp, growthStart, growthCheck } from './core.ts';
import { ensureReverse } from './device.ts';
import { loadConfig, addIgnore } from './config.ts';
import { formatAndroidNative } from './native-android.ts';
import { heldText, devOnlyText, devOnlyWarning, snapshotWarning, formatGrowth, formatMemory, formatNativeHeap } from './format.ts';
import { asError } from './errors.ts';
import type { Leak, PathStep } from './format.ts';

const VERSION = JSON.parse(fs.readFileSync(pkgUrl('package.json'), 'utf8')).version;
const kb = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : b >= 1024 ? `${(b / 1024).toFixed(1)} KB` : `${b} B`);
const port = { type: 'number', description: 'Metro port of the app (default 8081)' };
const device = { type: 'string', description: 'Which app when several share Metro: part of the device name (e.g. "iPhone 16", "Pixel"), an adb serial or an iOS simulator UDID. Without it and with several apps, the call fails and lists them.' };

const TOOLS = [
  {
    name: 'leaktrail_status',
    description:
      'What leaktrail has seen in the running development app so far (nothing is installed in it). First waits (up to 4 s) until nobody is using the app, then runs one garbage collection over the debugger and judges every component unmounted so far (blocks the app\'s JS thread for tens of ms, measured and returned; the screen keeps drawing). If the app stays busy, no GC is run; checkNow:false only reads, without a GC. Lists suspects: components that still receive setState after unmount, or are still alive after a GC. Suspects are not confirmed leaks: confirm with leaktrail_check on a test instance.',
    inputSchema: { type: 'object', properties: { port, device, checkNow: { type: 'boolean', description: 'Run one GC first and judge everything unmounted so far (default true). false: read only, never pauses the app.' }, udid: { type: 'string', description: 'iOS simulator UDID, for the native layer when several simulators are booted' } }, additionalProperties: false },
  },
  {
    name: 'leaktrail_check',
    description:
      'Confirm leaks with a heap snapshot (pauses the app JS thread for 1–5 s depending on its heap size, about 4.5 s at 72 MB on a simulator — the report gives the measured pause in stats.appPause; use a test instance, not someone\'s working session). Without a flow it judges everything unmounted since leaktrail attached: drive the screens first (e.g. open and close the screen 3 times), then call this. With a flow it runs it itself. Returns each leak with where (component, screen path, culprit file:line), type, retained size, growth per visit and the evidence path. Leaks in leaktrail.config.json are listed as ignored.',
    inputSchema: {
      type: 'object',
      properties: {
        port,
        device,
        flow: { type: 'string', description: 'Optional path to a flow JSON ({ name, visits, setup: [{eval, wait}], visit: [{eval, wait}] })' },
        visits: { type: 'number', description: 'How many times to run the flow visit (default 3)' },
        native: { type: 'boolean', description: 'Android debug builds: also dump the Java heap to find native views still held (default true; the app pauses a few seconds during the dump)' },
        root: { type: 'string', description: 'Project root for file paths and leaktrail.config.json (default: current directory)' },
        toast: { type: 'boolean', description: 'Also show one line in the app when leaks are found, so a person watching the device sees it (default false; development builds only; iOS: only on a simulator launched with `leaktrail native --launch`). The result says whether it was shown.' },
        udid: { type: 'string', description: 'iOS simulator UDID, when several are booted (for toast)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'leaktrail_growth_start',
    description:
      'Start a growth check: memory that gets bigger every time a screen is opened and closed, without a closed screen staying alive (a cache, list, Map or listener array that only grows; native memory or images on Android and the iOS simulator). Takes the first heap snapshot now (pauses the app JS thread like leaktrail_check) and reads the app\'s whole memory. Then open and close the screen 3 or more times and call leaktrail_growth_check with that number. Do not reload the app in between.',
    inputSchema: { type: 'object', properties: { port, device, udid: { type: 'string', description: 'iOS simulator UDID, when several are booted (for the app\'s whole memory)' }, iosClasses: { type: 'boolean', description: 'iOS simulator: also list native objects by class before and after (each scan adds about 10 s; the app keeps running). Android debug builds always record native memory owners.' } }, additionalProperties: false },
  },
  {
    name: 'leaktrail_growth_check',
    description:
      'Finish a growth check started with leaktrail_growth_start: takes the second heap snapshot and lists what grew by at least one entry per visit (object kind, module file, entries before → after, bytes per visit, a sample entry, the path to it), what grew only in development builds (React DevTools, LogBox), and how the app\'s whole memory changed per visit by kind (whole app, native heap, graphics, bitmaps, JS heap). Growth is an observation, not proof: report it as "grows every visit", apart from leaks.',
    inputSchema: { type: 'object', properties: { port, device, visits: { type: 'number', description: 'How many times the screen was opened and closed since leaktrail_growth_start (3+ to say "every visit")' }, root: { type: 'string', description: 'Project root, to name functions in the app\'s own native libraries from its Android build folder (default: current directory)' } }, required: ['visits'], additionalProperties: false },
  },
  {
    name: 'leaktrail_get_leak',
    description: 'Full detail of one leak from the last leaktrail_check: every step of the path that keeps it alive, the culprit, signature and a one-line hint.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'Leak id from leaktrail_check, e.g. "L1"' } }, required: ['id'], additionalProperties: false },
  },
  {
    name: 'leaktrail_ignore',
    description:
      'Accept a leak so it is no longer reported (writes leaktrail.config.json, which the team commits). Only when a person has decided the leak is intended and said why: never to make a check pass.',
    inputSchema: {
      type: 'object',
      properties: {
        signature: { type: 'string', description: 'The leak signature from leaktrail_check (e.g. "timer:Clock@src/Clock.tsx:12")' },
        reason: { type: 'string', description: 'Why it is accepted, in the person\'s words' },
        root: { type: 'string', description: 'Project root (default: current directory)' },
      },
      required: ['signature', 'reason'],
      additionalProperties: false,
    },
  },
];

/** One step of the path that keeps a leak alive (report data). */

let last: any = null; // last check report (also saved to .leaktrail/last-report.json)

function pathText(p: PathStep[]|null|undefined, component: string) {
  return (p || [])
    .map((d) => (d.kind === 'closure' ? `fn ${d.file}:${d.line}` : d.kind === 'bound' ? 'setState' : d.name === 'FiberNode' ? component : d.kind === 'scope' ? (d.module ? `module ${d.file}` : null) : d.name))
    .filter((x) => x && !/^(ArrayStorage|HiddenClass|PropStorage|DictPropertyMap|Environment)/.test(x))
    .join(' → ');
}
const where = (l: Leak) => `${l.componentPath} — culprit ${l.culprit.file}${l.culprit.line ? ':' + l.culprit.line : ''} (${l.culprit.what})`;

/** @param r a check report */
function checkText(r: any) {
  const out = [];
  if (r.app?.label) out.push(`app: ${r.app.label}`);
  out.push(r.leaks.length ? `${r.leaks.length} leak${r.leaks.length > 1 ? 's' : ''} (${r.flow.name}, ${r.flow.visits} visit${r.flow.visits > 1 ? 's' : ''})` : `No leaks (${r.flow.name}, ${r.flow.visits} visit${r.flow.visits > 1 ? 's' : ''}).`);
  for (const l of r.leaks) {
    out.push('');
    out.push(`${l.id} ${l.component} — ${l.type}, ${kb(l.retainedBytes)}, ${heldText(l)}`);
    out.push(`  where: ${where(l)}`);
    out.push(`  path: ${pathText(l.path, l.component)}`);
    out.push(`  signature: ${l.signature}`);
  }
  const dt = r.notLeaks.keptByDevTools, rt = r.notLeaks.reactTransient, dv = devOnlyText(r), wk = r.notLeaks.heldByWorklets || [];
  if (dt.length || rt.length || dv.length || wk.length) {
    out.push('');
    out.push('Not app leaks (do not report as leaks):');
    if (wk.length) out.push(`  kept by the worklet runtime until it collects garbage (callbacks handed to a worklet with scheduleOnRN / runOnJS, by app code or a library; nothing to clean up in app code): ${wk.map((x: { componentPath: string; file: string; line: number; }) => `${x.componentPath.split(' > ').pop()} (${x.file}:${x.line})`).join(', ')}`);
    if (dv.length) out.push(`  kept only by development-build references (release builds do not have them): ${dv.join('; ')}`);
    if (dt.length) out.push(`  kept only by React DevTools (dev builds only): ${dt.map((x: { componentPath: string; }) => x.componentPath.split(' > ').pop()).join(', ')}`);
    if (rt.length) out.push(`  React internal, released on the next render: ${rt.map((x: { componentPath: string; }) => x.componentPath.split(' > ').pop()).join(', ')}`);
  }
  for (const warn of [snapshotWarning(r), devOnlyWarning(r)].filter(Boolean)) {
    out.push('');
    out.push(warn);
  }
  if (r.growth) { out.push(''); out.push(...formatGrowth(r.growth)); }
  if (r.memory) { out.push(''); out.push(...formatMemory(r.memory)); }
  if (r.nativeHeap) { out.push(''); out.push(...formatNativeHeap(r.nativeHeap)); }
  if (r.native) {
    out.push('');
    out.push(...formatAndroidNative(r.native));
    if (r.native.suspects?.length) out.push('  Native suspects: a native object (static field, listener list, queued Handler message) still points at a view React Native deleted. Fix it in native code: clear the list, unregister the listener, or removeCallbacks when the view is dropped.');
  }
  if (r.ignored?.length) {
    out.push('');
    out.push(`Ignored by leaktrail.config.json: ${r.ignored.map((x: { signature: string; reason: string; }) => `${x.signature} (${x.reason})`).join('; ')}`);
  }
  if (r.toast) out.push('', r.toast.shown ? `In-app notice shown: ${r.toast.text}` : `In-app notice not shown: ${r.toast.why}`);
  return out.join('\n');
}

/** @param s what status() returns */
function statusText(s: any) {
  const out = [`${s.app.label || s.app}: ${s.unmounted} components unmounted, ${s.collected} collected; leaktrail ${s.runtime}.${s.checkNow && s.checkNow.ranGC ? ` Ran one GC to judge them while the app was idle (app JS thread blocked ${s.checkNow.jsBlockedMs} ms).` : s.checkNow && s.checkNow.reason && /in use/.test(s.checkNow.reason) ? ` No GC: the ${s.checkNow.reason}; components not yet collected by the app's own GCs are not judged yet.` : ''}`];
  if (!s.suspects.length) out.push('No suspects.');
  else {
    out.push(`${s.suspects.length} suspect${s.suspects.length > 1 ? 's' : ''} (not confirmed; confirm with leaktrail_check on a test instance):`);
    for (const x of s.suspects)
      out.push(`  ${x.component}${x.screen && x.screen !== x.component ? ` (closed with ${x.screen})` : ''}: ${x.stillReceivingSetState ? `${x.stillReceivingSetState} still receive setState after unmount` : `${x.aliveAfterGC} alive after GC`} of ${x.unmounted} — ${x.path}`);
  }
  const w = s.work;
  if (w && (w.screens.length || w.timers.some((t: { running: number; }) => t.running > 1))) {
    out.push('Work after close (closed screens still doing work: CPU and battery even when memory is small):');
    for (const sc of w.screens)
      out.push(`  ${sc.screen}: ${sc.updates} setState calls after close (~${sc.perMin}/min now) on ${sc.components.map((c: { name: string; receiving: number; }) => `${c.name}${c.receiving > 1 ? ` x${c.receiving}` : ''}`).join(', ')}`);
    for (const t of w.timers.filter((t: { running: number; file?: string; line?: number; }) => t.running > 1 && t.file))
      out.push(`  setInterval at ${t.file}:${t.line}: ${t.running} copies running (created again on each visit, never cleared)`);
    out.push('  setState counts update on the app\'s next render; updates to unmounted components are never processed, they only pile up.');
  }
  if (s.native) {
    const n = s.native;
    out.push(`Native views (iOS simulator): ${n.deleted} deleted by React Native, ${n.pooled} pooled for reuse, ${n.freed} freed.`);
    for (const x of n.suspects) out.push(`  NATIVE ${x.class}${x.testID ? ` testID=${x.testID}` : ''}${x.nativeID ? ` nativeID=${x.nativeID}` : ''}: ${x.count} deleted but still alive after ${n.graceS} s (oldest ${x.oldestS} s). Something in native code still holds them (often a library, delegate or observer).`);
    if (!n.suspects.length) out.push('  No native suspects.');
  } else if (s.app.platform === 'android') out.push('Native views (Android): checked by leaktrail_check from a heap dump (debug builds, not Expo Go).');
  else out.push('Native layer: not running (iOS simulator only: `leaktrail native --launch`).');
  if (s.keptByDevTools) out.push(`${s.keptByDevTools} kept alive by React DevTools itself (dev builds only, not app leaks).`);
  out.push(`leaktrail cost: ${s.cost.unmountMsTotal} ms during commits, ${s.cost.backgroundMsTotal} ms background (max slice ${s.cost.maxSliceMs} ms), forced GCs ${s.cost.forcedGCs}.`);
  return out.join('\n');
}

const growthStates = new Map(); // port|device → first snapshot, between growth_start and growth_check

/** @param a MCP tool arguments */
async function call(name: string, a: Record<string,any> = {}) {
  const p = Number(a.port || process.env.LEAKTRAIL_METRO_PORT || 8081);
  if (name === 'leaktrail_status' || name === 'leaktrail_check') ensureReverse(p); // Android apps reach Metro via adb reverse
  if (name === 'leaktrail_status') {
    const s = await status({ port: p, udid: a.udid, device: a.device, checkNow: a.checkNow !== false });
    return { text: statusText(s), data: s };
  }
  if (name === 'leaktrail_check') {
    const root = path.resolve(a.root || process.cwd());
    const flow = a.flow ? JSON.parse(fs.readFileSync(path.resolve(root, a.flow), 'utf8')) : null;
    if (flow && !flow.name) flow.name = path.basename(a.flow);
    const r = await check({ port: p, device: a.device, flow, visits: a.visits, root, native: a.native !== false, toast: !!a.toast, udid: a.udid });
    last = r;
    try {
      fs.mkdirSync(path.join(root, '.leaktrail'), { recursive: true });
      fs.writeFileSync(path.join(root, '.leaktrail', 'last-report.json'), JSON.stringify(r, null, 2));
    } catch {}
    return { text: checkText(r), data: { leaks: r.leaks.map(({ path: _p, ...l }: Leak) => l), notLeaks: r.notLeaks, ignored: r.ignored, ...(r.toast ? { toast: r.toast } : {}) } };
  }
  if (name === 'leaktrail_growth_start') {
    ensureReverse(p);
    const key = `${p}|${a.device || ''}`;
    const st = await withApp(p, (cdp) => growthStart(cdp, { udid: a.udid, iosClasses: !!a.iosClasses }), { device: a.device });
    growthStates.set(key, st);
    return { text: `Growth check started (first snapshot taken in ${(st.snapshotMs / 1000).toFixed(1)} s${st.samples[0] ? `; app memory ${Math.round(st.samples[0].totalKB / 1024)} MB` : ''}). Open and close the screen 3 or more times, then call leaktrail_growth_check with that number.`, data: { startedAt: st.startedAt } };
  }
  if (name === 'leaktrail_growth_check') {
    ensureReverse(p);
    const key = `${p}|${a.device || ''}`;
    const st = growthStates.get(key);
    if (!st) throw new Error('call leaktrail_growth_start first (same port and device)');
    const r = await withApp(p, (cdp) => growthCheck(cdp, st, { visits: a.visits, root: path.resolve(a.root || process.cwd()) }), { device: a.device });
    growthStates.delete(key);
    const text = [...formatGrowth(r.growth), ...(r.memory ? ['', ...formatMemory(r.memory)] : []), ...(r.nativeHeap ? ['', ...formatNativeHeap(r.nativeHeap)] : [])].join('\n');
    return { text, data: r };
  }
  if (name === 'leaktrail_get_leak') {
    if (!last) {
      const f = path.resolve('.leaktrail', 'last-report.json');
      if (fs.existsSync(f)) last = JSON.parse(fs.readFileSync(f, 'utf8'));
    }
    const l = (last?.leaks.find((x: Leak) => x.id === a.id) as Leak | undefined);
    if (!l) throw new Error(last ? `no leak ${a.id} in the last check (${last.leaks.map((x: Leak) => x.id).join(', ') || 'none'})` : 'run leaktrail_check first');
    const label = (d: PathStep) => (d.kind === 'closure' ? `function at ${d.file}:${d.line}` : d.kind === 'bound' ? 'bound setState' : d.kind === 'scope' ? (d.module ? `module scope of ${d.file}` : 'closure scope') : d.name === 'FiberNode' ? `${l.component} (component fiber)` : d.name);
    const steps = (l.path || [])
      .filter((d) => !/^(ArrayStorage|HiddenClass|PropStorage|DictPropertyMap)/.test(d.name || ''))
      .map((d, i) => `  ${i + 1}. ${label(d)}${d.via && !/^\[\d+\]$|^\d+$/.test(d.via) ? ` (.${d.via})` : ''}`);
    return { text: [`${l.id} ${l.component} — ${l.type}`, `where: ${where(l)}`, `size: ${kb(l.retainedBytes)} retained; ${heldText(l)}`, `signature: ${l.signature}`, `hint: ${l.hint || '-'}`, 'path from the GC root to the component:', ...steps].join('\n'), data: l };
  }
  if (name === 'leaktrail_ignore') {
    const r = addIgnore(loadConfig(path.resolve(a.root || process.cwd())), { signature: a.signature, reason: a.reason });
    return { text: `Accepted ${a.signature} in ${r.file} (${r.ignore.length} entries). Commit it so the team shares it.`, data: { file: r.file } };
  }
  throw new Error(`unknown tool ${name}`);
}

export function serve() {
  const send = (m: object) => process.stdout.write(JSON.stringify(m) + '\n');
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', async (line) => {
    if (!line.trim()) return;
    let m;
    try {
      m = JSON.parse(line);
    } catch {
      return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } });
    }
    const reply = (result: object) => m.id !== undefined && send({ jsonrpc: '2.0', id: m.id, result });
    const fail = (code: number, message: string) => m.id !== undefined && send({ jsonrpc: '2.0', id: m.id, error: { code, message } });
    try {
      switch (m.method) {
        case 'initialize':
          return reply({
            protocolVersion: m.params?.protocolVersion || '2025-06-18',
            capabilities: { tools: {} },
            serverInfo: { name: 'leaktrail', version: VERSION },
            instructions: 'React Native memory leak detection for development apps on Metro. leaktrail_status reads live suspects without pausing the app; leaktrail_check confirms with a heap snapshot on a test instance. Report leaks to the person (where, type, size, evidence); change code only when asked.',
          });
        case 'ping':
          return reply({});
        case 'tools/list':
          return reply({ tools: TOOLS });
        case 'tools/call': {
          try {
            const r = await call(m.params?.name, m.params?.arguments || {});
            return reply({ content: [{ type: 'text', text: r.text }], structuredContent: r.data && typeof r.data === 'object' && !Array.isArray(r.data) ? r.data : undefined });
          } catch (err) { const e = asError(err);
            return reply({ content: [{ type: 'text', text: `leaktrail: ${e.message}` }], isError: true });
          }
        }
        default:
          if (m.method?.startsWith('notifications/')) return;
          return fail(-32601, `method not found: ${m.method}`);
      }
    } catch (err) { const e = asError(err);
      fail(-32603, e.message);
    }
  });
  rl.on('close', () => process.exit(0));
  process.stderr.write(`leaktrail MCP server ${VERSION} on stdio\n`);
}
