import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { savedTaskStatus } from '@shared/locales';
import type { TaskWait, WorkerTask } from '@shared/protocol';

import type { SentinelConfig } from '../../src/config';
import { createStore } from '../../src/store/json-store';
import type { JsonStore } from '../../src/store/json-store';
import { Workers } from '../../src/workers/workers';
import type { WorkersOptions } from '../../src/workers/workers';
import { memoryStore } from '../helpers';

const FAKE_BIN = fileURLToPath(new URL('../../../../e2e/fixtures/bin', import.meta.url));

let root: string;
let config: SentinelConfig;
const open: Workers[] = [];

beforeAll(() => {
  process.env.PATH = `${FAKE_BIN}${delimiter}${process.env.PATH}`;
  root = mkdtempSync(join(tmpdir(), 'sentinel-workers-'));
  mkdirSync(join(root, 'repo'));
  const model = { model: 'opus', effort: 'low' };
  config = {
    agents: {},
    projects: { app: { path: join(root, 'repo') } },
    user: { name: 'Ann', genitive: 'Ann' },
    worker: model,
    maxParallel: 5,
  } as unknown as SentinelConfig;
});

afterEach(() => {
  for (const w of open.splice(0)) {
    for (const t of w.list().own) if (t.status === 'running' && t.pid) w.cancel(t.id);
    w.dispose();
  }
  vi.unstubAllEnvs();
});

let dirs = 0;
const make = (options: Partial<WorkersOptions> = {}, store: JsonStore = memoryStore()) => {
  const workers = new Workers(config, store, { dir: join(root, `out-${dirs++}`), ...options });
  open.push(workers);
  return workers;
};

/** Waits until the check passes; the stand-in for claude takes about half a second per task. */
const until = async (check: () => boolean, what: string, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end;) {
    if (check()) return;
    await new Promise(r => setTimeout(r, 25));
  }
  throw new Error(`timed out: ${what}`);
};

const statusOf = (w: Workers, id: string) => w.get(id)!.status;
const start = (w: Workers, prompt: string, more: object = {}) => w.start({ project: 'app', prompt, ...more });

describe('saved tasks', () => {
  const statuses = (saved: string[]) => {
    const store = memoryStore({ 'workers.json': saved.map((status, i) => ({ id: String(i), status, log: [] })) });
    const workers = make({}, store);
    return saved.map((_, i) => workers.get(String(i))!.status);
  };

  it('marks tasks that were running without a known process as interrupted and keeps the queue', () => {
    expect(statuses(['running', 'queued', 'waiting', 'blocked', 'done', 'failed', 'stopped'])).toEqual([
      'interrupted',
      'queued',
      'waiting',
      'blocked',
      'done',
      'failed',
      'stopped',
    ]);
  });

  it('reads the states written before the codes were English', () => {
    expect(statuses(Object.keys(savedTaskStatus))).toEqual(['queued', 'done', 'failed', 'stopped', 'interrupted']);
  });
});

