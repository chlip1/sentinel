import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { messages } from '../messages.mjs';
import { answers, freePort, makeCheckout, put, until } from './fixtures/checkout';

const SYSTEM_PATH = '/usr/bin:/bin:/usr/sbin:/sbin';

/** With a space and letters outside ASCII, which ps and lsof garble without a UTF-8 locale. */
const FOLDER = 'my caf\u00e9';

let root: string;
let home: string;
let tools: string;
let env: NodeJS.ProcessEnv;
let started: ChildProcess[];

const answering = () => answers(env.FAKE_PORT);
const calls = (tool: string) =>
  existsSync(join(tools, `${tool}.calls`)) ? readFileSync(join(tools, `${tool}.calls`), 'utf8') : '';
const log = () => readFileSync(join(root, 'data', 'sentinel.log'), 'utf8');
const text = () => messages(root);
const alive = (child: ChildProcess) => child.exitCode === null && child.signalCode === null;

function node(cwd: string, args: string[], port?: number) {
  const child = spawn(process.execPath, args, {
    cwd,
    env: { ...env, ...(port && { FAKE_PORT: String(port) }) },
    stdio: 'ignore',
  });
  started.push(child);
  return child;
}

/** Runs a command without a terminal, like launchd does, to its end. */
const command = (name: string, args: string[] = [], extra: NodeJS.ProcessEnv = {}) =>
  new Promise<{ status: number | null; out: string }>(resolve => {
    const child = spawn(join(root, 'bin', name), args, {
      env: { ...env, ...extra },
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', data => (out += data));
    child.stderr.on('data', data => (out += data));
    child.on('close', status => resolve({ status, out }));
  });

/** The server that answers now, from its line in the log. */
const newest = () => {
  const [, pid, path] = [...log().matchAll(/^server (\d+) supervisor=none path=(.*)$/gm)].at(-1)!;
  return { pid: Number(pid), path: path!.split(':') };
};

beforeEach(async () => {
  root = makeCheckout(FOLDER);
  home = mkdtempSync(join(tmpdir(), 'sentinel-start-home-'));
  tools = mkdtempSync(join(tmpdir(), 'sentinel-start-tools-'));
  started = [];
  for (const tool of ['open', 'osascript']) {
    put(tools, tool, `#!/bin/sh\necho "$*" >> '${tools}/${tool}.calls'\n`);
    chmodSync(join(tools, tool), 0o755);
  }
  env = {
    HOME: home,
    PATH: `${tools}:${SYSTEM_PATH}`,
    SHELL: '/usr/bin/false',
    SENTINEL_NODE: process.execPath,
    SENTINEL_DATA: join(root, 'data'),
    SENTINEL_PRIVATE: join(home, 'none'),
    SENTINEL_RESTART_DELAY: '0',
    FAKE_PORT: String(await freePort()),
    FAKE_SPEECH_PORT: String(await freePort()),
  };
});

afterEach(() => {
  for (const child of started) child.kill('SIGKILL');
  spawnSync('pkill', ['-f', `${root}/dist/server/index\\.js`]);
});

describe.skipIf(process.platform !== 'darwin')('stop', () => {
  it('ends the servers of this checkout however they were started, and no other process', async () => {
    const demo = makeCheckout('demo');
    const entry = join(root, 'dist', 'server', 'index.js');
    put(home, 'idle.js', 'setInterval(() => {}, 1000)');
    const port = await freePort();
    const own = [
      node(root, ['dist/server/index.js'], await freePort()),
      node(root, ['--no-warnings', './dist/server/index.js'], await freePort()),
      node(join(root, '..'), [`${FOLDER}/dist/server/index.js`], await freePort()),
      node(home, [entry]),
    ];
    const others = [
      node(demo, ['dist/server/index.js'], port),
      node(home, [join(demo, 'dist', 'server', 'index.js')], await freePort()),
      node(root, [join(home, 'idle.js'), '-p', `look at ${entry} now`]),
      node(root, [join(home, 'idle.js'), 'dist/server/index.js']),
    ];
    expect(await until(async () => (await answering()) && (await answers(String(port))))).toBe(true);

    expect((await command('sentinel', ['stop'])).out.trim()).toBe(text().STOPPED);
    expect(await until(() => !own.some(alive))).toBe(true);
    expect(others.every(alive)).toBe(true);
    expect((await command('sentinel', ['stop'])).out.trim()).toBe(text().NOT_RUNNING);
  }, 30_000);
});

describe.skipIf(process.platform !== 'darwin')('a restart with the bare PATH of launchd', () => {
  const NO_NODE = { SENTINEL_NODE: '/nowhere/node' };

  it('leaves the running server alone when there is no Node, and says so', async () => {
    const server = node(root, ['dist/server/index.js']);
    expect(await until(answering)).toBe(true);
    for (const [name, args] of [
      ['self-restart', []],
      ['self-restart', ['--run']],
      ['sentinel', ['restart']],
    ] as const) {
      const r = await command(name, [...args], NO_NODE);
      expect([r.status, r.out.trim()]).toEqual([1, text().NO_NODE]);
    }
    expect(alive(server)).toBe(true);
    expect(calls('osascript').split(text().NO_NODE)).toHaveLength(4);
    expect(log()).toMatch(/\[self-restart\] no Node 22 or newer found/);
  }, 30_000);

  it('finds the Node of nvm, replaces a server started with a relative path and leaves the new one on its own', async () => {
    const bin = join(home, '.nvm', 'versions', 'node', 'v99.0.0', 'bin');
    mkdirSync(bin, { recursive: true });
    symlinkSync(process.execPath, join(bin, 'node'));
    const old = node(root, ['dist/server/index.js']);
    expect(await until(answering)).toBe(true);
    expect(await command('self-restart', ['--run'], { SENTINEL_NODE: '' })).toEqual({ status: 0, out: '' });
    expect(alive(old)).toBe(false);
    expect(await answering()).toBe(true);
    const { pid } = newest();
    const group = spawnSync('ps', ['-o', 'pgid=', '-p', String(pid)], { encoding: 'utf8' }).stdout;
    expect(Number(group)).toBe(pid);
    expect(calls('osascript')).toBe('');
  }, 60_000);

  it('takes the PATH of the login shell, so the server finds claude too', async () => {
    mkdirSync(join(home, 'shell-tools'));
    symlinkSync(process.execPath, join(home, 'shell-tools', 'node'));
    put(home, '.zshrc', 'echo hello\nexport PATH="$HOME/shell-tools:$PATH"\n');
    const r = await command('self-restart', ['--run'], { SENTINEL_NODE: '', SHELL: '/bin/zsh' });
    expect(r).toEqual({ status: 0, out: '' });
    expect(newest().path).toContain(join(home, 'shell-tools'));
  }, 60_000);
});

describe.skipIf(process.platform !== 'darwin')('a failed restart', () => {
  it('notifies when the new server ends at once', async () => {
    put(root, 'dist/server/index.js', "console.log('broken'); process.exit(7);");
    const r = await command('self-restart', ['--run']);
    expect([r.status, r.out.trim()]).toEqual([1, text().START_FAILED]);
    expect(calls('osascript')).toContain(text().START_FAILED);
    expect(log()).toMatch(/broken[\s\S]*the server ended before it answered \(7\)/);

    expect((await command('sentinel')).status).toBe(1);
    expect(calls('open')).toBe('');
  }, 60_000);

  it('keeps the running server when the configuration cannot be read', async () => {
    const server = node(root, ['dist/server/index.js']);
    expect(await until(answering)).toBe(true);
    put(root, 'dist/server/sdk.js', "throw new Error('bad config')");
    const r = await command('self-restart', ['--run']);
    expect([r.status, r.out.trim()]).toEqual([1, text().CONFIG_FAILED]);
    expect(alive(server)).toBe(true);
  }, 30_000);
});

describe.skipIf(process.platform !== 'darwin')('the window', () => {
  const install = (from: string) =>
    put(home, 'Applications/Sentinel.app/Contents/Resources/app.asar', `\0binary${JSON.stringify({ root: from })}\0`);
  const opened = async (args: string[] = [], extra = {}) => {
    const before = calls('open').length;
    expect((await command('sentinel', args, extra)).status).toBe(0);
    return calls('open').slice(before).trim();
  };

  it('is the desktop app packed from this checkout, or the browser when asked for', async () => {
    const app = join(home, 'Applications', 'Sentinel.app');
    const url = `http://127.0.0.1:${env.FAKE_PORT}`;
    expect(await opened()).toContain(url);
    install('/another/sentinel');
    expect(await opened()).toContain(url);
    install(root);
    expect(await opened()).toBe(app);
    expect(await opened(['restart'])).toBe(app);
    expect(await opened(['--browser'])).toContain(url);
    expect(await opened(['restart', '--browser'])).toContain(url);
    expect(await opened([], { SENTINEL_WINDOW: 'browser' })).toContain(url);
  }, 60_000);
});
