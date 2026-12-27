import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { Brain } from '../../src/brain/brain';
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

/** The command line the brain is started with. */
function argsWith(patch: Record<string, unknown>): string[] {
  const config = {
    port: 7770,
    home,
    homeLabel: 'home',
    user: { name: 'Ann', genitive: 'Ann' },
    agents: {},
    projects: {},
    brain: { fast: model, deep: model },
    allowedOrigins: [],
    ...patch,
  } as unknown as SentinelConfig;
  const brain = new Brain({ config, store: memoryStore(), root: home, dataDir: home, mcpEntry: 'mcp.js' });
  brain.start();
  brain.kill();
  return launches.at(-1)!;
}

afterEach(() => {
  launches.length = 0;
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

  it("may not open Sentinel's own window", () => {
    const args = argsWith({
      port: 7890,
      chrome: { enabled: true },
      allowedOrigins: ['https://mac.example.ts.net', 'not an address'],
    });
    const rules = args.slice(args.indexOf('--disallowedTools') + 1, args.indexOf('--chrome'));
    expect(rules.filter(r => r.includes('chrome'))).toEqual([
      'mcp__claude-in-chrome__navigate(url:*:7890*)',
      'mcp__claude-in-chrome__navigate(url:*mac.example.ts.net*)',
    ]);
  });
});
