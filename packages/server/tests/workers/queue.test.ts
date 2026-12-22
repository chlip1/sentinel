import { describe, expect, it } from 'vitest';

import { byTurn } from '@shared/protocol';
import type { TaskStatus, TaskWait, WorkerTask } from '@shared/protocol';

import { dependentsOf, findCycle, kept, placeBefore, planSettled, schedule } from '../../src/workers/queue';

let seq = 0;
const task = (id: string, status: TaskStatus = 'queued', more: Partial<WorkerTask> = {}): WorkerTask => ({
  id,
  agent: null,
  project: 'app',
  title: id,
  prompt: id,
  model: 'opus',
  worktree: false,
  status,
  queued: 1000 + seq,
  seq: 1000 + seq++,
  started: null,
  ended: null,
  sessionId: null,
  result: null,
  tools: 0,
  log: [],
  ...more,
});

const ctx = (over: Partial<Parameters<typeof schedule>[1]> = {}) => ({
  live: 0,
  limit: 5,
  now: 10_000,
  resources: (): TaskWait | null => null,
  ...over,
});

const ids = (tasks: WorkerTask[]) => tasks.map(t => t.id);

describe('schedule', () => {
  it('starts the highest priority first, then in the planned order, up to the limit', () => {
    const tasks = [task('a'), task('b', 'queued', { priority: 2 }), task('c'), task('d', 'queued', { priority: 2 })];
    const s = schedule(tasks, ctx({ live: 1, limit: 4 }));
    expect(ids(s.launch)).toEqual(['b', 'd', 'a']);
    expect(tasks.find(t => t.id === 'c')!.wait).toEqual({ kind: 'slot', running: 4, limit: 4 });
  });

  it('keeps a task waiting until every task it runs after is done', () => {
    const tasks = [task('a', 'running'), task('b', 'done'), task('c', 'queued', { after: ['a', 'b'] })];
    expect(schedule(tasks, ctx()).launch).toEqual([]);
    expect(tasks[2]).toMatchObject({ status: 'waiting', wait: { kind: 'after', ids: ['a'] } });
    tasks[0]!.status = 'done';
    expect(ids(schedule(tasks, ctx()).launch)).toEqual(['c']);
    expect(tasks[2]!.wait).toBeNull();
  });

  it('blocks the whole chain after a failure, in one pass, and reports each task once', () => {
    const tasks = [
      task('d', 'waiting', { after: ['c'] }),
      task('c', 'waiting', { after: ['b'] }),
      task('b', 'waiting', { after: ['a'] }),
      task('a', 'failed'),
    ];
    const first = schedule(tasks, ctx());
    expect(tasks.slice(0, 3).map(t => t.status)).toEqual(['blocked', 'blocked', 'blocked']);
    expect(ids(first.blocked.map(b => b.task)).sort()).toEqual(['b', 'c', 'd']);
    expect(first.blocked.find(b => b.task.id === 'b')!.by.id).toBe('a');
    expect(schedule(tasks, ctx()).blocked).toEqual([]);
  });

  it('runs a task that continues on failure, but only once the failed task has ended', () => {
    const tasks = [task('a', 'running'), task('b', 'queued', { after: ['a'], onFailure: 'continue' })];
    expect(schedule(tasks, ctx()).launch).toEqual([]);
    tasks[0]!.status = 'interrupted';
    expect(ids(schedule(tasks, ctx()).launch)).toEqual(['b']);
  });

  it('counts a stopped task as not done', () => {
    const tasks = [task('a', 'stopped'), task('b', 'queued', { after: ['a'] })];
    schedule(tasks, ctx());
    expect(tasks[1]).toMatchObject({ status: 'blocked', wait: { kind: 'blocked', by: 'a' } });
  });

  it('unblocks the chain when the failed task runs again', () => {
    const tasks = [task('a', 'failed'), task('b', 'queued', { after: ['a'] })];
    schedule(tasks, ctx());
    tasks[0]!.status = 'queued';
    const s = schedule(tasks, ctx());
    expect(tasks[1]!.status).toBe('waiting');
    expect(ids(s.launch)).toEqual(['a']);
  });

  it('waits for its time', () => {
    const tasks = [task('a', 'queued', { notBefore: 20_000 })];
    expect(schedule(tasks, ctx()).launch).toEqual([]);
    expect(tasks[0]).toMatchObject({ status: 'waiting', wait: { kind: 'time', at: 20_000 } });
    expect(ids(schedule(tasks, ctx({ now: 20_000 })).launch)).toEqual(['a']);
  });

  it('holds every ready task with the reason of the resources, asking once', () => {
    let asked = 0;
    const tasks = [task('a'), task('b')];
    const s = schedule(
      tasks,
      ctx({
        resources: () => {
          asked++;
          return { kind: 'memory', freePercent: 4 };
        },
      })
    );
    expect(s.launch).toEqual([]);
    expect(asked).toBe(1);
    expect(tasks.map(t => t.wait)).toEqual([
      { kind: 'memory', freePercent: 4 },
      { kind: 'memory', freePercent: 4 },
    ]);
  });

  it('leaves running and ended tasks alone, so nothing starts twice', () => {
    const tasks = [task('a', 'running'), task('b', 'done'), task('c', 'interrupted')];
    expect(schedule(tasks, ctx({ live: 1 }))).toEqual({ launch: [], blocked: [], changed: false });
    expect(tasks.map(t => t.status)).toEqual(['running', 'done', 'interrupted']);
  });

  it('treats a task that is no longer kept as done', () => {
    const tasks = [task('b', 'queued', { after: ['gone'] })];
    expect(ids(schedule(tasks, ctx()).launch)).toEqual(['b']);
  });
});

