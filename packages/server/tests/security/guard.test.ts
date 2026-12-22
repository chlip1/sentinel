import { describe, expect, it } from 'vitest';

import { createGuard, isTailnetIp } from '../../src/security/guard';

const TS = 'mac.tail1234.ts.net';
const guard = createGuard(7770, [`https://${TS}`], { allowLogins: ['Me@Example.com'] });
const closed = createGuard(7770, [`https://${TS}`]);

/** Headers Tailscale Serve adds. */
const serve = (extra: Record<string, string> = {}) => ({
  host: TS,
  origin: `https://${TS}`,
  'x-forwarded-host': TS,
  'x-forwarded-proto': 'https',
  'x-forwarded-for': '100.101.102.103',
  'tailscale-user-login': 'me@example.com',
  'tailscale-user-name': 'Me',
  ...extra,
});

describe('guard', () => {
  it('lets the own window, curl and MCP in locally', () => {
    expect(guard({ host: '127.0.0.1:7770', origin: 'http://127.0.0.1:7770' })).toBeNull();
    expect(guard({ host: 'localhost:7770', origin: 'http://localhost:7770' })).toBeNull();
    expect(guard({ host: '127.0.0.1:7770' })).toBeNull();
    expect(closed({ host: '127.0.0.1:7770', origin: 'http://127.0.0.1:7770' })).toBeNull();
  });

  it('refuses foreign pages and DNS rebinding locally', () => {
    expect(guard({ host: 'evil.com', origin: 'http://evil.com' })).toMatch(/foreign Host/);
    expect(guard({ host: '127.0.0.1:7770', origin: 'https://evil.com' })).toMatch(/foreign Origin/);
    expect(guard({ host: '127.0.0.1:7770', 'sec-fetch-site': 'cross-site' })).toMatch(/another site/);
    expect(guard({ host: '127.0.0.1:7770', 'sec-fetch-site': 'cross-site' }, { strict: false })).toBeNull();
  });

  it('lets an allowed Tailscale Serve login in, whatever the case', () => {
    expect(guard(serve())).toBeNull();
    expect(guard(serve({ 'tailscale-user-login': 'ME@example.COM' }))).toBeNull();
    expect(guard(serve({ 'x-forwarded-for': 'fd7a:115c:a1e0::1' }))).toBeNull();
    const { origin: _origin, ...noOrigin } = serve();
    expect(guard(noOrigin, { strict: false })).toBeNull();
  });

  it('reads X-Forwarded-Host when Serve passes a local Host', () => {
    expect(guard(serve({ host: '127.0.0.1:7770' }))).toBeNull();
    expect(guard(serve({ host: '127.0.0.1:7770', 'tailscale-user-login': 'stranger@example.com' }))).toMatch(
      /not in remote.allowLogins/
    );
  });

  it('refuses outside access by default', () => {
    expect(closed(serve())).toMatch(/allowLogins is empty/);
  });

  it('refuses a wrong or missing login, Funnel and addresses outside the tailnet', () => {
    expect(guard(serve({ 'tailscale-user-login': 'stranger@example.com' }))).toMatch(/not in remote.allowLogins/);
    const { 'tailscale-user-login': _login, ...noLogin } = serve();
    expect(guard(noLogin)).toMatch(/no Tailscale-User-Login header/);
    expect(guard(serve({ 'tailscale-funnel-request': '?1' }))).toMatch(/Funnel/);
    expect(guard(serve({ 'x-forwarded-for': '83.1.2.3' }))).toMatch(/outside the tailnet/);
    expect(guard(serve({ 'x-forwarded-for': '100.1.2.3, 83.1.2.3' }))).toMatch(/outside the tailnet/);
  });

  it('refuses other proxies even with a forged login', () => {
    expect(
      guard({ host: '127.0.0.1:7770', 'x-forwarded-for': '83.1.2.3', 'tailscale-user-login': 'me@example.com' })
    ).toMatch(/local address|outside the tailnet/);
    expect(
      guard({ host: '127.0.0.1:7770', 'x-forwarded-proto': 'https', 'tailscale-user-login': 'me@example.com' })
    ).toMatch(/local address/);
    const other = createGuard(7770, ['https://sentinel.example.com'], { allowLogins: ['me@example.com'] });
    expect(
      other({
        host: 'sentinel.example.com',
        origin: 'https://sentinel.example.com',
        'tailscale-user-login': 'me@example.com',
      })
    ).toMatch(/Tailscale Serve/);
    expect(guard({ host: 'other.tail1234.ts.net', 'tailscale-user-login': 'me@example.com' })).toMatch(/foreign Host/);
    expect(guard(serve({ origin: 'https://evil.com' }))).toMatch(/foreign Origin/);
  });

  it('who() recognises outside access', () => {
    expect(guard.who({ host: '127.0.0.1:7770' }).remote).toBe(false);
    const w = guard.who(serve());
    expect(w.remote).toBe(true);
    expect(w.login).toBe('me@example.com');
    expect(w.ip).toBe('100.101.102.103');
  });
});

describe('isTailnetIp', () => {
  it('accepts 100.64.0.0/10 and fd7a:115c:a1e0::/48 only', () => {
    expect(isTailnetIp('100.64.0.1')).toBe(true);
    expect(isTailnetIp('100.127.255.255')).toBe(true);
    expect(isTailnetIp('100.128.0.1')).toBe(false);
    expect(isTailnetIp('100.63.0.1')).toBe(false);
    expect(isTailnetIp('10.0.0.1')).toBe(false);
    expect(isTailnetIp('[fd7a:115c:a1e0:ab12::1]')).toBe(true);
    expect(isTailnetIp('fd00::1')).toBe(false);
  });
});
