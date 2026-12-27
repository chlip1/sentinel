import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { Brain } from '../../src/brain/brain';
import { chromeLimits } from '../../src/brain/chrome';
import type { SentinelConfig } from '../../src/config';
import { memoryStore } from '../helpers';

const { launches } = vi.hoisted(() => ({ launches: [] as string[][] }));
vi.mock('node:child_process', async original => {
  const real = await original<Record<string, unknown>>();
  const { EventEmitter } = await import('node:events');
  const { PassThrough } = await import('node:stream');
  const spawn = (_file: string, args: string[]) => {
    launches.push(args);
    const streams = { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() };
    return Object.assign(new EventEmitter(), streams, { exitCode: 0, signalCode: null, kill: () => true });
  };
  return { ...real, spawn };
});

const home = mkdtempSync(join(tmpdir(), 'sentinel-chrome-'));
const model = { model: 'sonnet', effort: 'low' };

const configWith = (patch: Record<string, unknown>) =>
  ({
    port: 7770,
    speechPort: 7771,
    home,
    homeLabel: 'home',
    user: { name: 'Ann', genitive: 'Ann' },
    agents: {},
    projects: {},
    brain: { fast: model, deep: model },
    allowedOrigins: [],
    ...patch,
  }) as unknown as SentinelConfig;

/** The command line the brain is started with. */
function argsWith(patch: Record<string, unknown>): string[] {
  const brain = new Brain({
    ...{ config: configWith(patch), store: memoryStore(), root: home, dataDir: home },
    ...{ mcpEntry: 'mcp.js', chromeGuard: '/it is/guard.js' },
  });
  brain.start();
  brain.kill();
  return launches.at(-1)!;
}

afterEach(() => {
  launches.length = 0;
  vi.restoreAllMocks();
});

describe('Claude in Chrome', () => {
  it('is left out unless the configuration says exactly true', () => {
    const plain = argsWith({});
    expect(plain).not.toContain('--chrome');
    expect(plain.join(' ')).not.toContain('claude-in-chrome');
    for (const enabled of [false, 'true', 1, null]) expect(argsWith({ chrome: { enabled } })).toEqual(plain);
    expect(argsWith({ chrome: null })).toEqual(plain);
  });

  it('is turned on without loosening the permissions', () => {
    const args = argsWith({ chrome: { enabled: true } });
    expect(args).toContain('--chrome');
    expect(args[args.indexOf('--permission-mode') + 1]).toBe('auto');
    expect(args.slice(args.indexOf('--allowedTools') + 1, args.indexOf('--disallowedTools'))).toEqual([
      'mcp__sentinel',
    ]);
    expect(args).toContain('Bash(npm run publish:*)');
  });

  it('puts the check in front of every browser tool, refusing when it cannot start', () => {
    const args = argsWith({ port: 7890, chrome: { enabled: true } });
    const settings = JSON.parse(args[args.indexOf('--settings') + 1]!);
    expect(settings.disableAllHooks).toBe(false);
    const [{ matcher, hooks }] = settings.hooks.PreToolUse;
    for (const tool of ['navigate', 'computer', 'browser_batch', 'made_later'])
      expect(`mcp__claude-in-chrome__${tool}`).toMatch(new RegExp(`^${matcher}$`));
    expect(hooks).toHaveLength(1);
    expect(hooks[0].command).toMatch(/^'.+' '\/it is\/guard\.js' '[\w-]+' \|\| exit 2$/);
    const limits = hooks[0].command.match(/'([\w-]+)' \|\|/)[1];
    expect(JSON.parse(Buffer.from(limits, 'base64url').toString())).toEqual({ ports: [7890, 7771], hosts: [] });
  });

  it('hides the tools that click, type and run scripts from the brain', () => {
    const args = argsWith({ chrome: { enabled: true } });
    const rules = args.slice(args.indexOf('--disallowedTools') + 1, args.indexOf('--chrome'));
    for (const tool of ['javascript_tool', 'form_input', 'file_upload', 'computer(action:left_click)'])
      expect(rules).toContain(`mcp__claude-in-chrome__${tool}`);
  });
});

describe('the addresses of Sentinel', () => {
  it('are its ports and the allowed origins, and an unreadable one is reported', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const allowedOrigins = ['https://MAC.example.ts.net', 'http://localhost:5173', 'not an address'];
    expect(chromeLimits(configWith({ allowedOrigins }))).toEqual({
      ports: [7770, 7771, 5173],
      hosts: ['mac.example.ts.net'],
    });
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('not an address'));
  });
});
