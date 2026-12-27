import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, expect, vi } from 'vitest';
import WebSocket from 'ws';

import type { Approval, ServerMessage } from '@shared/protocol';

import { createApp } from '../../src/app/create-app';
import type { App } from '../../src/app/create-app';
import { loadConfig } from '../../src/config/config';
import { createAuthenticator } from '../terminal/authenticator';
import { fakeHost } from '../terminal/host';
import { createTouchIdKey } from '../terminal/touch-id-key';

const FAKE_BIN = fileURLToPath(new URL('../../../../e2e/fixtures/bin', import.meta.url));
const PHONE = 'mac.tail1234.ts.net';
/** A stand-in for `tofu`: plans into a file and applies that file by writing down what it got. */
const TOFU = `#!/bin/sh
case "$1" in
  plan) echo "Plan: 1 to add"; cat source.txt > "\${2#-out=}";;
  apply) { printf 'applied '; cat "$2"; echo; } >> applied.log; echo "Apply complete";;
  slow) echo ready; trap 'echo saved >> applied.log; exit 1' INT; while :; do sleep 0.05; done;;
  fail) echo broken; exit 3;;
  after) echo after >> applied.log;;
  touch) echo changed > source.txt;;
esac
`;

type HeaderMap = Record<string, string>;

const freePort = () =>
  new Promise<number>(resolve => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
  });

export const host = fakeHost();
export let root: string;
export let repo: string;
export let app: App;
export let port: number;
export let pushes: number;
export let messages: ServerMessage[];
let socket: WebSocket;

export const mac = (name = 'localhost'): HeaderMap => ({ host: `${name}:${port}`, origin: `http://${name}:${port}` });
export const phone = (extra: HeaderMap = {}): HeaderMap => ({
  host: `127.0.0.1:${port}`,
  origin: `https://${PHONE}`,
  'x-forwarded-host': PHONE,
  'x-forwarded-for': '100.101.102.103',
  'tailscale-user-login': 'me@example.com',
  ...extra,
});
/** What the MCP tools and `curl` send. */
export const tool = (): HeaderMap => ({ host: `127.0.0.1:${port}` });

