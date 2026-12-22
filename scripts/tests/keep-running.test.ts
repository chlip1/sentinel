import { EventEmitter } from 'node:events';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RESTARTED_ENV as READ_BY_SERVER } from '../../packages/server/src/health/server-restart';
import { delay, keepRunning, POLICY, RESTARTED_ENV } from '../keep-running.mjs';

/** A server process as keep-running sees it: it ends when told so, or when the test ends it. */
class Child extends EventEmitter {
  exitCode: number | null = null;
  signalCode: string | null = null;
  constructor(readonly env: Record<string, string>) {
    super();
  }
  kill = vi.fn((signal: string) => {
    if (signal === 'SIGTERM' && this.obeys) setTimeout(() => this.end(0), 1);
    return true;
  });
  obeys = true;
  end(code: number | null, signal: string | null = null) {
    this.exitCode = code;
    this.signalCode = signal;
    this.emit('exit', code, signal);
  }
}

const policy = { checkEveryMs: 100, firstAnswerMs: 500, killAfterMs: 50, stableMs: 10_000, maxAttempts: 3 };

let children: Child[];
let waits: number[];
let lines: string[];
let notify: ReturnType<typeof vi.fn>;
let answering: (child: Child | undefined) => boolean;
let stop: () => void;

const supervise = () =>
  keepRunning({
    start: (env: Record<string, string>) => {
      const child = new Child(env);
      children.push(child);
      return child;
    },
    answers: async () => answering(children.at(-1)),
    notify,
    log: (line: string) => lines.push(line),
    onStop: (handler: () => void) => (stop = handler),
    policy,
    wait: async (ms: number) => void waits.push(ms),
  });

/** Lets the timers of the checks run until `until` holds. */
async function until(until: () => boolean) {
  for (let i = 0; i < 200 && !until(); i++) await vi.advanceTimersByTimeAsync(10);
}

beforeEach(() => {
  vi.useFakeTimers();
  children = [];
  waits = [];
  lines = [];
  notify = vi.fn();
  answering = child => !!child && child.exitCode === null && child.signalCode === null;
});
afterEach(() => vi.useRealTimers());

describe('keep-running', () => {
  it('pauses twice as long before every next restart, up to two minutes', () => {
    expect([1, 2, 3, 6, 7, 10].map(n => delay(n))).toEqual([2000, 4000, 8000, 64_000, 120_000, 120_000]);
    expect(POLICY.maxAttempts).toBeGreaterThan(3);
  });

  it('tells the server about a restart in the variable it reads', () => {
    expect(RESTARTED_ENV).toBe(READ_BY_SERVER);
  });

  it('starts a crashed server again and tells the new one why', async () => {
    answering = () => false;
    const done = supervise();
    await until(() => children.length === 1);
    children[0]!.end(1);
    await until(() => children.length === 2);
    expect(children[0]!.env).toEqual({});
    expect(JSON.parse(children[1]!.env[RESTARTED_ENV]!)).toEqual({ attempt: 1, code: 1 });
    children[1]!.end(null, 'SIGKILL');
    await until(() => children.length === 3);
    expect(JSON.parse(children[2]!.env[RESTARTED_ENV]!)).toEqual({ attempt: 2, code: null });
    children[2]!.end(0);
    expect(await done).toBe(0);
    expect(waits).toEqual([delay(1, { ...POLICY, ...policy }), delay(2, { ...POLICY, ...policy })]);
    expect(notify).not.toHaveBeenCalled();
  });

  it('leaves a server that ended with code 0 down (sentinel stop, self-restart)', async () => {
    answering = () => false;
    const done = supervise();
    await until(() => children.length === 1);
    children[0]!.end(0);
    expect(await done).toBe(0);
    expect(children).toHaveLength(1);
  });

  it('gives up after the limit with one notification', async () => {
    answering = () => false;
    const done = supervise();
    for (let i = 0; i < 4; i++) {
      await until(() => children.length === i + 1);
      children[i]!.end(1);
    }
    expect(await done).toBe(0);
    expect(children).toHaveLength(4);
    expect(notify).toHaveBeenCalledOnce();
    expect(lines.at(-1)).toMatch(/giving up after 3 restarts/);
  });

  it('ends a server that stopped answering and starts a new one', async () => {
    const done = supervise();
    await until(() => children.length === 1);
    await vi.advanceTimersByTimeAsync(200);
    answering = child => child !== children[0];
    children[0]!.obeys = false;
    await until(() => children[0]!.kill.mock.calls.length > 0);
    expect(children[0]!.kill).toHaveBeenCalledWith('SIGTERM');
    await vi.advanceTimersByTimeAsync(60);
    expect(children[0]!.kill).toHaveBeenCalledWith('SIGKILL');
    children[0]!.end(null, 'SIGKILL');
    await until(() => children.length === 2);
    expect(JSON.parse(children[1]!.env[RESTARTED_ENV]!)).toEqual({ attempt: 1, hung: true });
    stop();
    await vi.advanceTimersByTimeAsync(10);
    expect(await done).toBe(0);
    expect(children[1]!.kill).toHaveBeenCalledWith('SIGTERM');
  });

  it('gives a new server time to answer for the first time', async () => {
    answering = () => false;
    const done = supervise();
    await until(() => children.length === 1);
    await vi.advanceTimersByTimeAsync(450);
    expect(children[0]!.kill).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(400);
    expect(children[0]!.kill).toHaveBeenCalledWith('SIGTERM');
    stop();
    await vi.advanceTimersByTimeAsync(10);
    await done;
  });

  it('does not start a second server when one already answers on the port', async () => {
    answering = () => true;
    expect(await supervise()).toBe(0);
    expect(children).toHaveLength(0);
    expect(lines[0]).toMatch(/already answers/);
  });

  it('stops the server when launchd stops it, without starting another', async () => {
    const done = supervise();
    await until(() => children.length === 1);
    stop();
    await vi.advanceTimersByTimeAsync(10);
    expect(await done).toBe(0);
    expect(children).toHaveLength(1);
    expect(children[0]!.kill).toHaveBeenCalledWith('SIGTERM');
  });
});
