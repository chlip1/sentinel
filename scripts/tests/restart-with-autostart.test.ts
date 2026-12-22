import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { install } from '../platform/macos-launchd.mjs';
import { answers, freePort, makeCheckout, until } from './fixtures/checkout';

const FAKE_LAUNCHCTL = fileURLToPath(new URL('./fixtures/launchctl', import.meta.url));

let root: string;
let env: NodeJS.ProcessEnv;
const pids = (what: string) =>
  spawnSync('pgrep', ['-f', join(root, what)], { encoding: 'utf8' })
    .stdout.split('\n')
    .filter(Boolean);
const servers = () => pids('dist/server/index.js');
const supervisors = () => pids('scripts/keep-running.mjs');
const answering = () => answers(env.FAKE_PORT);

beforeEach(async () => {
  root = makeCheckout();
  const home = mkdtempSync(join(tmpdir(), 'sentinel-restart-home-'));
  const fake = mkdtempSync(join(tmpdir(), 'sentinel-restart-launchctl-'));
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
    expect(await until(answering)).toBe(true);
    const [first] = servers();
    expect(supervisors()).toHaveLength(1);

    const r = spawnSync(join(root, 'bin', 'self-restart'), ['--run'], { env, encoding: 'utf8', timeout: 60_000 });
    expect(r.status).toBe(0);
    expect(await until(async () => (await answering()) && servers().length === 1 && servers()[0] !== first)).toBe(true);
    await sleep(500);
    expect(servers()).toHaveLength(1);
    expect(supervisors()).toHaveLength(1);
    const log = readFileSync(join(root, 'data', 'sentinel.log'), 'utf8');
    expect(log.match(/supervisor=launchd/g)).toHaveLength(2);
    expect(log).not.toMatch(/server error|already answers/);

    execFileSync(join(root, 'bin', 'sentinel'), ['stop'], { env });
    expect(await until(() => !servers().length && !supervisors().length)).toBe(true);
    await sleep(1000);
    expect(await answering()).toBe(false);
    expect(servers()).toHaveLength(0);
  },
  90_000
);
