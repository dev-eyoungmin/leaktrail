// Call leaktrail's judgement from inside a test (Detox, e2e.com, Jest, Appium/WebdriverIO, ...).
// The test must run under `leaktrail e2e -- <command>`, which sets LEAKTRAIL_URL.
// Without it (a normal test run) every call is a no-op, so tests stay runnable as before.
//
//   const { leaktrailCheck, leaktrailReset } = require('leaktrail/e2e-client');   // or import
//   beforeAll(async () => { await leaktrailReset(); });   // only if the app is reused from an earlier test
//   afterAll(async () => { await leaktrailCheck({ name: 'chat flow', visits: 3 }); });
//
// Call it while the app is still running (before the runner terminates it).
// It forces one GC and takes a heap snapshot: the app's JS thread pauses ~1-2 s
// (an Android debug build also pauses the whole app ~1-2 s for the native dump).
// The ES module entry (`import ... from 'leaktrail/e2e-client'`). e2e-client.cjs, the entry for
// `require` (Jest and Detox setups are often CommonJS), holds the same code in plain JavaScript: a
// CommonJS file cannot load this ES module synchronously, and Jest cannot `import()` it without
// flags. Change both together.

/** What POST /check answers (lib/e2e.ts summary). */
export type CheckResult = { ok: boolean, againstBaseline: boolean, leaks: Array<{ isNew: boolean, [k: string]: any }>, text: string, error?: string, skipped?: undefined, [k: string]: any };
/** Outside leaktrail e2e: nothing was checked. */
export type Skipped = { skipped: true, reason: string, ok?: undefined };

export async function leaktrailCheck({ name, visits, url = process.env.LEAKTRAIL_URL, fail = true, timeoutMs = 120000 }: { name?: string, visits?: number, url?: string, fail?: boolean, timeoutMs?: number } = {}): Promise<CheckResult | Skipped> {
  if (!url) return { skipped: true, reason: 'LEAKTRAIL_URL not set (not running under leaktrail e2e)' };
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  let r: CheckResult;
  try {
    const res = await fetch(url + '/check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, visits }), signal: ac.signal });
    r = (await res.json()) as CheckResult;
    if (!res.ok) throw new Error(`leaktrail: ${r.error || res.status}`);
  } finally {
    clearTimeout(t);
  }
  if (fail && !r.ok) throw new Error(`leaktrail: ${r.leaks.filter((l) => l.isNew).length} ${r.againstBaseline ? 'new ' : ''}leak(s) — ${r.text}`);
  return r;
}

// Start of a test that reuses the running app: forget components closed before it,
// so the next leaktrailCheck() covers only this test's screens. No pause.
/** `name` (the test's name) shows on the dashboard as "start of <name>". */
export async function leaktrailReset({ name, url = process.env.LEAKTRAIL_URL }: { name?: string, url?: string } = {}): Promise<{ skipped: true, ok?: undefined } | { ok: boolean, error?: string, skipped?: undefined }> {
  if (!url) return { skipped: true };
  const res = await fetch(url + '/reset', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(name ? { name } : {}) });
  const r = (await res.json()) as { ok: boolean, error?: string };
  if (!res.ok) throw new Error(`leaktrail: ${r.error || res.status}`);
  return r;
}
