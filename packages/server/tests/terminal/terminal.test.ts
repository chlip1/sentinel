import { mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';

import { serverText } from '@shared/locales';
import { TOUCH_ID } from '@shared/protocol';
import type { HelloMessage, TerminalStatus } from '@shared/protocol';

import { createApp } from '../../src/app/create-app';
import type { App } from '../../src/app/create-app';
import { loadConfig } from '../../src/config/config';
import { createAuthenticator } from './authenticator';
import { fakeHost } from './host';
import { createTouchIdKey } from './touch-id-key';

const FAKE_BIN = fileURLToPath(new URL('../../../../e2e/fixtures/bin', import.meta.url));
const PHONE = 'mac.tail1234.ts.net';
const { errors } = serverText.terminal;

const freePort = () =>
  new Promise<number>(resolve => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
  });

const host = fakeHost();
let app: App;
let off: App;
let port: number;
let data: string;

async function start(terminal: object): Promise<{ app: App; port: number; data: string }> {
  const root = mkdtempSync(join(tmpdir(), 'sentinel-term-'));
  const free = await freePort();
  for (const dir of ['data', 'web', 'home']) mkdirSync(join(root, dir));
  writeFileSync(join(root, 'web', 'index.html'), '<!doctype html>');
  writeFileSync(
    join(root, 'config.local.json'),
    JSON.stringify({
      port: free,
      speechPort: await freePort(),
      home: join(root, 'home'),
      queue: { minFreeMemory: 0, maxLoadPerCore: 0, maxLimitPercent: 0 },
      allowedOrigins: [`https://${PHONE}`],
      remote: { allowLogins: ['me@example.com', 'other@example.com'] },
      terminal,
      pullRequests: { enabled: false },
    })
  );
  const paths = {
    root,
    dataDir: join(root, 'data'),
    privateDir: null,
    webDir: join(root, 'web'),
    mcpEntry: 'mcp.js',
    chromeGuard: 'guard.js',
  };
  const started = await createApp(loadConfig(root, null), paths, async () => 201, host);
  await started.listen();
  return { app: started, port: free, data: paths.dataDir };
}

let warn: ReturnType<typeof vi.spyOn>;
beforeAll(async () => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  process.env.PATH = `${FAKE_BIN}${delimiter}${process.env.PATH}`;
  ({ app, port, data } = await start({ enabled: true }));
  ({ app: off } = await start({}));
});
afterAll(() => {
  warn.mockRestore();
  for (const a of [app, off]) {
    a.shutdown();
    a.server.close();
  }
});
beforeEach(() => {
  Object.assign(host, { passkeys: [], prompts: [], agree: true });
});

type HeaderMap = Record<string, string>;
const mac = (name = 'localhost'): HeaderMap => ({ host: `${name}:${port}`, origin: `http://${name}:${port}` });
const phone = (extra: HeaderMap = {}): HeaderMap => ({
  host: `127.0.0.1:${port}`,
  origin: `https://${PHONE}`,
  'x-forwarded-host': PHONE,
  'x-forwarded-for': '100.101.102.103',
  'tailscale-user-login': 'me@example.com',
  ...extra,
});

/** `fetch` does not let a page set `Host`, so the requests go through `http`. */
async function raw(path: string, headers: HeaderMap, body: unknown = {}, method = 'POST', to = port) {
  const { request } = await import('node:http');
  return new Promise<{ status: number; text: string }>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: to, path, method, headers }, res => {
      let text = '';
      res.on('data', d => (text += d));
      res.on('end', () => resolve({ status: res.statusCode!, text }));
    });
    req.on('error', reject);
    req.end(method === 'GET' ? undefined : JSON.stringify(body));
  });
}
const call = async (path: string, headers: HeaderMap, body?: unknown): Promise<any> => {
  const { status, text } = await raw(`/api/terminal/${path}`, headers, body);
  if (status !== 200) throw new Error(text);
  return JSON.parse(text);
};

async function enrol(headers = mac(), device = createAuthenticator()) {
  const { id, options, code } = await call('enrol/start', headers);
  await call('enrol/finish', headers, { id, response: device.create(options, headers.origin!) });
  return { device, code };
}
async function unlock(device: ReturnType<typeof createAuthenticator>, headers = mac(), body = {}) {
  const { id, options } = await call('unlock/start', headers, body);
  return (await call('unlock/finish', headers, { id, response: device.get(options, headers.origin!) })).ticket;
}
async function unlocked(device: ReturnType<typeof createAuthenticator>, headers = mac()) {
  const { id, options } = await call('unlock/start', headers);
  return call('unlock/finish', headers, { id, response: device.get(options, headers.origin!) });
}

