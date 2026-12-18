'use strict';
// Plain JavaScript on purpose: this is the `require('leaktrail/e2e-client')` entry, and a CommonJS file
// cannot load the compiled ES module (dist/e2e-client.js) synchronously, nor can Jest `import()` it
// without flags. src/e2e-client.ts is the TypeScript twin for `import`; change both together.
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
/** What POST /check answers (lib/e2e.ts summary).
 * @typedef {{ ok: boolean, againstBaseline: boolean, leaks: Array<{ isNew: boolean, [k: string]: any }>, text: string, error?: string, skipped?: undefined, [k: string]: any }} CheckResult */
/** Outside leaktrail e2e: nothing was checked.
 * @typedef {{ skipped: true, reason: string, ok?: undefined }} Skipped */
/**
 * @param {{ name?: string, visits?: number, url?: string, fail?: boolean, timeoutMs?: number }} [o]
 * @returns {Promise<CheckResult | Skipped>}
 */
async function leaktrailCheck({ name, visits, url = process.env.LEAKTRAIL_URL, fail = true, timeoutMs = 120000 } = {}) {
  if (!url) return { skipped: true, reason: 'LEAKTRAIL_URL not set (not running under leaktrail e2e)' };
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  /** @type {CheckResult} */
  let r;
  try {
    const res = await fetch(url + '/check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, visits }), signal: ac.signal });
    r = /** @type {CheckResult} */ (await res.json());
    if (!res.ok) throw new Error(`leaktrail: ${r.error || res.status}`);
  } finally {
    clearTimeout(t);
  }
  if (fail && !r.ok) throw new Error(`leaktrail: ${r.leaks.filter((l) => l.isNew).length} ${r.againstBaseline ? 'new ' : ''}leak(s) — ${r.text}`);
  return r;
}

// Start of a test that reuses the running app: forget components closed before it,
// so the next leaktrailCheck() covers only this test's screens. No pause.
/**
 * `name` (the test's name) shows on the dashboard as "start of <name>".
 * @param {{ name?: string, url?: string }} [o]
 * @returns {Promise<{ skipped: true, ok?: undefined } | { ok: boolean, error?: string, skipped?: undefined }>}
 */
async function leaktrailReset({ name, url = process.env.LEAKTRAIL_URL } = {}) {
  if (!url) return { skipped: true };
  const res = await fetch(url + '/reset', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(name ? { name } : {}) });
  const r = /** @type {{ ok: boolean, error?: string }} */ (await res.json());
  if (!res.ok) throw new Error(`leaktrail: ${r.error || res.status}`);
  return r;
}

exports.leaktrailCheck = leaktrailCheck;
exports.leaktrailReset = leaktrailReset;
