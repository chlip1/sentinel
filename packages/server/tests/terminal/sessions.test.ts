import { EventEmitter } from 'node:events';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { TerminalCaller } from '../../src/terminal/access';
import { terminalTimes } from '../../src/terminal/limits';
import { TerminalSessions } from '../../src/terminal/sessions';
import { shellEnv } from '../../src/terminal/shell';
import type { ShellHooks } from '../../src/terminal/shell';

const MINUTE = 60_000;
const caller = { origin: 'http://localhost:7770', login: null } as TerminalCaller;

class FakeSocket extends EventEmitter {
  readyState = 1;
  bufferedAmount = 0;
  sent: any[] = [];
  send = (data: string) => void this.sent.push(JSON.parse(data));
  close = () => {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.emit('close');
  };
  say = (msg: unknown) => this.emit('message', JSON.stringify(msg));
}

let hooks: ShellHooks;
let tickets: Set<string>;
const shell = {
  write: vi.fn(),
  resize: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  kill: vi.fn(),
  replay: () => 'earlier output',
};
const start = vi.fn(async (_size: unknown, h: ShellHooks) => {
  hooks = h;
  return shell;
});
const audit = vi.fn();
const opened = vi.fn();
const lockedLocally = vi.fn();
/** What the next ticket says; by default one from the phone. */
let ticketIs: { until: number | null; reopened: boolean };
let sessions: TerminalSessions;

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  tickets = new Set(['t1', 't2']);
  ticketIs = { until: null, reopened: false };
  sessions = new TerminalSessions({
    times: { idle: 5 * MINUTE, max: 60 * MINUTE, keep: 30 * MINUTE, local: 720 * MINUTE },
    start,
    redeem: t =>
      tickets.delete(t as string) ? { origin: caller.origin, login: null, passkey: 'key', ...ticketIs } : null,
    audit,
    opened,
    lockedLocally,
  });
});
afterEach(() => vi.useRealTimers());

const flush = () => vi.advanceTimersByTimeAsync(0);
async function connect(ticket: string, from = caller) {
  const ws = new FakeSocket();
  sessions.accept(ws as any, from);
  ws.say({ type: 'open', ticket, cols: 100, rows: 30 });
  await flush();
  return ws;
}
const last = (ws: FakeSocket) => ws.sent.at(-1);