async function enrolTouchId(headers = mac('127.0.0.1'), enclave = createTouchIdKey()) {
  const { challenge, code } = await call('touch-id/enrol/start', headers);
  await call('touch-id/enrol/finish', headers, { challenge, key: enclave.create(headers.origin!, challenge) });
  return { enclave, code };
}
async function touch(enclave: ReturnType<typeof createTouchIdKey>, headers = mac('127.0.0.1')) {
  const { challenge } = await call('touch-id/unlock/start', headers);
  const signature = enclave.signed('unlock', headers.origin!, challenge);
  return call('touch-id/unlock/finish', headers, { challenge, signature });
}

async function shell(ticket: unknown, headers = mac()) {
  const { host: hostHeader, ...rest } = headers;
  const ws = new WebSocket(`ws://127.0.0.1:${port}/terminal`, { headers: { ...rest, host: hostHeader } });
  const messages: any[] = [];
  let closed = false;
  ws.on('message', d => messages.push(JSON.parse(d.toString())));
  ws.on('close', () => (closed = true));
  ws.on('error', () => (closed = true));
  ws.on('open', () => ws.send(JSON.stringify({ type: 'open', ticket, cols: 90, rows: 20 })));
  const until = async (check: () => unknown) => {
    for (let i = 0; i < 100 && !check(); i++) await new Promise(r => setTimeout(r, 30));
    expect(check()).toBeTruthy();
  };
  const output = () => messages.map(m => m.data ?? m.replay ?? '').join('');
  return { ws, messages, until, output, closed: () => closed, send: (m: unknown) => ws.send(JSON.stringify(m)) };
}
const audited = () =>
  readFileSync(join(data, 'terminal-audit.log'), 'utf8')
    .trim()
    .split('\n')
    .map(l => JSON.parse(l) as { event: string; why?: string });

describe('the terminal turned off (the default)', () => {
  it('has no routes, no socket and no button', async () => {
    const other = (off.server.address() as { port: number }).port;
    const headers = { host: `localhost:${other}`, origin: `http://localhost:${other}` };
    for (const path of ['status', 'enrol/start', 'unlock/start'])
      expect((await raw(`/api/terminal/${path}`, headers, {}, 'POST', other)).status).toBe(404);
    const ws = new WebSocket(`ws://127.0.0.1:${other}/terminal`, { headers });
    const hello = await new Promise<HelloMessage>(r => ws.once('message', d => r(JSON.parse(d.toString()))));
    expect(hello).toMatchObject({ type: 'hello', terminal: false });
    ws.close();
  });
});

describe('who may talk to the terminal', () => {
  it('answers no request without an Origin, so neither MCP tools nor curl', async () => {
    const { origin: _, ...curl } = mac();
    expect((await raw('/api/todos', curl, {}, 'GET')).status).toBe(200);
    const paths = [
      'status',
      'enrol/start',
      'enrol/finish',
      'passkeys/remove',
      'unlock/start',
      'handoff/start',
      'reopen',
    ];
    const touchId = ['enrol/start', 'enrol/finish', 'unlock/start', 'unlock/finish'].map(p => `touch-id/${p}`);
    for (const path of [...paths, ...touchId]) expect((await raw(`/api/terminal/${path}`, curl)).status).toBe(403);
    expect((await raw('/api/terminal/status', mac(), {}, 'GET')).status).toBe(404);
    const socket = await shell('x', curl);
    await socket.until(socket.closed);
    expect(audited().at(-1)).toMatchObject({ event: 'refused', why: expect.stringMatching(/no Origin/) });
  });

  it('is not among the tools of the brain', async () => {
    const meta = await raw('/api/meta', mac(), {}, 'GET');
    expect(meta.text).not.toMatch(/terminal/i);
    const tools = readFileSync(new URL('../../../mcp/src/core-tools.ts', import.meta.url), 'utf8');
    expect(tools).not.toMatch(/terminal/i);
  });

  it('opens nothing without a ticket from a passkey', async () => {
    for (const ticket of [undefined, '', 'made-up', 1]) {
      const s = await shell(ticket);
      await s.until(s.closed);
      expect(s.messages).toEqual([]);
    }
  });
});

