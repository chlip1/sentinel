import type { IncomingHttpHeaders } from 'node:http';

const PROXY_HEADERS = [
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'forwarded',
  'x-real-ip',
  'cf-connecting-ip',
  'true-client-ip',
  'x-original-host',
  'ngrok-trace-id',
];

export type Headers = IncomingHttpHeaders | Record<string, string | string[] | undefined>;

export interface Caller {
  remote: boolean;
  /** The Host header as received. */
  raw: string;
  /** The address the user sees: X-Forwarded-Host behind a proxy, since Serve may pass a local Host. */
  host: string;
  /** Only from Tailscale Serve. */
  login: string | null;
  ip: string | null;
}

export interface Guard {
  /** `null` when allowed, otherwise the reason for the refusal. */
  (headers: Headers, options?: { strict?: boolean }): string | null;
  who(headers: Headers): Caller;
}

const header = (headers: Headers, name: string): string | undefined => {
  const v = headers[name];
  return Array.isArray(v) ? v.join(', ') : v;
};

const normOrigin = (o: string) =>
  String(o)
    .trim()
    .toLowerCase()
    .replace(/\/+$/, '')
    .replace(/^(https:\/\/[^/]+):443$/, '$1')
    .replace(/^(http:\/\/[^/]+):80$/, '$1');

const normHost = (h: string | undefined) =>
  String(h || '')
    .trim()
    .toLowerCase()
    .replace(/\.$/, '');

/** A tailnet address: IPv4 100.64.0.0/10 (CGNAT) or IPv6 fd7a:115c:a1e0::/48. */
export function isTailnetIp(ip: string | null | undefined): boolean {
  const a = String(ip || '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/^::ffff:/, '');
  const v4 = a.match(/^(\d+)\.(\d+)\.\d+\.\d+$/);
  if (v4) return +v4[1]! === 100 && +v4[2]! >= 64 && +v4[2]! <= 127;
  return a.startsWith('fd7a:115c:a1e0:');
}

const isLoopback = (ip: string | null) =>
  /^(127\.|::1$|::ffff:127\.)/.test(
    String(ip || '')
      .trim()
      .replace(/^\[|\]$/g, '')
  );

/**
 * Protection against foreign pages in the browser (CSRF, cross-site WebSocket, DNS rebinding) and against access
 * from outside without the owner's consent.
 *
 * Locally (Host 127.0.0.1:<port> or localhost:<port>, no proxy headers) it lets through the own window (Origin
 * http://127.0.0.1:<port> or http://localhost:<port>, plus allowedOrigins) and local calls without an Origin (MCP
 * tools, curl).
 *
 * From outside (a Host other than the local one, e.g. mac.tailnet.ts.net from Tailscale Serve, or a request with
 * proxy headers) it lets in only when:
 *   - the address (Host, behind a proxy X-Forwarded-Host) is in allowedOrigins and ends with .ts.net,
 *   - it is not Tailscale Funnel traffic (the public internet),
 *   - X-Forwarded-For, if present, is a tailnet address (100.64.0.0/10 or fd7a:115c:a1e0::/48),
 *   - the Tailscale-User-Login header is on remote.allowLogins (empty by default = refuse).
 *
 * Why the header can be trusted here: the server listens on 127.0.0.1 only, so from the network it is reachable
 * solely through a proxy running on this Mac. Tailscale Serve strips Tailscale-User-* headers sent by the client and
 * sets its own for the signed-in tailnet device. A browser can forge neither the Host nor a custom WebSocket header.
 * Only a process on this Mac (which has access anyway) or another proxy (Funnel, ngrok, Cloudflare) could, hence the
 * *.ts.net requirement and the refusal of Funnel and of proxies onto the local address. Never expose Sentinel
 * through any tunnel other than Tailscale Serve.
 *
 * A browser request without an Origin (`<img>`, `<script>`, a link from another page) gives itself away by
 * Sec-Fetch-Site, which strict checks (the API and anything but GET) refuse unless it is same-origin.
 */
export function createGuard(port: number, extraOrigins: string[] = [], remote: { allowLogins?: string[] } = {}): Guard {
  const local = [`http://127.0.0.1:${port}`, `http://localhost:${port}`];
  const origins = new Set([...local, ...(extraOrigins || [])].map(normOrigin));
  const hosts = new Set([...origins].map(o => o.replace(/^https?:\/\//, '')));
  const localHosts = new Set(local.map(o => o.replace(/^https?:\/\//, '')));
  const logins = new Set((remote?.allowLogins || []).map(l => String(l).trim().toLowerCase()).filter(Boolean));

  function who(headers: Headers): Caller {
    const raw = normHost(header(headers, 'host'));
    const viaProxy = PROXY_HEADERS.some(h => headers[h] !== undefined);
    const fwdHost = normHost(String(header(headers, 'x-forwarded-host') || '').split(',')[0]);
    const host = viaProxy && fwdHost ? fwdHost.replace(/:443$/, '') : raw;
    const login =
      String(header(headers, 'tailscale-user-login') || '')
        .trim()
        .toLowerCase() || null;
    const ip =
      String(header(headers, 'x-forwarded-for') || '')
        .split(',')
        .pop()!
        .trim() || null;
    return { remote: viaProxy || !localHosts.has(raw), raw, host, login, ip };
  }

  function remoteDenied(headers: Headers, w: Caller): string | null {
    if (localHosts.has(w.host))
      return 'proxied request to the local address (outside access only through Tailscale Serve at *.ts.net)';
    if (!hosts.has(w.host)) return `address not in allowedOrigins: ${w.host || 'none'}`;
    if (!w.host.replace(/:\d+$/, '').endsWith('.ts.net'))
      return `outside access only through Tailscale Serve (*.ts.net), address: ${w.host}`;
    if (headers['tailscale-funnel-request'] !== undefined)
      return 'Tailscale Funnel traffic (the public internet) is blocked';
    if (w.ip && !isTailnetIp(w.ip) && !isLoopback(w.ip)) return `X-Forwarded-For outside the tailnet: ${w.ip}`;
    if (!w.login) return 'no Tailscale-User-Login header (a tagged device, or traffic not from Tailscale Serve)';
    if (!logins.size) return `outside access is off (remote.allowLogins is empty), login: ${w.login}`;
    if (!logins.has(w.login)) return `login not in remote.allowLogins: ${w.login}`;
    return null;
  }

  const check = ((headers: Headers, { strict = true } = {}) => {
    const w = who(headers);
    if (!hosts.has(w.raw)) return `foreign Host: ${w.raw || 'none'}`;
    if (w.remote) {
      const why = remoteDenied(headers, w);
      if (why) return why;
    }
    const origin = header(headers, 'origin');
    if (origin !== undefined) return origins.has(normOrigin(origin)) ? null : `foreign Origin: ${origin}`;
    if (!strict) return null;
    const site = header(headers, 'sec-fetch-site');
    if (site && site !== 'same-origin' && site !== 'none') return `request from another site (${site})`;
    return null;
  }) as Guard;
  check.who = who;
  return check;
}
