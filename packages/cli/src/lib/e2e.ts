// leaktrail inside any E2E runner (Maestro, Detox, e2e.com, Appium, your own script).
//
//   leaktrail e2e [--port 8081] [--device X] [--json out.json] [--fail-on-new --baseline b.json] -- <your E2E command>
//
// While the E2E command runs, leaktrail stays attached to the development app
// and puts its runtime back whenever the runner launches or reloads the app.
// It never forces a GC or takes a snapshot during the run, so the app is not
// paused while the tests drive it.
//
// A test that keeps the app running from the previous test can call
// POST $LEAKTRAIL_URL/reset first, so its check covers only its own screens.
//
// The judgement (one GC + heap snapshot, the same as `leaktrail check`) runs:
//   - from inside the test, before the runner closes the app: POST $LEAKTRAIL_URL/check
//     (helpers: e2e-client.ts for Detox / e2e.com / Jest, e2e/maestro-check.js for Maestro);
//   - otherwise once after the E2E command exits, if the app is still running.
// The dashboard (`leaktrail ui`, http://127.0.0.1:4410) runs on the same
// connection and shows the run live; it opens in the browser unless CI is set
// or --no-open; --no-ui turns it off.
// Exit code: the E2E command's own failure first, then 1 if leaks (or new leaks
// since --baseline) were found, else 0.
import http from 'node:http';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { serveUi } from './ui-server.ts';
import { formatReport } from './format.ts';
import { newSince } from './config.ts';
import { asError } from './errors.ts';
import { fromThisMachine } from './local-only.ts';
import type { AddressInfo } from 'node:net';

/** One check: the report and its leaks that fail the run (reports are passed through). */
export type Judged = { report: any, failing: any[] };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (m: string) => process.stderr.write(`[leaktrail] ${m}\n`);

