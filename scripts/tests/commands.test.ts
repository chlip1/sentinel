import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BUILD, ensureBuild, needsBuild, needsInstall } from '../ensure-build.mjs';
import { messages } from '../messages.mjs';
import { isRunning, startServer, waitUntilRunning, waitUntilStopped } from '../server-process.mjs';
import { findApp, findBrowser, findServers, openWindow, stopServers } from '../windows/system.mjs';

const REPO = fileURLToPath(new URL('../..', import.meta.url));

const { fake } = vi.hoisted(() => ({
  fake: { powershell: null as null | ((...args: any[]) => string), calls: [] as any[] },
}));
vi.mock('node:child_process', async original => {
  const real = await original<Record<string, any>>();
  const recorded =
    (run: any) =>
    (file: string, ...rest: any[]) => {
      if (!/powershell\.exe$|taskkill\.exe$|explorer\.exe$/.test(file)) return run(file, ...rest);
      fake.calls.push([file, ...rest]);
      return /powershell/.test(file) ? fake.powershell!(...rest) : { on: () => ({ unref: () => {} }) };
    };
  return {
    ...real,
    execFileSync: recorded(real.execFileSync),
    spawnSync: recorded(real.spawnSync),
    spawn: recorded(real.spawn),
  };
});

const OLD = new Date('2026-01-01');
const NEW = new Date('2026-01-02');

let root: string;
const put = (path: string, at: Date, text = '') => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
  utimesSync(join(root, path), at, at);
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'sentinel-scripts-'));
  cpSync(join(REPO, 'scripts', 'locales'), join(root, 'scripts', 'locales'), { recursive: true });
  cpSync(join(REPO, 'scripts', 'language.mjs'), join(root, 'scripts', 'language.mjs'));
  fake.calls.length = 0;
});

describe('messages', () => {
  it('come from the files the zsh scripts use, in the language of Sentinel', () => {
    vi.stubEnv('SENTINEL_DATA', join(root, 'data'));
    expect(Object.keys(messages(root))).toHaveLength(33);
    writeFileSync(join(root, 'config.local.json'), '{"language":"en"}');
    expect(messages(root).STOPPED).toBe('Sentinel stopped.');
    vi.unstubAllEnvs();
  });
});

describe('ensureBuild', () => {
  const steps = () => ({ install: vi.fn(), build: vi.fn() });
  beforeEach(() => {
    for (const path of ['package-lock.json', 'node_modules/.package-lock.json', 'packages/server/src/a.ts'])
      put(path, OLD);
    for (const path of ['scripts/language.mjs', 'scripts/locales/pl.sh', 'scripts/locales/en.sh'])
      utimesSync(join(root, path), OLD, OLD);
    put('dist/BUILD', NEW);
  });
  const later = new Date('2026-01-03');

  it('does nothing when dist is current', () => {
    const s = steps();
    expect(ensureBuild(root, () => {}, s)).toBe(BUILD.current);
    expect(s.install).not.toHaveBeenCalled();
    expect(s.build).not.toHaveBeenCalled();
  });

  it('sees changed sources, but not tests, packages or the desktop app', () => {
    put('packages/server/tests/a.test.ts', later);
    put('packages/web/node_modules/x/index.js', later);
    put('packages/desktop/src/main.ts', later);
    expect(needsBuild(root)).toBe(false);
    put('packages/server/src/deep/b.ts', later);
    expect(needsBuild(root)).toBe(true);
  });

  it('installs after a change of the lock file, and builds even when that fails', () => {
    put('package-lock.json', later);
    expect(needsInstall(root)).toBe(true);
    const s = steps();
    s.install.mockImplementation(() => {
      throw new Error('offline');
    });
    expect(ensureBuild(root, () => {}, s)).toBe(BUILD.current);
    expect(s.build).toHaveBeenCalledWith(root);
  });

  it('says whether a failed build left something to run', () => {
    put('packages/server/src/a.ts', later);
    const s = steps();
    s.build.mockImplementation(() => {
      throw new Error('typecheck');
    });
    expect(ensureBuild(root, () => {}, s)).toBe(BUILD.nothing);
    put('dist/server/index.js', OLD);
    expect(ensureBuild(root, () => {}, s)).toBe(BUILD.previousKept);
  });

  it.skipIf(process.platform === 'win32')('decides like the find in ensure-build.sh', () => {
    const script = readFileSync(join(REPO, 'scripts', 'ensure-build.sh'), 'utf8');
    const find = script.match(/\$\((find [\s\S]*?2>\/dev\/null)\)/)![1]!;
    for (const [path, stale] of [
      ['packages/desktop/a.ts', false],
      ['shared/x/tests/a.ts', false],
      ['packages/web/node_modules/a.js', false],
      ['packages/web/public/a.svg', true],
      ['tsconfig.base.json', true],
    ] as const) {
      put(path, later);
      const found = execFileSync('/bin/sh', ['-c', `${find} || true`], { cwd: root, encoding: 'utf8' });
      expect([path, needsBuild(root), found !== '']).toEqual([path, stale, stale]);
      utimesSync(join(root, path), OLD, OLD);
    }
  });
});