describe('adding a passkey', () => {
  it('needs the consent in the system prompt, with the code from the window', async () => {
    const { device, code } = await enrol();
    expect(host.prompts).toHaveLength(1);
    expect(host.prompts[0]!.replaceAll(' ', '')).toContain(code);
    expect(host.passkeys).toMatchObject([{ id: device.id, rpId: 'localhost' }]);
    const status = (await call('status', mac())) as TerminalStatus;
    expect(status).toMatchObject({ enrolled: true, rpId: 'localhost', onThisMac: true });
    expect(status.passkeys).toHaveLength(1);
    expect(status.remoteUrls).toEqual([`https://${PHONE}`]);
    expect(host.log.some(l => l.includes('"enrolled"'))).toBe(true);
  });

  it('is refused from the phone and at 127.0.0.1', async () => {
    await expect(call('enrol/start', phone())).rejects.toThrow(errors.onlyOnMac);
    await expect(call('enrol/start', mac('127.0.0.1'))).rejects.toThrow(errors.address);
    await expect(call('passkeys/remove', phone(), { id: 'x' })).rejects.toThrow(errors.onlyOnMac);
    expect(host.prompts).toEqual([]);
  });

  it('works for the phone’s address when opened on the Mac', async () => {
    const own = phone({ 'x-forwarded-for': '127.0.0.1' });
    const { device } = await enrol(own);
    expect(host.passkeys).toMatchObject([{ id: device.id, rpId: PHONE }]);
    expect(await call('status', phone())).toMatchObject({ enrolled: true, onThisMac: false, passkeys: [] });
    expect(await call('status', mac())).toMatchObject({ enrolled: false });
    expect(await unlock(device, phone())).toEqual(expect.any(String));
  });

  it('refuses a device that did not check who is there, another origin and a second use', async () => {
    const headers = mac();
    const finish = async (response: (options: any) => unknown) => {
      const { id, options } = await call('enrol/start', headers);
      return { id, answer: raw('/api/terminal/enrol/finish', headers, { id, response: response(options) }) };
    };
    const unverified = createAuthenticator({ verified: false });
    expect((await (await finish(o => unverified.create(o, headers.origin!))).answer).status).toBe(400);
    const device = createAuthenticator();
    const evil = await finish(o => device.create(o, 'http://localhost:3000'));
    expect((await evil.answer).status).toBe(400);
    await expect(call('enrol/finish', headers, { id: evil.id, response: {} })).rejects.toThrow(errors.tooLate);
    expect(host.prompts).toEqual([]);
  });

  it('removes a passkey only with the same consent', async () => {
    const { device } = await enrol();
    await call('passkeys/remove', mac(), { id: device.id });
    expect(host.prompts).toHaveLength(2);
    expect(host.passkeys).toEqual([]);
    await expect(unlock(device)).rejects.toThrow(errors.noPasskey);
  });
});

describe('unlocking', () => {
  it('runs a real shell, keeps it after a lock and ends it with exit', async () => {
    const { device } = await enrol();
    const first = await shell(await unlock(device));
    await first.until(() => first.messages.some(m => m.type === 'ready'));
    first.send({ type: 'input', data: 'VALUE=kept; tty; stty size; echo $((40+2))\n' });
    await first.until(() => /\/dev\/(tty\w+|pts\/\d+)[^]*20 90[^]*42/.test(first.output()));
    first.send({ type: 'lock' });
    await first.until(first.closed);

    const second = await shell(await unlock(device));
    await second.until(() => second.output().includes('42'));
    second.send({ type: 'input', data: 'echo "[$VALUE]"; exit 7\n' });
    await second.until(() => second.messages.some(m => m.type === 'exit' && m.code === 7));
    expect(second.output()).toContain('[kept]');
    expect(audited().map(l => l.event)).toEqual(expect.arrayContaining(['unlocked', 'opened', 'locked', 'ended']));
    expect(readFileSync(join(data, 'terminal-audit.log'), 'utf8')).not.toContain('VALUE');
    expect(statSync(join(data, 'terminal-audit.log')).mode & 0o777).toBe(0o600);
  });

  it('takes a ticket once, and only from the window that got it', async () => {
    const { device } = await enrol();
    const ticket = await unlock(device);
    const stolen = await shell(ticket, mac('127.0.0.1'));
    await stolen.until(stolen.closed);
    const again = await shell(ticket);
    await again.until(again.closed);
    expect([...stolen.messages, ...again.messages]).toEqual([]);
  });

  it('refuses a passkey nobody confirmed, another page and a repeated answer', async () => {
    const { device } = await enrol();
    await expect(unlock(createAuthenticator())).rejects.toThrow(errors.unknownPasskey);
    const headers = mac();
    const { id, options } = await call('unlock/start', headers);
    const elsewhere = { id, response: device.get(options, 'http://localhost:3000') };
    await expect(call('unlock/finish', headers, elsewhere)).rejects.toThrow(/origin/i);
    const next = await call('unlock/start', headers);
    const answer = { id: next.id, response: device.get(next.options, headers.origin!) };
    expect((await call('unlock/finish', headers, answer)).ticket).toEqual(expect.any(String));
    await expect(call('unlock/finish', headers, answer)).rejects.toThrow(errors.tooLate);
  });

  it('ties an attempt to the Tailscale login', async () => {
    const { device } = await enrol(phone({ 'x-forwarded-for': '127.0.0.1' }));
    const { id, options } = await call('unlock/start', phone());
    const other = phone({ 'tailscale-user-login': 'other@example.com' });
    const answer = { id, response: device.get(options, `https://${PHONE}`) };
    await expect(call('unlock/finish', other, answer)).rejects.toThrow(errors.tooLate);
  });
});

