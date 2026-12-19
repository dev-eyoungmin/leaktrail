// F15: the dashboard as one HTML file. The page and its script are inlined, and the messages the
// live dashboard would have received over /events are stored in the file and replayed into it.
// The page's clock is frozen at the moment the report was saved, so times read as they did then.
// Buttons that would ask leaktrail for something (Check now, Confirm, ignore) answer that this is a
// saved report. No network requests: the file opens from disk, offline, and can be attached to CI.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { PAGE_HTML, readPageScript } from './paths.ts';

/** JSON or script text safe inside <script>…</script>. */
const inScript = (s: string) => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

// The page shows names that come from the app (components, screens, files), and the app is
// whatever registered with Metro. Whatever slips into the markup cannot run code: only the
// page's own script runs (the live page: /app.js; a saved file: its two scripts, by hash).
const POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; object-src 'none'; base-uri 'none'; form-action 'none'";
export const PAGE_CSP = `${POLICY}; script-src 'self'; connect-src 'self'`;
const sha256 = (s: string) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;

/** @param messages what /events sent, the 'hello' message first */
export function htmlReport(messages: object[], o: { savedAt?: number; version?: string; } = {}) {
  const savedAt = o.savedAt ?? Date.now();
  const page = fs.readFileSync(PAGE_HTML, 'utf8'), js = readPageScript();
  const shim = `
(function () {
  var MSGS = ${inScript(JSON.stringify(messages))}, SAVED = ${savedAt};
  Date.now = function () { return SAVED; };
  window.__LT_SAVED__ = { at: SAVED, version: ${JSON.stringify(o.version || '')} };
  document.documentElement.classList.add('saved');
  var NOTE = 'This is a saved report (leaktrail ${o.version || ''}). Run leaktrail to check the app again.';
  window.fetch = function () { return Promise.resolve(new Response(JSON.stringify({ error: NOTE }), { status: 409, headers: { 'content-type': 'application/json' } })); };
  window.EventSource = function () {
    var self = this; this.close = function () {};
    setTimeout(function () { for (var i = 0; i < MSGS.length; i++) if (self.onmessage) self.onmessage({ data: JSON.stringify(MSGS[i]) }); }, 0);
  };
  document.title = 'leaktrail report · ' + new Date(SAVED).toLocaleString();
})();`;
  const tag = '<script src="/app.js"></script>';
  if (!page.includes(tag)) throw new Error('ui/index.html changed: no <script src="/app.js">');
  const a = inScript(shim), b = inScript(js);
  const csp = `<meta http-equiv="Content-Security-Policy" content="${POLICY}; script-src ${sha256(a)} ${sha256(b)}">`;
  return page.replace('<head>\n', () => `<head>\n${csp}\n`).replace(tag, () => `<script>${a}</script>\n<script>${b}</script>`);
}

/**
 * The messages a dashboard needs to show one finished check (a report from `check`/`run`/`e2e`,
 * which did not run the dashboard server).
 * @param reports one or more reports, oldest first
 */
export function messagesForReports(reports: any[], o: { port?: number; device?: string; } = {}) {
  const port = o.port || 8081;
  const m: object[] = [{ type: 'hello', at: 0, port, ports: [port], multi: false, ignore: 0, ignoreList: [], auto: false, e2e: reports.length > 1 }];
  const info = reports.find((r) => r.app)?.app || null;
  m.push({ type: 'conn', at: 0, state: 'connected', port, app: info?.title, device: info?.device || o.device, info });
  reports.forEach((r, i) => {
    const at = i + 1;
    m.push({ type: 'check', at, id: i + 1, state: 'running', name: r.flow?.name || (reports.length > 1 ? `check ${i + 1}` : undefined) });
    m.push({ type: 'check', at, id: i + 1, state: 'done', name: r.flow?.name || (reports.length > 1 ? `check ${i + 1}` : undefined), report: r });
  });
  return m;
}