describe('the rest of the queue', () => {
  it('finds a cycle among the keys of a plan, ignoring ids of existing tasks', () => {
    expect(findCycle({ a: [], b: ['a'], c: ['a'], d: ['b', 'c'] })).toBeNull();
    expect(findCycle({ a: ['old-id'], b: ['a'] })).toBeNull();
    expect(findCycle({ a: ['c'], b: ['a'], c: ['b'] })).toEqual(['a', 'c', 'b', 'a']);
    expect(findCycle({ a: ['a'] })).toEqual(['a', 'a']);
  });

  it('finds the tasks that wait for one, directly or not', () => {
    const tasks = [
      task('a', 'running'),
      task('b', 'waiting', { after: ['a'] }),
      task('c', 'waiting', { after: ['b'] }),
      task('d', 'done', { after: ['a'] }),
      task('e'),
    ];
    expect(ids(dependentsOf(tasks, 'a'))).toEqual(['b', 'c']);
  });

  it('moves a task before another, taking its priority', () => {
    const tasks = [task('a'), task('b'), task('c', 'queued', { priority: 1 }), task('d')];
    const order = () => ids([...tasks].sort(byTurn));
    placeBefore(tasks, tasks[3]!, 'a');
    expect(order()).toEqual(['c', 'd', 'a', 'b']);
    placeBefore(tasks, tasks[0]!, 'c');
    expect(tasks[0]!.priority).toBe(1);
    expect(order()).toEqual(['a', 'c', 'd', 'b']);
    placeBefore(tasks, tasks[0]!, null);
    expect(order()).toEqual(['c', 'd', 'b', 'a']);
    placeBefore(tasks, tasks[1]!, 'd');
    expect(order()).toEqual(['c', 'b', 'd', 'a']);
  });

  it('keeps on disk what has not ended, the latest ended tasks and those a waiting task names', () => {
    const tasks = [
      task('old', 'done'),
      task('named', 'failed'),
      task('x', 'done'),
      task('y', 'stopped'),
      task('wait', 'waiting', { after: ['named'] }),
    ];
    expect(ids(kept(tasks, 2))).toEqual(['named', 'x', 'y', 'wait']);
  });

  it('calls a plan settled when nothing of it runs or waits; blocked tasks wait for a person', () => {
    const tasks = [task('a', 'done', { plan: 'p' }), task('b', 'blocked', { plan: 'p' }), task('c', 'running')];
    expect(planSettled(tasks, 'p')).toBe(true);
    tasks[1]!.status = 'waiting';
    expect(planSettled(tasks, 'p')).toBe(false);
  });
});