describe('unlocking the desktop app through the browser', () => {
  const desktop = () => mac('127.0.0.1');

  it('gives the ticket to the window that asked, after the code and a passkey', async () => {
    const { device } = await enrol();
    const { id, secret, code, url } = await call('handoff/start', desktop());
    expect(url).toBe(`http://localhost:${port}/unlock.html#${id}`);
    expect(await call('handoff/claim', desktop(), { secret })).toEqual({ ticket: null, pass: null });
    expect(await unlock(device, mac(), { handoff: { id, code } })).toBeNull();
    const { ticket, pass } = await call('handoff/claim', desktop(), { secret });
    expect(pass.until).toBeGreaterThan(Date.now());
    await expect(call('handoff/claim', desktop(), { secret })).rejects.toThrow(errors.tooLate);
    const s = await shell(ticket, desktop());
    await s.until(() => s.messages.some(m => m.type === 'ready'));
    s.send({ type: 'input', data: 'exit\n' });
    await s.until(s.closed);
  });

  it('ends after three wrong codes, and does not work from the phone', async () => {
    const { device } = await enrol();
    const { id, secret, code } = await call('handoff/start', desktop());
    const wrong = code === '000000' ? '000001' : '000000';
    for (let i = 0; i < 3; i++)
      await expect(unlock(device, mac(), { handoff: { id, code: wrong } })).rejects.toThrow(errors.wrongCode);
    await expect(unlock(device, mac(), { handoff: { id, code } })).rejects.toThrow(errors.tooLate);
    await expect(call('handoff/claim', desktop(), { secret })).rejects.toThrow(errors.tooLate);
    await expect(call('handoff/start', phone())).rejects.toThrow(errors.onlyOnMac);
  });
});

describe('Touch ID in the desktop app', () => {
  const desktop = () => mac('127.0.0.1');

  it('unlocks with a key the administrator agreed to', async () => {
    const { enclave, code } = await enrolTouchId();
    expect(host.prompts).toHaveLength(1);
    expect(host.prompts[0]!.replaceAll(' ', '')).toContain(code);
    expect(host.passkeys).toMatchObject([{ rpId: TOUCH_ID, encryptedKey: enclave.key }]);
    expect(await call('status', desktop())).toMatchObject({ touchId: true, enrolled: false });
    expect((await call('touch-id/unlock/start', desktop())).key).toBe(enclave.key);
    const { ticket, pass } = await touch(enclave);
    expect(pass.until - Date.now()).toBeGreaterThan(11.9 * 3600_000);
    const s = await shell(ticket, desktop());
    await s.until(() => s.messages.some(m => m.type === 'ready'));
    s.send({ type: 'input', data: 'exit\n' });
    await s.until(s.closed);
  });

  it('refuses a key nobody confirmed, another address, a signature for something else and a repeated one', async () => {
    const { enclave } = await enrolTouchId();
    const headers = desktop();
    const own = headers.origin!;
    await expect(touch(createTouchIdKey())).rejects.toThrow(errors.refused);
    for (const sign of [
      (c: string) => enclave.signed('unlock', `http://localhost:${port}`, c),
      (c: string) => enclave.signed('enrol', own, c),
      () => enclave.signed('unlock', own, 'another'),
      () => '',
      () => undefined,
    ]) {
      const { challenge } = await call('touch-id/unlock/start', headers);
      const answer = { challenge, signature: sign(challenge) };
      await expect(call('touch-id/unlock/finish', headers, answer)).rejects.toThrow(errors.refused);
      const right = { challenge, signature: enclave.signed('unlock', own, challenge) };
      await expect(call('touch-id/unlock/finish', headers, right)).rejects.toThrow(errors.tooLate);
    }
    const made = { challenge: 'made-up', signature: enclave.signed('unlock', own, 'made-up') };
    await expect(call('touch-id/unlock/finish', headers, made)).rejects.toThrow(errors.tooLate);
    const { challenge } = await call('touch-id/unlock/start', headers);
    const elsewhere = { challenge, signature: enclave.signed('unlock', own, challenge) };
    await expect(call('touch-id/unlock/finish', mac(), elsewhere)).rejects.toThrow(errors.tooLate);
  });

  it('adds no key without its own signature, and asks the administrator nothing then', async () => {
    const headers = desktop();
    const enclave = createTouchIdKey();
    for (const change of [{ signature: 'AAAA' }, { publicKey: 'AAAA' }, { key: "'; id" }, { key: undefined }]) {
      const { challenge } = await call('touch-id/enrol/start', headers);
      const key = { ...enclave.create(headers.origin!, challenge), ...change };
      await expect(call('touch-id/enrol/finish', headers, { challenge, key })).rejects.toThrow(errors.refused);
    }
    expect(host.prompts).toEqual([]);
    await expect(call('touch-id/unlock/start', headers)).rejects.toThrow(errors.noTouchId);
  });

  it('is not for the phone, not even when the Mac opens the phone’s address', async () => {
    await enrolTouchId();
    for (const headers of [phone(), phone({ 'x-forwarded-for': '127.0.0.1' })]) {
      for (const path of ['touch-id/enrol/start', 'touch-id/unlock/start', 'touch-id/unlock/finish'])
        await expect(call(path, headers)).rejects.toThrow(errors.onlyOnMac);
    }
  });

  it('keeps one key of the app and leaves the passkeys alone', async () => {
    const { device } = await enrol();
    const { enclave: first } = await enrolTouchId();
    const { enclave: second } = await enrolTouchId();
    expect(host.passkeys.map(p => p.rpId)).toEqual(['localhost', TOUCH_ID]);
    await expect(touch(first)).rejects.toThrow(errors.refused);
    expect((await touch(second)).ticket).toEqual(expect.any(String));
    expect(await unlock(device)).toEqual(expect.any(String));
  });
});