describe('the queue', () => {
  it('runs at most maxParallel at once and starts the next one when a place is free', async () => {
    let limit = 2;
    const w = make({ maxParallel: () => limit });
    const a = start(w, 'a [long]');
    const b = start(w, 'b [long]');
    const c = start(w, 'c [long]');
    expect([a.status, b.status, c.status]).toEqual(['running', 'running', 'queued']);
    expect(c.wait).toEqual({ kind: 'slot', running: 2, limit: 2 });
    expect(w.list().slots).toEqual({ running: 2, limit: 2 });
    w.cancel(a.id);
    await until(() => statusOf(w, c.id) === 'running', 'c starts');
    limit = 3;
    const d = start(w, 'd [long]');
    expect(d.status).toBe('running');
  });

  it('runs a plan in the order of its dependencies: A, then B and C side by side, then D', async () => {
    const w = make();
    const settled = new Promise<WorkerTask[]>(resolve => w.once('planSettled', resolve));
    const { ids } = w.plan({
      title: 'Release',
      tasks: [
        { key: 'D', prompt: 'd', project: 'app', after: ['B', 'C'] },
        { key: 'B', prompt: 'b', project: 'app', after: ['A'] },
        { key: 'C', prompt: 'c', project: 'app', after: ['A'] },
        { key: 'A', prompt: 'a', project: 'app' },
      ],
    });
    const t = (k: string) => w.get(ids[k]!)!;
    expect([t('A').status, t('B').status, t('C').status, t('D').status]).toEqual([
      'running',
      'waiting',
      'waiting',
      'waiting',
    ]);
    expect(t('D').wait).toEqual({ kind: 'after', ids: [ids.B, ids.C] });
    const tasks = await settled;
    expect(tasks.map(x => x.status)).toEqual(['done', 'done', 'done', 'done']);
    expect(t('B').started!).toBeGreaterThanOrEqual(t('A').ended!);
    expect(t('C').started!).toBeGreaterThanOrEqual(t('A').ended!);
    expect(t('D').started!).toBeGreaterThanOrEqual(Math.max(t('B').ended!, t('C').ended!));
    expect(t('B').started! < t('C').ended! && t('C').started! < t('B').ended!).toBe(true);
    expect(new Set(tasks.map(x => x.planTitle))).toEqual(new Set(['Release']));
  });

  it('blocks what comes after a failure, tells once, and goes on after a retry or "run anyway"', async () => {
    const w = make();
    const blocked: [string[], string][] = [];
    w.on('blocked', (tasks, cause) => blocked.push([tasks.map(x => x.title).sort(), cause.title]));
    const { ids } = w.plan({
      tasks: [
        { key: 'A', title: 'A', prompt: 'a [fail]', project: 'app' },
        { key: 'B', title: 'B', prompt: 'b', project: 'app', after: ['A'] },
        { key: 'C', title: 'C', prompt: 'c', project: 'app', after: ['B'] },
        { key: 'E', title: 'E', prompt: 'e', project: 'app', after: ['A'], onFailure: 'continue' },
      ],
    });
    await until(() => statusOf(w, ids.B!) === 'blocked', 'B blocked');
    expect(statusOf(w, ids.A!)).toBe('failed');
    expect(statusOf(w, ids.C!)).toBe('blocked');
    expect(w.get(ids.C!)!.wait).toEqual({ kind: 'blocked', by: ids.B });
    await until(() => statusOf(w, ids.E!) === 'done', 'E runs despite the failure');
    expect(blocked).toEqual([[['B', 'C'], 'A']]);

    w.retry(ids.A!);
    expect(w.get(ids.A!)!.attempt).toBe(2);
    expect(statusOf(w, ids.B!)).toBe('waiting');
    await until(() => statusOf(w, ids.B!) === 'blocked', 'B blocked again');
    expect(() => w.retry(ids.E!)).toThrow();

    w.force(ids.B!);
    await until(() => statusOf(w, ids.C!) === 'done', 'B and C run anyway');
  });

  it('rejects a plan with a cycle, an unknown key or a repeated key, and creates nothing', () => {
    const w = make();
    const task = (key: string, after: string[] = []) => ({ key, prompt: key, project: 'app', after });
    expect(() => w.plan({ tasks: [task('A', ['C']), task('B', ['A']), task('C', ['B'])] })).toThrow(/A → C → B → A/);
    expect(() => w.plan({ tasks: [task('A', ['X'])] })).toThrow(/X/);
    expect(() => w.plan({ tasks: [task('A'), task('A')] })).toThrow(/A/);
    expect(() => w.plan({ tasks: [task('A'), { ...task('B'), project: 'nope' }] })).toThrow(/nope/);
    expect(() => w.plan({ tasks: [] })).toThrow();
    expect(() => start(w, 'x', { after: ['missing'] })).toThrow(/missing/);
    expect(() => start(w, 'x', { notBefore: 'soon' })).toThrow(/notBefore/);
    expect(w.list().own).toEqual([]);
  });

  it('plans after tasks that already exist', async () => {
    const w = make();
    const first = start(w, 'first');
    const { ids } = w.plan({ tasks: [{ key: 'next', prompt: 'next', project: 'app', after: [first.id] }] });
    expect(w.get(ids.next!)!.after).toEqual([first.id]);
    await until(() => statusOf(w, ids.next!) === 'done', 'next done');
  });

  it('keeps a task waiting for its time', () => {
    const w = make();
    const later = start(w, 'later', { notBefore: Date.now() + 60_000 });
    expect(later).toMatchObject({ status: 'waiting', wait: { kind: 'time' } });
  });

  it('starts nothing while the resources say no, with the reason on the task', async () => {
    let wait: TaskWait | null = { kind: 'memory', freePercent: 5 };
    let refreshed = 0;
    const w = make({
      resources: {
        blocker: () => wait,
        refresh: async () => void refreshed++,
      },
    });
    w.resume();
    const a = start(w, 'a');
    expect(a).toMatchObject({ status: 'queued', wait: { kind: 'memory', freePercent: 5 } });
    wait = { kind: 'limit', limit: 'session', percent: 93, resetsAt: null };
    await until(() => w.get(a.id)!.wait?.kind === 'limit', 'the new reason');
    expect(refreshed).toBeGreaterThan(0);
    wait = null;
    await until(() => statusOf(w, a.id) === 'done', 'a runs once memory is back');
  });

  it('orders by priority, moves and cancels with the tasks that wait', () => {
    const w = make({ maxParallel: () => 1 });
    start(w, 'busy [long]');
    const low = start(w, 'low');
    const high = start(w, 'high', { priority: 3 });
    const mid = start(w, 'mid');
    const order = () => w.queue().lanes.queued.map(i => i.title);
    expect(order()).toEqual(['high', 'low', 'mid']);
    w.move(mid.id, low.id);
    expect(order()).toEqual(['high', 'mid', 'low']);
    for (let i = 0; i < 4; i++) w.bump(low.id);
    expect(order()).toEqual(['low', 'high', 'mid']);
    w.reprioritize(low.id, 99);
    expect(w.get(low.id)!.priority).toBe(9);
    const after = start(w, 'after mid', { after: [mid.id] });
    expect(w.dependents(mid.id).map(t => t.id)).toEqual([after.id]);
    w.cancel(mid.id, true);
    expect([statusOf(w, mid.id), statusOf(w, after.id), statusOf(w, high.id)]).toEqual([
      'stopped',
      'stopped',
      'queued',
    ]);
  });
});