describe('terminal sessions', () => {
  it('starts a shell for a valid ticket and passes typing and output', async () => {
    const ws = await connect('t1');
    expect(start).toHaveBeenCalledWith({ cols: 100, rows: 30 }, expect.anything());
    expect(last(ws)).toEqual({ type: 'ready', replay: null });
    ws.say({ type: 'input', data: 'ls\r' });
    expect(shell.write).toHaveBeenCalledWith('ls\r');
    hooks.output('file');
    expect(last(ws)).toEqual({ type: 'output', data: 'file' });
    ws.say({ type: 'resize', cols: -1, rows: 1e9 });
    expect(shell.resize).toHaveBeenCalledWith({ cols: 80, rows: 24 });
  });

  it('starts nothing without a ticket, with a used one, from another origin, or when nothing comes', async () => {
    await connect('t1');
    start.mockClear();
    for (const ws of [
      await connect('t1'),
      await connect('nope'),
      await connect('t2', { ...caller, origin: 'https://mac.tail1.ts.net' }),
    ])
      expect(ws.readyState).toBe(3);
    const input = new FakeSocket();
    sessions.accept(input as any, caller);
    input.say({ type: 'input', data: 'rm' });
    expect(input.readyState).toBe(3);
    const silent = new FakeSocket();
    sessions.accept(silent as any, caller);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(silent.readyState).toBe(3);
    expect(start).not.toHaveBeenCalled();
    expect(shell.write).not.toHaveBeenCalled();
  });

  it('locks after a time without typing; output and automatic answers do not count', async () => {
    const ws = await connect('t1');
    await vi.advanceTimersByTimeAsync(4 * MINUTE);
    ws.say({ type: 'input', data: 'x' });
    await vi.advanceTimersByTimeAsync(4 * MINUTE);
    expect(ws.readyState).toBe(1);
    hooks.output('still building');
    for (const answer of ['\x1b[?1;2c', '\x1b[12;40R', '\x1b[I', '\x1b]11;rgb:0000/0000/0000\x07'])
      ws.say({ type: 'input', data: answer });
    await vi.advanceTimersByTimeAsync(MINUTE);
    expect(last(ws)).toEqual({ type: 'locked', reason: 'idle' });
    expect(ws.readyState).toBe(3);
    ws.say({ type: 'input', data: 'late' });
    expect(shell.write).not.toHaveBeenCalledWith('late');
  });

  it('asks for the passkey again after the longest session, however busy', async () => {
    const ws = await connect('t1');
    for (let i = 0; i < 60; i++) {
      ws.say({ type: 'input', data: 'x' });
      await vi.advanceTimersByTimeAsync(MINUTE);
    }
    expect(last(ws)).toEqual({ type: 'locked', reason: 'expired' });
  });

  it('stays open for hours without typing at the Mac, then ends with the unlock', async () => {
    ticketIs = { until: Date.now() + 720 * MINUTE, reopened: false };
    const ws = await connect('t1');
    await vi.advanceTimersByTimeAsync(719 * MINUTE);
    ws.say({ type: 'input', data: 'x' });
    expect(shell.write).toHaveBeenCalledWith('x');
    await vi.advanceTimersByTimeAsync(MINUTE);
    expect(last(ws)).toEqual({ type: 'locked', reason: 'expired' });
  });

  it('ends by the clock, though timers stand still while the Mac sleeps', async () => {
    ticketIs = { until: Date.now() + 720 * MINUTE, reopened: false };
    const ws = await connect('t1');
    vi.setSystemTime(Date.now() + 721 * MINUTE);
    ws.say({ type: 'input', data: 'late' });
    expect(shell.write).not.toHaveBeenCalled();
    expect(last(ws)).toEqual({ type: 'locked', reason: 'expired' });
  });

  it('tells about an opened terminal once per unlock, and about a lock at the Mac', async () => {
    (await connect('t1')).say({ type: 'lock' });
    expect(opened).toHaveBeenCalledTimes(1);
    expect(lockedLocally).not.toHaveBeenCalled();
    ticketIs = { until: Date.now() + MINUTE, reopened: true };
    (await connect('t2')).say({ type: 'lock' });
    expect(opened).toHaveBeenCalledTimes(1);
    expect(lockedLocally).toHaveBeenCalledTimes(1);
  });

  it('keeps the shell for the next unlock, then ends it', async () => {
    const first = await connect('t1');
    first.close();
    const second = await connect('t2');
    expect(start).toHaveBeenCalledTimes(1);
    expect(second.sent[0]).toEqual({ type: 'ready', replay: 'earlier output' });
    second.say({ type: 'lock' });
    expect(last(second)).toEqual({ type: 'locked', reason: 'user' });
    await vi.advanceTimersByTimeAsync(30 * MINUTE);
    expect(shell.kill).toHaveBeenCalledTimes(1);
  });

  it('has one window at a time, and drops the one whose passkey was removed', async () => {
    const first = await connect('t1');
    const second = await connect('t2');
    expect(last(first)).toEqual({ type: 'locked', reason: 'taken' });
    sessions.revoke('other');
    expect(second.readyState).toBe(1);
    sessions.revoke('key');
    expect(last(second)).toEqual({ type: 'locked', reason: 'revoked' });
  });

  it('tells when the shell ended or did not start', async () => {
    const ws = await connect('t1');
    hooks.exit(3);
    expect(last(ws)).toEqual({ type: 'exit', code: 3 });
    start.mockRejectedValueOnce(new Error('no pty'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(last(await connect('t2'))).toEqual({ type: 'exit', code: -1 });
    error.mockRestore();
  });

  it('holds the shell back while the window is behind', async () => {
    const ws = await connect('t1');
    ws.bufferedAmount = 2_000_000;
    hooks.output('a');
    hooks.output('b');
    await flush();
    expect(shell.pause).toHaveBeenCalledTimes(1);
    ws.bufferedAmount = 0;
    await vi.advanceTimersByTimeAsync(100);
    expect(shell.resume).toHaveBeenCalledTimes(1);
  });

  it('writes who and when to the audit, never what was typed', async () => {
    const ws = await connect('t1');
    ws.say({ type: 'input', data: 'secret' });
    ws.close();
    expect(audit.mock.calls.map(c => c[0])).toEqual(['opened', 'locked']);
    expect(JSON.stringify(audit.mock.calls)).not.toContain('secret');
  });
});

it('keeps the times within bounds, whatever the configuration says', () => {
  expect(terminalTimes({})).toEqual({ idle: 5 * MINUTE, max: 60 * MINUTE, keep: 30 * MINUTE, local: 720 * MINUTE });
  expect(terminalTimes({ idleMinutes: 1e9, maxMinutes: Infinity, keepMinutes: -5, localHours: 1e9 })).toEqual({
    idle: 30 * MINUTE,
    max: 60 * MINUTE,
    keep: 0,
    local: 24 * 60 * MINUTE,
  });
  expect(terminalTimes({ idleMinutes: '9' as any, maxMinutes: 1e9 })).toMatchObject({
    idle: 5 * MINUTE,
    max: 240 * MINUTE,
  });
});

it('gives the shell a clean environment', () => {
  const env = shellEnv({ HOME: '/h', SENTINEL_DATA: 'x', CLAUDECODE: '1', npm_config_x: '1', LANG: undefined });
  expect(env).toMatchObject({ HOME: '/h', TERM: 'xterm-256color', LANG: 'en_US.UTF-8' });
  expect(Object.keys(env).filter(k => /SENTINEL_|CLAUDE|npm/.test(k))).toEqual([]);
});