describe('the server process', () => {
  const pids: number[] = [];
  afterEach(() => pids.splice(0).forEach(pid => process.kill(pid)));
  const freePort = () =>
    new Promise<number>(resolve => {
      const s = createServer().listen(0, '127.0.0.1', () => {
        const { port } = s.address() as AddressInfo;
        s.close(() => resolve(port));
      });
    });

  it('runs on its own, with its output in the log', async () => {
    const config = { port: await freePort(), speechPort: await freePort() };
    put(
      'dist/server/index.js',
      OLD,
      `console.log('pid ' + process.pid + ' in ' + process.cwd());
       require('http').createServer((q, r) => r.writeHead(403).end()).listen(${config.port}, '127.0.0.1');`
    );
    expect(await isRunning(config)).toBe(false);
    startServer(root);
    expect(await waitUntilRunning(config)).toBe(true);
    const pid = Number(readFileSync(join(root, 'data', 'sentinel.log'), 'utf8').match(/pid (\d+)/)![1]);
    process.kill(pid);
    expect(await waitUntilStopped(config)).toBe(true);
  });
});

describe('Windows', () => {
  it('finds and ends only the servers of this checkout, with what they started', () => {
    fake.powershell = () => '1234\r\n88\r\n';
    expect(findServers(root)).toEqual(['1234', '88']);
    const [, args, options] = fake.calls[0];
    expect(options.env.SENTINEL_ENTRY).toBe(join(root, 'dist', 'server', 'index.js').toLowerCase());
    expect(args.at(-1)).not.toContain('"');
    expect(args.at(-1)).not.toContain(root);
    expect(stopServers(root)).toBe(true);
    expect(fake.calls.slice(-2).map(call => call[1])).toEqual([
      ['/PID', '1234', '/T', '/F'],
      ['/PID', '88', '/T', '/F'],
    ]);
    fake.powershell = () => '';
    expect(stopServers(root)).toBe(false);
  });

  it('opens the window in Chrome, then Edge, then the default browser', () => {
    const env = { ProgramFiles: join(root, 'pf'), 'ProgramFiles(x86)': join(root, 'x86') };
    expect(findBrowser(env)).toBeUndefined();
    put('x86/Microsoft/Edge/Application/msedge.exe', OLD);
    expect(findBrowser(env)).toMatch(/msedge\.exe$/);
    put('pf/Google/Chrome/Application/chrome.exe', OLD);
    expect(findBrowser(env)).toMatch(/chrome\.exe$/);
    for (const name of ['ProgramFiles', 'ProgramFiles(x86)', 'LOCALAPPDATA']) vi.stubEnv(name, '');
    openWindow('http://127.0.0.1:1', root);
    vi.unstubAllEnvs();
    expect(fake.calls.at(-1).slice(0, 2)).toEqual(['explorer.exe', ['http://127.0.0.1:1']]);
  });

  it('finds the desktop app only when it was packed from this checkout', () => {
    const env = { LOCALAPPDATA: join(root, 'local'), ProgramFiles: join(root, 'pf') };
    const install = (folder: string, from: string) => {
      put(`${folder}/Sentinel/Sentinel.exe`, OLD);
      put(`${folder}/Sentinel/resources/app.asar`, OLD, `\0binary${JSON.stringify({ root: from })}\0`);
    };
    expect(findApp(root, env)).toBeUndefined();
    install('local/Programs', join(root, 'another'));
    expect(findApp(root, env)).toBeUndefined();
    install('pf', root);
    expect(findApp(`${root}/`, env)).toBe(join(root, 'pf', 'Sentinel', 'Sentinel.exe'));
  });
});