describe('the browser of the brain', () => {
  it('is not given to an agent, also when it is turned on', async () => {
    const log = join(mkdtempSync(join(root, 'data-')), 'claude-args.log');
    vi.stubEnv('FAKE_CLAUDE_ARGS', log);
    const chrome = { ...config, chrome: { enabled: true } } as SentinelConfig;
    const workers = new Workers(chrome, memoryStore(), { dir: join(root, `out-${dirs++}`) });
    open.push(workers);
    const task = start(workers, 'read the page');
    await until(() => statusOf(workers, task.id) === 'done', 'the task is done');
    const args = readFileSync(log, 'utf8');
    expect(args).toContain('read the page');
    expect(args).not.toMatch(/--chrome|claude-in-chrome|--settings/);
  });
});

describe('a restart of the server', () => {
  it('finds a working agent again instead of starting it twice, and keeps the queue', async () => {
    const data = mkdtempSync(join(root, 'data-'));
    const log = join(data, 'claude-args.log');
    vi.stubEnv('FAKE_CLAUDE_ARGS', log);
    const dir = join(data, 'workers');
    const before = make({ dir, maxParallel: () => 1 }, createStore(data));
    const long = start(before, 'long [long]');
    const next = start(before, 'next');
    await until(() => before.get(long.id)!.sessionId !== null, 'the agent reports in');
    before.dispose();
    open.splice(open.indexOf(before), 1);

    const after = make({ dir, maxParallel: () => 1 }, createStore(data));
    after.resume();
    expect(after.get(long.id)).toMatchObject({ status: 'running', pid: long.pid });
    expect(after.get(next.id)).toMatchObject({ status: 'queued', wait: { kind: 'slot', running: 1, limit: 1 } });
    expect(after.live).toBe(1);
    await until(() => after.get(long.id)!.log.length > 0, 'the log read again from the file');
    const launches = () =>
      readFileSync(log, 'utf8')
        .trim()
        .split('\n')
        .filter(line => line.includes('"-p"')).length;
    expect(launches()).toBe(1);

    after.cancel(long.id);
    await until(() => statusOf(after, next.id) === 'done', 'the next task runs once the agent has stopped', 10_000);
    expect(statusOf(after, long.id)).toBe('stopped');
    expect(launches()).toBe(2);
  });

  it('takes the result from the file of an agent that ended while the server was off', () => {
    const data = mkdtempSync(join(root, 'data-'));
    const dir = join(data, 'workers');
    mkdirSync(dir);
    const lines = [
      { type: 'system', subtype: 'init', session_id: 's1', cwd: '/x' },
      { type: 'assistant', message: { content: [{ type: 'text', text: 'Working on it' }] } },
      { type: 'result', subtype: 'success', result: 'All done', num_turns: 2 },
    ];
    writeFileSync(join(dir, 'gone.jsonl'), lines.map(l => JSON.stringify(l)).join('\n'));
    writeFileSync(join(dir, 'lost.jsonl'), JSON.stringify(lines[0]));
    const saved = (id: string) => ({ id, project: 'app', status: 'running', pid: 2 ** 22 - 7, log: [], tools: 0 });
    const w = make({ dir }, memoryStore({ 'workers.json': [saved('gone'), saved('lost')] }));
    const finished: string[] = [];
    w.on('finished', t => finished.push(`${t.id}:${t.status}`));
    expect(w.get('gone')).toMatchObject({
      status: 'done',
      result: 'All done',
      sessionId: 's1',
      log: ['Working on it'],
    });
    expect(w.get('lost')).toMatchObject({ status: 'interrupted', sessionId: 's1' });
    w.resume();
    expect(finished).toEqual(['gone:done', 'lost:interrupted']);
  });
});
