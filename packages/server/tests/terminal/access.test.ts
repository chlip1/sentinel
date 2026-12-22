import { describe, expect, it } from 'vitest';

import { createGuard } from '../../src/security/guard';
import { createTerminalAccess } from '../../src/terminal/access';

const TS = 'mac.tail1234.ts.net';
const MAC_IP = '100.80.0.1';
const guard = createGuard(7770, [`https://${TS}`, 'http://localhost:5173'], { allowLogins: ['me@example.com'] });
const access = createTerminalAccess(guard, () => ['127.0.0.1', MAC_IP]);

const local = (extra: Record<string, string> = {}) => ({
  host: 'localhost:7770',
  origin: 'http://localhost:7770',
  ...extra,
});
const serve = (extra: Record<string, string> = {}) => ({
  host: TS,
  origin: `https://${TS}`,
  'x-forwarded-host': TS,
  'x-forwarded-proto': 'https',
  'x-forwarded-for': '100.101.102.103',
  'tailscale-user-login': 'me@example.com',
  ...extra,
});
const without = (headers: Record<string, string>, name: string) => {
  const { [name]: _, ...rest } = headers;
  return rest;
};

describe('access to the terminal', () => {
  it('lets the window in, and knows where passkeys work', () => {
    expect(access(local())).toMatchObject({ origin: 'http://localhost:7770', rpId: 'localhost', onThisMac: true });
    const ip = local({ host: '127.0.0.1:7770', origin: 'http://127.0.0.1:7770' });
    expect(access(ip)).toMatchObject({ rpId: null, onThisMac: true, remote: false });
    expect(access(serve())).toMatchObject({ rpId: TS, onThisMac: false, remote: true, login: 'me@example.com' });
    expect(access(serve({ host: '127.0.0.1:7770' }))).toMatchObject({ rpId: TS, onThisMac: false });
  });

  it('refuses every request without an Origin, which the rest of Sentinel accepts locally', () => {
    const curl = { host: '127.0.0.1:7770' };
    expect(guard(curl)).toBeNull();
    expect(access(curl)).toEqual({ denied: expect.stringMatching(/no Origin/) });
    expect(access(without(serve(), 'origin'))).toEqual({ denied: expect.stringMatching(/no Origin/) });
  });

  it('refuses an origin that is allowed elsewhere but is not the page’s own server', () => {
    for (const headers of [
      local({ origin: 'http://127.0.0.1:7770' }),
      local({ origin: 'http://localhost:5173' }),
      local({ origin: `https://${TS}` }),
      local({ origin: 'null' }),
      serve({ origin: 'http://localhost:7770' }),
      serve({ origin: `http://${TS}` }),
      local({ 'sec-fetch-site': 'same-site' }),
      local({ 'sec-fetch-site': 'none' }),
    ])
      expect(access(headers)).toHaveProperty('denied');
  });

  it('keeps the rules of the guard: login, Funnel, addresses', () => {
    expect(access(serve({ 'tailscale-user-login': 'stranger@example.com' }))).toHaveProperty('denied');
    expect(access(serve({ 'tailscale-funnel-request': '?1' }))).toHaveProperty('denied');
    expect(access(serve({ 'x-forwarded-for': '83.1.2.3' }))).toHaveProperty('denied');
    expect(access(without(serve(), 'x-forwarded-for'))).toEqual({ denied: expect.stringMatching(/tailnet/) });
  });

  it('recognises the Mac itself behind Tailscale Serve by its own address', () => {
    expect(access(serve({ 'x-forwarded-for': MAC_IP }))).toMatchObject({ rpId: TS, onThisMac: true, remote: true });
  });
});
