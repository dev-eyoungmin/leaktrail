// The dashboard listens on 127.0.0.1, but a web page in the same browser can
// still reach it: a cross-site POST (no preflight for text/plain) or a DNS-rebound
// host name. Only the dashboard's own page, and clients that are not browsers,
// may use it.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { serveUi } from '../src/lib/ui-server.ts';

/** A request with headers fetch() will not let us set (Host). */
function send(url: string, o: { method?: string; headers?: Record<string,string>; body?: string; } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method: o.method || 'GET', headers: o.headers }, (res) => { res.resume(); resolve(res.statusCode); });
    req.on('error', reject);
    req.end(o.body);
  });
}

test('dashboard: requests from other sites and other host names are refused', async () => {
  const ui = await serveUi({ ports: [1, 2], uiPort: 0, open: false, quiet: true });
  try {
    const url = (ui.url as string), port = new URL(url).port;
    // its own page, by either local name, and clients that send no Origin (Node, curl)
    assert.equal(await send(`${url}/api/info`), 200);
    // the page runs only its own script (/app.js): markup that slips into it cannot run code
    const csp = await new Promise<string>((r) => http.get(`${url}/`, (res) => { res.resume(); r(String(res.headers['content-security-policy'] || '')); }));
    assert.match(csp, /script-src 'self'(;|$)/);
    assert.match(csp, /object-src 'none'/);
    assert.equal(await send(`${url}/api/info`, { headers: { host: `localhost:${port}` } }), 200);
    assert.equal(await send(`${url}/api/auto`, { method: 'POST', headers: { origin: url }, body: '{"on":false}' }), 200);
    assert.equal(await send(`${url}/api/auto`, { method: 'POST', headers: { origin: `http://localhost:${port}` }, body: '{"on":false}' }), 200);
    assert.equal(await send(`${url}/api/auto`, { method: 'POST', body: '{"on":false}' }), 200);
    // DNS rebinding: a page on evil.example whose name now points at 127.0.0.1
    assert.equal(await send(`${url}/report.html`, { headers: { host: `evil.example:${port}` } }), 403);
    assert.equal(await send(`${url}/events`, { headers: { host: `evil.example:${port}` } }), 403);
    // cross-site form or fetch POST (text/plain needs no preflight)
    for (const origin of ['https://evil.example', 'null', `http://127.0.0.1:${Number(port) + 1}`]) {
      assert.equal(await send(`${url}/api/ignore`, { method: 'POST', headers: { origin, 'content-type': 'text/plain' }, body: '{"signature":"x","reason":"y"}' }), 403, origin);
    }
  } finally {
    await ui.close();
  }
});
