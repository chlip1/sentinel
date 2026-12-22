import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { install } from '../platform/macos-launchd.mjs';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
const FAKE_LAUNCHCTL = fileURLToPath(new URL('./fixtures/launchctl', import.meta.url));
const SCRIPTS = [
  'locale.sh',
  'ensure-build.sh',
  'ensure-build.mjs',
  'language.mjs',
  'messages.mjs',
  'server-process.mjs',
  'autostart.mjs',
  'keep-running.mjs',
  'locales',
  'platform',
];

/** A server that only answers, says who started it, and ends with 0 on SIGTERM like the real one. */
const SERVER = `const http = require('node:http');
console.log('server ' + process.pid + ' supervisor=' + (process.env.SENTINEL_SUPERVISOR || 'none'));
http.createServer((q, r) => r.end('[]')).listen(Number(process.env.FAKE_PORT), '127.0.0.1')
  .on('error', e => { console.log('server error ' + e.code); process.exit(1); });
process.on('SIGTERM', () => process.exit(0));
`;
const SDK = `exports.config = { port: Number(process.env.FAKE_PORT), speechPort: Number(process.env.FAKE_SPEECH_PORT) };
exports.platform = { notify: () => {} };
`;

const freePort = () =>
  new Promise<number>(resolve => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as AddressInfo;
      s.close(() => resolve(port));
    });
  });

let root: string;
let env: NodeJS.ProcessEnv;
const pids = (what: string) =>
  spawnSync('pgrep', ['-f', join(root, what)], { encoding: 'utf8' })
    .stdout.split('\n')
    .filter(Boolean);
const servers = () => pids('dist/server/index.js');
const supervisors = () => pids('scripts/keep-running.mjs');
const answers = () =>
  fetch(`http://127.0.0.1:${env.FAKE_PORT}/`, { signal: AbortSignal.timeout(1000) }).then(
    () => true,
    () => false
  );
async function until(check: () => boolean | Promise<boolean>) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return true;
    await sleep(100);
  }
  return false;
}

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'sentinel-restart-')));
  const home = mkdtempSync(join(tmpdir(), 'sentinel-restart-home-'));
  const fake = mkdtempSync(join(tmpdir(), 'sentinel-restart-launchctl-'));
  for (const name of SCRIPTS) cpSync(join(REPO, 'scripts', name), join(root, 'scripts', name), { recursive: true });
  cpSync(join(REPO, 'bin'), join(root, 'bin'), { recursive: true });
  const old = new Date('2026-01-01');
  const put = (path: string, text: string, at?: Date) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
    if (at) utimesSync(join(root, path), at, at);
  };
  put('package-lock.json', '{}', old);
  put('node_modules/.package-lock.json', '{}');
  put('dist/server/index.js', SERVER);
  put('dist/server/sdk.js', SDK);
  put('dist/BUILD', '', new Date(Date.now() + 86_400_000));
  env = {
    ...process.env,
    HOME: home,
    SENTINEL_DATA: join(root, 'data'),
    SENTINEL_LAUNCHCTL: FAKE_LAUNCHCTL,
    FAKE_LAUNCHCTL_DIR: fake,
    FAKE_LAUNCHCTL_RUN: '1',
    FAKE_PORT: String(await freePort()),
    FAKE_SPEECH_PORT: String(await freePort()),
    SENTINEL_RESTART_DELAY: '0',
  };
  for (const [key, value] of Object.entries(env))
    if (key.startsWith('FAKE_') || key.startsWith('SENTINEL_')) vi.stubEnv(key, value!);
});

afterEach(() => {
  spawnSync('pkill', ['-f', `${root}/(scripts/keep-running\\.mjs|dist/server/index\\.js)`]);
  vi.unstubAllEnvs();
});

it.skipIf(process.platform !== 'darwin')(
  'self-restart hands the new server to the login item: one server, under launchd, and stop leaves it down',
  async () => {
    expect(install({ root, node: process.execPath, env: { PATH: process.env.PATH }, home: env.HOME }).ok).toBe(true);
    expect(await until(answers)).toBe(true);
    const [first] = servers();
    expect(supervisors()).toHaveLength(1);

    const r = spawnSync(join(root, 'bin', 'self-restart'), ['--run'], { env, encoding: 'utf8', timeout: 60_000 });
    expect(r.status).toBe(0);
    expect(await until(async () => (await answers()) && servers().length === 1 && servers()[0] !== first)).toBe(true);
    await sleep(500);
    expect(servers()).toHaveLength(1);
    expect(supervisors()).toHaveLength(1);
    const log = readFileSync(join(root, 'data', 'sentinel.log'), 'utf8');
    expect(log.match(/supervisor=launchd/g)).toHaveLength(2);
    expect(log).not.toMatch(/server error|already answers/);

    execFileSync(join(root, 'bin', 'sentinel'), ['stop'], { env });
    expect(await until(() => !servers().length && !supervisors().length)).toBe(true);
    await sleep(1000);
    expect(await answers()).toBe(false);
    expect(servers()).toHaveLength(0);
  },
  90_000
);
