// The dashboard and the e2e control endpoint listen on 127.0.0.1, but a web page in
// the same browser can still reach them: through a DNS-rebound host name, or with a
// cross-site POST (text/plain needs no preflight). Only this machine's own names are
// served, and from a browser only a page on the same server. Clients that are not
// browsers (Node, curl, Maestro) send no Origin.
import type http from 'node:http';
import type { AddressInfo } from 'node:net';

export function fromThisMachine(req: http.IncomingMessage, server: http.Server): boolean {
  const port = (server.address() as AddressInfo).port;
  const own = (h: string | undefined) => !!h && /^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(h) && h.endsWith(`:${port}`);
  const origin = req.headers.origin;
  return own(req.headers.host) && (origin === undefined || (origin.startsWith('http://') && own(origin.slice(7))));
}
