// Plain JavaScript on purpose: Maestro runs this file in its own JS engine (no Node, no build step),
// and users copy it next to their flows.
// Maestro: judge leaks at this point of the flow (the app must still be running).
// Run the flow under `leaktrail e2e -- maestro test flow.yaml`, then in the flow:
//
//   - runScript:
//       file: node_modules/leaktrail/e2e/maestro-check.js   # or a copy next to the flow
//       env:
//         NAME: chat flow
//         VISITS: 3
//
// Fails the step when leaks are found. Maestro's JS runs on this computer, so
// 127.0.0.1 reaches leaktrail. Port: LEAKTRAIL_CTL_PORT (default 4420, `leaktrail e2e --ctl-port`).
var port = typeof LEAKTRAIL_CTL_PORT !== 'undefined' ? LEAKTRAIL_CTL_PORT : '4420';
var res = http.post('http://127.0.0.1:' + port + '/check', {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ name: typeof NAME !== 'undefined' ? NAME : 'maestro', visits: typeof VISITS !== 'undefined' ? Number(VISITS) : null }),
});
var r = json(res.body);
if (res.status !== 200) throw 'leaktrail: ' + (r && r.error ? r.error : 'HTTP ' + res.status);
output.leaktrail = r;
if (!r.ok) throw 'leaktrail: ' + r.text;
