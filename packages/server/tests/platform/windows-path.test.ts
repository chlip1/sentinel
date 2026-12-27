import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { Brain } from '../../src/brain/brain';
import type { SentinelConfig } from '../../src/config';
import type { Platform } from '../../src/platform';
import { forEveryShell, WORKER_DISALLOWED } from '../../src/workers/rules';
import { Workers } from '../../src/workers/workers';
import { memoryStore } from '../helpers';

const { spawned } = vi.hoisted(() => ({ spawned: [] as string[][] }));

vi.mock('node:child_process', async original => {
  const real = await original<Record<string, any>>();
  const spawn = (file: string, args: string[], options: object) => {
    spawned.push([file, ...args]);
    return real.spawn(file, args, options);
  };
  return { ...real, spawn };
});

/** The Windows adapter on any system: only ending a process stays the one of the system the tests run on. */
vi.mock('../../src/platform', async original => {
  const { platform, platformFor } = await original<{ platform: Platform; platformFor: (system: string) => Platform }>();
  return { platform: { ...platformFor('win32'), stop: platform.stop, stopPid: platform.stopPid }, platformFor };
});

const FAKE_BIN = fileURLToPath(new URL('../../../../e2e/fixtures/bin', import.meta.url));
process.env.PATH = `${FAKE_BIN}${delimiter}${process.env.PATH}`;

const home = mkdtempSync(join(tmpdir(), 'sentinel-windows-'));
const model = { model: 'sonnet', effort: 'low' };
const config = {
  port: 1,
  home,
  homeLabel: 'home',
  user: { name: 'Ann', genitive: 'Ann' },
  agents: {},
  projects: { app: { path: home } },
  brain: { fast: model, deep: model },
  worker: model,
  personaExtra: 'x'.repeat(40_000),
} as unknown as SentinelConfig;

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach(clean => clean());
  spawned.length = 0;
});

const COMMAND_LINE_LIMIT = 32_767;

describe('Claude Code on Windows', () => {
  it('gets a long system prompt of the brain through a file', async () => {
    const brain = new Brain({
      config,
      store: memoryStore(),
      root: home,
      dataDir: home,
      mcpEntry: 'mcp.js',
      chromeGuard: 'guard.js',
    });
    cleanups.push(() => brain.kill());
    const done = new Promise(resolve => brain.once('done', resolve));
    brain.send('hello');
    expect(await done).toMatchObject({ ok: true });
    const args = spawned[0]!;
    expect(args.slice(0, 2)).toEqual([process.execPath, join(FAKE_BIN, 'claude')]);
    expect(args.join(' ').length).toBeLessThan(COMMAND_LINE_LIMIT);
    expect(args).not.toContain('--append-system-prompt');
    const file = args[args.indexOf('--append-system-prompt-file') + 1]!;
    expect(readFileSync(file, 'utf8')).toContain(config.personaExtra);
  });

  it('gets a long task of an agent on the standard input', async () => {
    const workers = new Workers(config, memoryStore(), { dir: join(home, 'workers') });
    cleanups.push(() => workers.dispose());
    const finished = new Promise<any>(resolve => workers.once('finished', resolve));
    workers.start({ project: 'app', prompt: `Tidy up ${'y'.repeat(40_000)}` } as any);
    expect(await finished).toMatchObject({ status: 'done', result: expect.stringContaining('Tidy up yyy') });
    expect(spawned[0]!.join(' ').length).toBeLessThan(COMMAND_LINE_LIMIT);
  });

  it('has the blocked commands blocked in PowerShell too', () => {
    const rules = forEveryShell(WORKER_DISALLOWED);
    expect(rules).toHaveLength(WORKER_DISALLOWED.length * 2);
    expect(rules).toEqual(expect.arrayContaining(['Bash(git push:*)', 'PowerShell(git push:*)']));
    expect(forEveryShell(WORKER_DISALLOWED, ['Bash'])).toEqual(WORKER_DISALLOWED);
  });
});