describe('one unlock for the day', () => {
  const reopen = (token: unknown, headers = mac()) => call('reopen', headers, { token });

  it('opens again without the passkey at the Mac’s own address, until it is locked', async () => {
    const { device } = await enrol();
    const { ticket, pass } = await unlocked(device);
    const first = await shell(ticket);
    await first.until(() => first.messages.some(m => m.type === 'ready'));
    first.ws.close();
    const again = await reopen(pass.token);
    expect(again.pass).toEqual(pass);
    const second = await shell(again.ticket);
    await second.until(() => second.messages.some(m => m.type === 'ready'));
    second.send({ type: 'lock' });
    await second.until(second.closed);
    await expect(reopen(pass.token)).rejects.toThrow(errors.tooLate);
  });

  it('is only for the window that has it, and only while its passkey exists', async () => {
    const { device } = await enrol();
    const { pass } = await unlocked(device);
    await expect(reopen('made-up')).rejects.toThrow(errors.tooLate);
    await expect(reopen(undefined)).rejects.toThrow(errors.tooLate);
    await expect(reopen(pass.token, mac('127.0.0.1'))).rejects.toThrow(errors.tooLate);
    await expect(reopen(pass.token, phone())).rejects.toThrow(errors.onlyOnMac);
    expect((await reopen(pass.token)).ticket).toEqual(expect.any(String));
    host.passkeys = [];
    await expect(reopen(pass.token)).rejects.toThrow(errors.tooLate);
  });

  it('gives nothing to the phone, and its lock leaves the Mac unlocked', async () => {
    const { device } = await enrol(phone({ 'x-forwarded-for': '127.0.0.1' }));
    const { device: own } = await enrol();
    const { pass } = await unlocked(own);
    const answer = await unlocked(device, phone());
    expect(answer).toEqual({ ticket: expect.any(String), pass: null });
    const s = await shell(answer.ticket, phone());
    await s.until(() => s.messages.some(m => m.type === 'ready'));
    s.send({ type: 'lock' });
    await s.until(s.closed);
    expect((await reopen(pass.token)).ticket).toEqual(expect.any(String));
  });
});

/** Last: after a refusal no prompt shows up for a minute. */
it('saves nothing when the owner refuses, and does not ask again right away', async () => {
  host.agree = false;
  await expect(enrol()).rejects.toThrow(errors.notConfirmed);
  host.agree = true;
  await expect(enrol()).rejects.toThrow(errors.promptBusy);
  expect(host.prompts).toHaveLength(1);
  expect(host.passkeys).toEqual([]);
});

it('does not let a page be put in a frame', async () => {
  const res = await fetch(`http://127.0.0.1:${port}/`);
  expect(res.headers.get('content-security-policy')).toBe("frame-ancestors 'none'");
});
