// Expo DevTools plugin (F18, docs/41): two commands in `expo start`'s tools menu
// (shift+m) and Expo's MCP server. Expo runs this file as
//   node devtools.ts <command> '<args json>' <metro origin>
// in the project folder, and stops it after 10 s. Nothing is added to the app:
// a "devtools" module is only read by the Expo CLI.
import { spawn } from 'node:child_process';
import { BIN } from '../lib/paths.ts';

const [command, , origin = 'http://localhost:8081'] = process.argv.slice(2);
const metroPort = Number(new URL(origin).port || 8081);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function info(p: number) {
  try {
    const r = await fetch(`http://127.0.0.1:${p}/api/info`, { signal: AbortSignal.timeout(400) });
    return r.ok ? (await r.json() as { leaktrail: string, metroPorts: number[] }) : null;
  } catch {
    return null;
  }
}

/** The dashboard for this Metro: a running one, or a new one that stops with `expo start`. */
async function dashboard(start = true) {
  let free = null;
  for (let p = 4410; p < 4420; p++) {
    const i = await info(p);
    if (i?.metroPorts?.includes(metroPort)) return `http://127.0.0.1:${p}`;
    if (!i && free == null) {
      // nothing answers: free unless something else listens there
      const busy = await fetch(`http://127.0.0.1:${p}/`, { signal: AbortSignal.timeout(300) }).then(() => true, () => false);
      if (!busy) free = p;
    }
  }
  if (!start) return null;
  if (free == null) throw new Error('ports 4410–4419 are all taken; run `npx leaktrail ui --ui-port <port>` yourself');
  const child = spawn(process.execPath, [BIN, 'ui', '--port', String(metroPort), '--ui-port', String(free), '--no-open', '--parent-pid', String(process.ppid)], { detached: true, stdio: 'ignore' });
  child.unref();
  for (let i = 0; i < 30; i++) {
    await sleep(200);
    if (await info(free)) return `http://127.0.0.1:${free}`;
  }
  throw new Error('the dashboard did not start; run `npx leaktrail ui` to see why');
}

async function suspects() {
  // only a running dashboard: starting one and the status (it waits for the app to be idle) may not both fit in Expo's 10 s
  const url = await dashboard(false).catch(() => null);
  const out = await new Promise((resolve) => {
    const c = spawn(process.execPath, [BIN, 'status', '--port', String(metroPort)], { stdio: ['ignore', 'pipe', 'pipe'] });
    let o = '', e = '';
    c.stdout.on('data', (d) => (o += d));
    c.stderr.on('data', (d) => (e += d));
    c.on('close', (code) => resolve({ code, o, e }));
  });
  const { code, o, e } = (out as { code: number, o: string, e: string });
  if (code !== 0) return `${e.trim().split('\n')[0] || 'leaktrail status failed'}${url ? `\ndashboard: ${url}` : ''}`;
  const s = JSON.parse(o);
  const list = s.suspects || [];
  const lines = list.slice(0, 8).map((x: any) => `- ${x.path || x.component}: ${x.aliveAfterGC ?? '?'} of ${x.unmounted ?? '?'} closed still held`);
  return [
    list.length ? `${list.length} closed component(s) still held after a GC (suspects, not judged yet):` : 'No suspects: everything closed so far was freed after a GC.',
    ...lines,
    list.length > 8 ? `… and ${list.length - 8} more` : '',
    list.length ? (url ? `Judge them with Check now in the dashboard: ${url}` : 'Judge them: "Open the leaktrail dashboard", then Check now.') : '',
  ].filter(Boolean).join('\n');
}

try {
  if (command === 'dashboard') console.log(`leaktrail dashboard: ${await dashboard()}`);
  else if (command === 'suspects') console.log(await suspects());
  else throw new Error(`unknown command: ${command}`);
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
}