export const raw = (path: string, headers: HeaderMap, body?: unknown, method = 'POST') =>
  new Promise<{ status: number; text: string }>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path: `/api/${path}`, method, headers }, res => {
      let text = '';
      res.on('data', d => (text += d));
      res.on('end', () => resolve({ status: res.statusCode!, text }));
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
export const call = async (path: string, headers: HeaderMap, body: unknown = {}): Promise<any> => {
  const { status, text } = await raw(path, headers, body);
  if (status !== 200) throw new Error(text);
  return text.startsWith('{') ? JSON.parse(text) : text;
};

export const current = () => app.services.approvals.current()!;
export const until = (state: Approval['state']) =>
  vi.waitFor(() => expect({ state: current().state, error: current().error }).toMatchObject({ state }), 5000);
export const applied = () => {
  const file = join(repo, 'applied.log');
  return existsSync(file) ? readFileSync(file, 'utf8') : '';
};
export const audit = () =>
  readFileSync(join(root, 'data', 'approvals-audit.log'), 'utf8')
    .trim()
    .split('\n')
    .map(l => JSON.parse(l));

export async function start() {
  const paths = {
    root,
    dataDir: join(root, 'data'),
    privateDir: null,
    webDir: join(root, 'web'),
    mcpEntry: 'mcp.js',
    chromeGuard: 'guard.js',
  };
  pushes = 0;
  app = await createApp(
    loadConfig(root, null),
    paths,
    async () => {
      pushes++;
      return 201;
    },
    host
  );
  await app.listen();
  socket = new WebSocket(`ws://127.0.0.1:${port}`, { headers: { origin: `http://127.0.0.1:${port}` } });
  messages = [];
  socket.on('message', (d, binary) => !binary && messages.push(JSON.parse(String(d)) as ServerMessage));
  await new Promise(resolve => socket.once('message', resolve));
}
export const end = () => {
  socket.close();
  app.shutdown();
  app.server.close();
};

/** `top` goes to the top of the configuration, e.g. `pullRequests`. */
export async function configure(more: object = {}, terminal = { enabled: true }, top: object = {}) {
  const tofu = join(repo, 'tofu');
  const deploy = {
    name: 'Deploy',
    dir: repo,
    branch: 'main',
    prepare: [[tofu, 'plan', '-out={plan}']],
    run: [
      [tofu, 'apply', '{plan}'],
      [tofu, 'after'],
    ],
    pinned: ['api.zip'],
  };
  const actions = {
    deploy,
    failing: { ...deploy, run: [[tofu, 'fail'], ...deploy.run] },
    unplanned: { ...deploy, prepare: [[tofu, 'fail'], ...deploy.prepare] },
    slow: { ...deploy, run: [[tofu, 'slow'], ...deploy.run] },
    slowPlan: { ...deploy, prepare: [[tofu, 'slow'], ...deploy.prepare] },
    selfChanging: { ...deploy, prepare: [...deploy.prepare, [tofu, 'touch']] },
  };
  writeFileSync(
    join(root, 'config.local.json'),
    JSON.stringify({
      ...{ port, speechPort: await freePort(), home: join(root, 'home'), terminal },
      allowedOrigins: [`https://${PHONE}`],
      remote: { allowLogins: ['me@example.com', 'other@example.com'] },
      approvals: { actions, ...more },
      queue: { minFreeMemory: 0, maxLoadPerCore: 0, maxLimitPercent: 0 },
      ...top,
    })
  );
}

/** A server with a repository of its own for every test. */
export function useServer(): void {
  beforeEach(async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    if (!process.env.PATH!.startsWith(FAKE_BIN)) process.env.PATH = `${FAKE_BIN}${delimiter}${process.env.PATH}`;
    Object.assign(host, { passkeys: [], prompts: [], log: [], agree: true });
    root = mkdtempSync(join(tmpdir(), 'sentinel-approvals-'));
    repo = join(root, 'repo');
    for (const dir of ['data', 'web', 'home', 'repo']) mkdirSync(join(root, dir));
    writeFileSync(join(root, 'web', 'index.html'), '<!doctype html>');
    for (const [file, text] of Object.entries({
      tofu: TOFU,
      'source.txt': 'v1',
      'api.zip': 'zip',
      '.gitignore': 'applied.log\napi.zip\n',
    }))
      writeFileSync(join(repo, file), text);
    chmodSync(join(repo, 'tofu'), 0o755);
    const git = (...args: string[]) => execFileSync('git', ['-C', repo, ...args], { stdio: 'pipe' });
    git('init', '-q', '-b', 'main');
    git('add', '.');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'first');
    port = await freePort();
    await configure();
    await start();
  });
  afterEach(() => {
    end();
    vi.restoreAllMocks();
  });
}

export async function enrol(headers = mac(), device = createAuthenticator()) {
  const { id, options } = await call('terminal/enrol/start', headers);
  await call('terminal/enrol/finish', headers, { id, response: device.create(options, headers.origin!) });
  return device;
}
export async function enrolPhone(device = createAuthenticator()) {
  await enrol(phone({ 'x-forwarded-for': '127.0.0.1' }), device);
  return device;
}
export async function enrolTouchId() {
  const enclave = createTouchIdKey();
  const headers = mac('127.0.0.1');
  const { challenge } = await call('terminal/touch-id/enrol/start', headers);
  await call('terminal/touch-id/enrol/finish', headers, { challenge, key: enclave.create(headers.origin!, challenge) });
  return enclave;
}
export const ask = (action = 'deploy') => call('approvals', tool(), { action });
export async function planned(action = 'deploy') {
  await ask(action);
  await until('waiting');
  return current();
}
export async function approve(
  device: ReturnType<typeof createAuthenticator>,
  headers = mac(),
  digest = current().digest
) {
  const { id, options } = await call('approvals/passkey/start', headers, { digest });
  await call('approvals/passkey/finish', headers, { id, response: device.get(options, headers.origin!) });
}
