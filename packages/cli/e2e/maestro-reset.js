// Plain JavaScript on purpose: Maestro runs this file in its own JS engine (no Node, no build step),
// and users copy it next to their flows.
// Maestro: start of a flow that reuses the running app. Forgets components closed
// before this point, so maestro-check.js covers only this flow. No pause.
//   - runScript: node_modules/leaktrail/e2e/maestro-reset.js
// Optional env NAME: shown on the dashboard as "start of <NAME>".
var port = typeof LEAKTRAIL_CTL_PORT !== 'undefined' ? LEAKTRAIL_CTL_PORT : '4420';
var res = http.post('http://127.0.0.1:' + port + '/reset', {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(typeof NAME !== 'undefined' ? { name: NAME } : {}),
});
if (res.status !== 200) throw 'leaktrail: reset failed (HTTP ' + res.status + ')';
