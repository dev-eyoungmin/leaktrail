// leaktrail.config.json — the ignore list (F12), committed with the project so
// the whole team shares it. Each entry names a leak signature (printed with
// every leak) and why it is accepted:
//   { "ignore": [ { "signature": "timer:Clock@src/Clock.tsx:12", "reason": "app-wide ticker, by design" } ] }
// An entry may use "component" (exact name) instead of a signature to accept
// every leak of that component.
import fs from 'node:fs';
import path from 'node:path';

export const CONFIG_FILE = 'leaktrail.config.json';

export type IgnoreEntry = { signature?: string, component?: string, reason?: string };
export type Config = { file: string, ignore: IgnoreEntry[] };

export function findConfig(root = process.cwd()) {
  let dir = path.resolve(root);
  for (;;) {
    const f = path.join(dir, CONFIG_FILE);
    if (fs.existsSync(f)) return f;
    const up = path.dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

export function loadConfig(root = process.cwd()): Config {
  const file = findConfig(root);
  if (!file) return { file: path.join(path.resolve(root), CONFIG_FILE), ignore: [] };
  const c = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { file, ignore: Array.isArray(c.ignore) ? c.ignore : [] };
}

/** @param l a report leak */
export const signatureOf = (l: { type: string; component: string; culprit: { file: string; line?: number|null; }; }) => `${l.type}:${l.component}@${l.culprit.file}${l.culprit.line ? ':' + l.culprit.line : ''}`;

/** Moves ignored leaks to report.ignored (with the reason). */
export function applyIgnore(report: any, config: Config) {
  const ignored: Array<{ id: string; signature: string; component: string; type: string; reason: string; }> = [];
  report.leaks = report.leaks.filter((l: any) => {
    const hit = config.ignore.find((e) => (e.signature && e.signature === l.signature) || (e.component && e.component === l.component));
    if (hit) ignored.push({ id: l.id, signature: l.signature, component: l.component, type: l.type, reason: hit.reason || '' });
    return !hit;
  });
  report.ignored = ignored;
  return report;
}

/** Appends an entry (never silently: the caller passes the reason a person gave).
 * @param entry checked here: throws without a reason
 */
export function addIgnore(config: any, { signature, component, reason }: { signature?: string; component?: string; reason?: string; }) {
  if (!signature && !component) throw new Error('give a leak signature (or a component name)');
  if (!reason) throw new Error('give the reason this leak is accepted');
  const file = config.file;
  const cur = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  cur.ignore = Array.isArray(cur.ignore) ? cur.ignore : [];
  if (!cur.ignore.some((e: IgnoreEntry) => (signature && e.signature === signature) || (component && e.component === component)))
    cur.ignore.push(signature ? { signature, reason } : { component, reason });
  fs.writeFileSync(file, JSON.stringify(cur, null, 2) + '\n');
  return { file, ignore: cur.ignore };
}

/** Leaks whose signature is not in the baseline report (for --fail-on-new).
 * The baseline may be one report, or the array `leaktrail e2e --json` writes when it ran
 * several checks; then a signature from any of them counts as known.
 */
export function newSince(report: any, baseline: any): any[] {
  const reports = Array.isArray(baseline) ? baseline : [baseline || {}];
  const seen = new Set(reports.flatMap((r: any) => (r && r.leaks) || []).map((l: any) => l.signature || signatureOf(l)));
  return report.leaks.filter((l: any) => !seen.has(l.signature));
}
