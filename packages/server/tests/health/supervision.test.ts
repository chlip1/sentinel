import type { EventEmitter } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PassThrough } from 'node:stream';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { serverText } from '@shared/locales';
import type { SpeechHealth } from '@shared/protocol';

import { Brain } from '../../src/brain/brain';
import type { SentinelConfig } from '../../src/config';
import { Recovery } from '../../src/health/recovery';
import { SpeechService } from '../../src/speech/speech-service';
import type { SpeechClient } from '../../src/speech/speech-client';
import { memoryStore } from '../helpers';

type FakeChild = EventEmitter & {
  stdin: PassThrough;
  stdout: PassThrough;
  stderr: PassThrough;
  kill: ReturnType<typeof vi.fn>;
  exitCode: number | null;
  signalCode: string | null;
  args: string[];
};

const { children } = vi.hoisted(() => ({ children: [] as any[] }));
vi.mock('node:child_process', async original => {
  const real = await original<Record<string, any>>();
  const { EventEmitter: Emitter } = await import('node:events');
  const { PassThrough: Stream } = await import('node:stream');
  const spawn = (_file: string, args: string[]) => {
    const child = Object.assign(new Emitter(), {
      stdin: new Stream(),
      stdout: new Stream(),
      stderr: new Stream(),
      exitCode: null,
      signalCode: null,
      args,
      kill: vi.fn(() => true),
    });
    children.push(child);
    return child;
  };
  return { ...real, spawn };
});

const end = (child: FakeChild, code: number | null) => {
  child.exitCode = code;
  child.emit('exit', code, code === null ? 'SIGKILL' : null);
};

let log: string[];
let notify: ReturnType<typeof vi.fn<(title: string, text: string) => void>>;
const recovery = () => new Recovery({ part: () => 'part', log: t => log.push(t), notify, stableMs: 30_000 });

beforeEach(() => {
  vi.useFakeTimers();
  children.length = 0;
  log = [];
  notify = vi.fn<(title: string, text: string) => void>();
});
afterEach(() => vi.useRealTimers());

describe('the brain', () => {
  const home = mkdtempSync(join(tmpdir(), 'sentinel-brain-'));
  const model = { model: 'sonnet', effort: 'low' };
  const config = {
    port: 1,
    home,
    homeLabel: 'home',
    user: { name: 'Ann', genitive: 'Ann' },
    agents: {},
    projects: {},
    brain: { fast: model, deep: model },
    worker: model,
  } as unknown as SentinelConfig;
  const brain = () =>
    new Brain({
      config,
      store: memoryStore({ 'brain.json': { sessionId: 'session-1', mode: 'fast' } }),
      root: home,
      dataDir: home,
      mcpEntry: 'mcp.js',
      chromeGuard: 'guard.js',
      recovery: recovery(),
    });

  it('comes back after a crash with growing pauses and resumes its session', () => {
    const b = brain();
    b.start();
    end(children[0], 1);
    expect(b.status().running).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(children).toHaveLength(2);
    expect(children[1].args.join(' ')).toContain('--resume session-1');
    end(children[1], 1);
    vi.advanceTimersByTime(1999);
    expect(children).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(children).toHaveLength(3);
    vi.advanceTimersByTime(30_000);
    expect(log.at(-1)).toBe(serverText.health.recovered('part', 2));
    expect(notify).toHaveBeenCalledOnce();
    b.kill();
  });

  it('is started again when Claude Code cannot be started at all', () => {
    const b = brain();
    b.start();
    children[0].emit('error', Object.assign(new Error('spawn claude ENOENT'), { code: 'ENOENT' }));
    expect(log[0]).toBe(serverText.health.restarting('part', 'ENOENT', 1, 8, 1));
    vi.advanceTimersByTime(1000);
    expect(children).toHaveLength(2);
    b.kill();
  });

  it('is not restarted after kill, and a restart on purpose is no failure', () => {
    const b = brain();
    b.start();
    b.restart({ mode: 'deep' });
    end(children[0], 0);
    expect(children).toHaveLength(2);
    expect(log).toEqual([]);
    end(children[1], 1);
    vi.advanceTimersByTime(1000);
    expect(children).toHaveLength(3);
    b.kill();
    end(children[2], 0);
    vi.runAllTimers();
    expect(children).toHaveLength(3);
  });
});

describe('the speech service', () => {
  const READY = { ok: true, stt: 'parakeet', voices: [], vox: [] } as unknown as SpeechHealth;
  let answers: (SpeechHealth | null)[];
  let fallback: SpeechHealth | null;
  const client = {
    health: vi.fn(async () => (answers.length ? answers.shift()! : fallback)),
    synth: vi.fn(),
    transcribe: vi.fn(),
    warm: vi.fn(),
  } as unknown as SpeechClient;
  const service = () =>
    new SpeechService({
      root: '/s',
      python: 'python',
      dataDir: mkdtempSync(join(tmpdir(), 'sentinel-speech-')),
      privateDir: null,
      port: 1,
      speech: {} as any,
      configLanguage: 'pl',
      client,
      voice: () => 'v',
      log: t => log.push(t),
      onReady: vi.fn(),
      recovery: recovery(),
      checkEveryMs: 1000,
    });

  beforeEach(() => {
    answers = [];
    fallback = null;
  });

  it('starts again after a crash and watches /health once it answered', async () => {
    const s = service();
    answers = [null, READY];
    fallback = READY;
    await Promise.all([s.start(), vi.advanceTimersByTimeAsync(600)]);
    expect(children).toHaveLength(1);
    fallback = null;
    end(children[0], 1);
    await vi.advanceTimersByTimeAsync(0);
    expect(log[0]).toBe(serverText.health.restarting('part', serverText.health.exited(1), 1, 8, 1));
    fallback = READY;
    answers = [null];
    await vi.advanceTimersByTimeAsync(1600);
    expect(children).toHaveLength(2);
    expect(log.at(-1)).toBe(serverText.health.recovered('part', 1));
    expect(notify).toHaveBeenCalledOnce();
    s.stop();
  });

  it('ends a service that stopped answering, so it is started again', async () => {
    const s = service();
    answers = [null, READY];
    fallback = READY;
    await Promise.all([s.start(), vi.advanceTimersByTimeAsync(600)]);
    fallback = null;
    await vi.advanceTimersByTimeAsync(2000);
    expect(children[0].kill).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(children[0].kill).toHaveBeenCalledWith('SIGTERM');
    await vi.advanceTimersByTimeAsync(5000);
    expect(children[0].kill).toHaveBeenCalledWith('SIGKILL');
    end(children[0], null);
    await vi.advanceTimersByTimeAsync(1100);
    expect(children).toHaveLength(2);
    s.stop();
  });

  it('starts its own when a service it did not start goes away', async () => {
    const s = service();
    fallback = READY;
    await s.start();
    expect(children).toHaveLength(0);
    fallback = null;
    await vi.advanceTimersByTimeAsync(3000);
    expect(log[0]).toBe(serverText.health.restarting('part', serverText.health.notAnswering, 1, 8, 1));
    await vi.advanceTimersByTimeAsync(1000);
    expect(children).toHaveLength(1);
    s.stop();
  });

  it('stays down after stop', async () => {
    const s = service();
    answers = [null, READY];
    fallback = READY;
    await Promise.all([s.start(), vi.advanceTimersByTimeAsync(600)]);
    s.stop();
    expect(children[0].kill).toHaveBeenCalledWith('SIGTERM');
    end(children[0], 0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(children).toHaveLength(1);
    expect(log).toEqual([]);
  });
});