export async function runE2E({ port = 8081, device, command, ctlPort = 4420, json = null, html = null, failOnNew = false, baseline = null, root = process.cwd(), native = true, visits = null, settleMs = 3000, finalCheck = true, ui = true, uiPort = 4410, open = !process.env.CI, stacks = false, toast = false }: { port?: number; device?: string; command: string[]; ctlPort?: number; json?: string|null; html?: string|null; failOnNew?: boolean; baseline?: string|null; root?: string; native?: boolean; visits?: number|null; settleMs?: number; finalCheck?: boolean; ui?: boolean; uiPort?: number; open?: boolean; stacks?: boolean; toast?: boolean; }) {
  if (!command || !command.length) throw new Error('usage: leaktrail e2e [options] -- <E2E command>');
  const reports: Judged[] = [];
  const base = failOnNew ? (baseline && fs.existsSync(baseline) ? JSON.parse(fs.readFileSync(baseline, 'utf8')) : { leaks: [] }) : null;

  // One connection for the dashboard and the checks (the same server as
  // `leaktrail ui`, in E2E mode: no auto GC, fast re-attach after relaunches).
  // --no-ui: the same connection without the page, live events or polling.
  const hub = await serveUi({ port, device, root, uiPort, open, e2e: true, headless: !ui, say: log, stacks, toast });
  if (hub.url) log(`dashboard ${hub.url} (live while the tests run)`);

  const waitAttached = async (ms: number) => {
    const t = Date.now();
    while (!hub.connected() && Date.now() - t < ms) await sleep(200);
    return hub.connected();
  };

  let busy: Promise<Judged>|null = null;
  async function judge(name?: string, v?: number|null) {
    if (busy) await busy.catch(() => {});
    busy = (async () => {
      if (!(await waitAttached(15000))) throw Object.assign(new Error('the app is not running on Metro (port ' + port + '); call the check before the runner closes the app'), { code: 'NO_APP' });
      const flowName = name || `check ${reports.length + 1}`;
      const report = await hub.confirm({ name: flowName, visits: v || visits, settleMs, native });
      report.flow.name = flowName;
      const failing = base ? newSince(report, base) : report.leaks;
      reports.push({ report, failing });
      hub.push({ type: 'e2e', state: 'checked', name: flowName, leaks: report.leaks.length, failing: failing.length, againstBaseline: !!base });
      process.stderr.write('\n' + formatReport(report, { visits: report.flow.visits, flowName }).replace(/^/gm, '[leaktrail] ') + '\n');
      return { report, failing };
    })();
    return busy;
  }

  // control endpoint for in-test checks
  const server = http.createServer(async (req, res) => {
    const send = (code: number, o: object) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    // checks pause the app: not for another site or a DNS-rebound name (local-only.ts)
    if (!fromThisMachine(req, server)) return send(403, { error: 'only from this machine' });
    try {
      const u = new URL(req.url || '/', 'http://x');
      if (u.pathname === '/status') return send(200, { attached: hub.connected(), app: hub.target()?.title ?? null, dashboard: hub.url });
      if (u.pathname === '/reset' && req.method === 'POST') {
        // start of a test: forget components closed before it (the app keeps running)
        if (!(await waitAttached(15000))) return send(409, { error: 'the app is not running on Metro (port ' + port + ')' });
        let b = '';
        for await (const ch of req) b += ch;
        const q = b ? JSON.parse(b) : {};
        await hub.reset(q.name ? `start of ${q.name}` : 'reset from the test');
        return send(200, { ok: true });
      }
      if (u.pathname === '/check' && req.method === 'POST') {
        let b = '';
        for await (const ch of req) b += ch;
        const q = b ? JSON.parse(b) : {};
        const { report, failing } = await judge(q.name, Number(q.visits) || null);
        return send(200, summary(report, failing, !!base));
      }
      send(404, { error: 'POST /check, POST /reset or GET /status' });
    } catch (err) { const e = asError(err);
      send(e.code === 'NO_APP' ? 409 : 500, { error: e.message });
    }
  });
  // a taken port ends the run: the hub keeps re-attaching to Metro, so it must be closed or the process never exits
  await new Promise((r, j) => { server.once('error', j); server.listen(ctlPort, '127.0.0.1', () => r(null)); }).catch(async (err) => { await hub.close(); throw err; });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  log(`control endpoint ${url} (LEAKTRAIL_URL); running: ${command.join(' ')}`);
  await waitAttached(5000); // the app may not be running yet: the runner may launch it

  hub.push({ type: 'e2e', state: 'running', command: command.join(' ') });
  const child = spawn(command[0], command.slice(1), { stdio: 'inherit', env: { ...process.env, LEAKTRAIL_URL: url }, shell: process.platform === 'win32' });
  const code = await new Promise<number>((r) => { child.on('exit', (c, sig) => r(c ?? (sig ? 1 : 0))); child.on('error', (e) => { log(e.message); r(127); }); });
  hub.push({ type: 'e2e', state: 'runner-exit', code });

  if (finalCheck && !reports.length) {
    if (await waitAttached(3000)) {
      try { await judge('after the E2E run'); } catch (err) { const e = asError(err); log(`check failed: ${e.message}`); }
    } else log('no check ran: the app was not running after the E2E command. Call the check from inside the test (see leaktrail/e2e-client / e2e/maestro-check.js) before the runner closes the app.');
  }
  server.close();
  server.closeAllConnections();

  if (json) fs.writeFileSync(json, JSON.stringify(reports.length === 1 ? reports[0].report : reports.map((r) => r.report), null, 2));
  const failing = reports.flatMap((r) => r.failing);
  if (reports.length) log(failing.length ? `${failing.length} ${base ? 'new ' : ''}leak(s): ${[...new Set(failing.map((l) => l.component))].join(', ')}` : `no ${base ? 'new ' : ''}leaks in ${reports.length} check(s)`);
  const exit = code || (failing.length ? 1 : 0);
  hub.push({ type: 'e2e', state: 'done', code: exit, runnerCode: code, checks: reports.length, failing: failing.length });
  if (html) { fs.writeFileSync(html, hub.html()); log(`dashboard saved: ${html}`); }
  if (code) log(`E2E command failed (exit ${code})${failing.length ? ', including a leaktrail check called from the test' : ''}`);
  await hub.close();
  return exit;
}

function summary(report: any, failing: any[], againstBaseline: boolean) {
  return {
    ok: failing.length === 0,
    againstBaseline,
    leaks: report.leaks.map((l: any) => ({ id: l.id, component: l.component, type: l.type, retainedBytes: l.retainedBytes, held: l.instances, closed: l.closed, culprit: `${l.culprit.file}${l.culprit.line ? ':' + l.culprit.line : ''}`, signature: l.signature, isNew: failing.includes(l) })),
    notLeaks: { devToolsOnly: report.notLeaks.keptByDevTools?.length ?? 0, devBuildOnly: report.notLeaks.devBuildOnly?.length ?? 0 },
    native: report.native ? { suspects: report.native.suspects?.length ?? 0, appPausedMs: report.native.dump?.pauseMs ?? null } : null,
    text: failing.length ? failing.map((l) => `${l.component} (${l.type}) held by ${l.culprit.file}${l.culprit.line ? ':' + l.culprit.line : ''}`).join('; ') : 'no leaks',
  };
}
