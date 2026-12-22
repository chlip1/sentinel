import { byTurn, isEndedStatus, isPendingStatus, MAX_PRIORITY, TASK_STATUS } from '@shared/protocol';
import type { TaskStatus, TaskWait, WorkerTask } from '@shared/protocol';

/** What the scheduler needs to know besides the tasks. */
export interface ScheduleContext {
  /** Agents whose process runs now. */
  live: number;
  limit: number;
  now: number;
  /** Why no new agent may start now (memory, CPU, the subscription), or `null`; asked only when one could start. */
  resources(): TaskWait | null;
}

export interface Schedule {
  /** Ready tasks to start now, in order. */
  launch: WorkerTask[];
  /** Tasks that have just become blocked, each with the task that blocked it. */
  blocked: { task: WorkerTask; by: WorkerTask }[];
  /** Whether any status or reason changed. */
  changed: boolean;
}

/** A task that ended without success, or is blocked itself, holds back the tasks that run after it. */
const holdsBack = (s: TaskStatus) => s === TASK_STATUS.blocked || (isEndedStatus(s) && s !== TASK_STATUS.done);

/** Where a task that has not started stands, judged by the tasks it runs after and its time. */
function gate(
  t: WorkerTask,
  byId: Map<string, WorkerTask>,
  now: number
): { status: TaskStatus; wait: TaskWait | null } {
  const pending: string[] = [];
  for (const id of t.after ?? []) {
    const d = byId.get(id);
    if (!d || d.status === TASK_STATUS.done) continue;
    if (holdsBack(d.status)) {
      if (t.onFailure === 'continue') continue;
      return { status: TASK_STATUS.blocked, wait: { kind: 'blocked', by: d.id } };
    }
    pending.push(d.id);
  }
  if (pending.length) return { status: TASK_STATUS.waiting, wait: { kind: 'after', ids: pending } };
  if (t.notBefore && t.notBefore > now) return { status: TASK_STATUS.waiting, wait: { kind: 'time', at: t.notBefore } };
  return { status: TASK_STATUS.queued, wait: null };
}

const sameWait = (a: TaskWait | null | undefined, b: TaskWait | null) =>
  JSON.stringify(a ?? null) === JSON.stringify(b);

/**
 * One pass of the queue: sets the status and the reason of every task that has not started, and picks the ready ones
 * that may start now. Tasks that ran are left alone, so a restarted server never starts one twice.
 */
export function schedule(tasks: WorkerTask[], ctx: ScheduleContext): Schedule {
  const byId = new Map(tasks.map(t => [t.id, t]));
  const pending = tasks.filter(t => isPendingStatus(t.status));
  const before = new Map(pending.map(t => [t.id, t.status]));
  let changed = false;
  for (let pass = 0, moved = true; moved && pass <= pending.length; pass++) {
    moved = false;
    for (const t of pending) {
      const g = gate(t, byId, ctx.now);
      if (t.status !== g.status) moved = changed = true;
      if (!sameWait(t.wait, g.wait)) changed = true;
      t.status = g.status;
      t.wait = g.wait;
    }
  }
  const blocked = pending
    .filter(t => t.status === TASK_STATUS.blocked && before.get(t.id) !== TASK_STATUS.blocked)
    .map(task => ({ task, by: byId.get((task.wait as { by: string }).by)! }));

  const launch: WorkerTask[] = [];
  let live = ctx.live;
  let held: TaskWait | null | undefined;
  for (const t of pending.filter(x => x.status === TASK_STATUS.queued).sort(byTurn)) {
    let wait: TaskWait | null;
    if (live >= ctx.limit) wait = { kind: 'slot', running: live, limit: ctx.limit };
    else wait = held === undefined ? (held = ctx.resources()) : held;
    if (!wait) {
      launch.push(t);
      live++;
    }
    if (!sameWait(t.wait, wait)) changed = true;
    t.wait = wait;
  }
  return { launch, blocked, changed };
}

/** Tasks that wait, directly or not, for the given one and have not started. */
export function dependentsOf(tasks: WorkerTask[], id: string): WorkerTask[] {
  const found = new Set<string>([id]);
  for (let grew = true; grew;) {
    grew = false;
    for (const t of tasks) {
      if (!found.has(t.id) && isPendingStatus(t.status) && (t.after ?? []).some(a => found.has(a))) {
        found.add(t.id);
        grew = true;
      }
    }
  }
  found.delete(id);
  return tasks.filter(t => found.has(t.id));
}

/** A cycle among the plan's keys, as the keys on it, or `null`. */
export function findCycle(graph: Record<string, string[]>): string[] | null {
  const state: Record<string, 'open' | 'done'> = {};
  const path: string[] = [];
  const visit = (k: string): string[] | null => {
    if (state[k] === 'done') return null;
    if (state[k] === 'open') return [...path.slice(path.indexOf(k)), k];
    state[k] = 'open';
    path.push(k);
    for (const next of graph[k] ?? []) {
      if (!(next in graph)) continue;
      const cycle = visit(next);
      if (cycle) return cycle;
    }
    path.pop();
    state[k] = 'done';
    return null;
  };
  for (const k of Object.keys(graph)) {
    const cycle = visit(k);
    if (cycle) return cycle;
  }
  return null;
}

export const clampPriority = (p: unknown): number => {
  const n = Math.round(Number(p));
  return Number.isFinite(n) ? Math.max(-MAX_PRIORITY, Math.min(MAX_PRIORITY, n)) : 0;
};

/**
 * Moves a task that has not started to just before another one (or to the end of the queue): it takes the priority of
 * its new neighbours and an order between theirs.
 */
export function placeBefore(tasks: WorkerTask[], task: WorkerTask, before: string | null): void {
  const order = tasks.filter(t => t !== task && isPendingStatus(t.status)).sort(byTurn);
  const at = before === null ? order.length : order.findIndex(t => t.id === before);
  if (at < 0) return;
  const next = order[at];
  const prev = order[at - 1];
  const seq = (t: WorkerTask) => t.seq ?? t.queued;
  if (next) {
    task.priority = next.priority ?? 0;
    task.seq = prev && (prev.priority ?? 0) === task.priority ? (seq(prev) + seq(next)) / 2 : seq(next) - 1;
  } else if (prev) {
    task.priority = prev.priority ?? 0;
    task.seq = seq(prev) + 1;
  }
}

/**
 * What stays in workers.json: everything that has not ended, the latest `keep` ended tasks, and ended tasks that a
 * waiting one still names in `after`.
 */
export function kept(tasks: WorkerTask[], keep: number): WorkerTask[] {
  const ended = tasks.filter(t => isEndedStatus(t.status));
  const recent = new Set(ended.slice(-keep));
  const named = new Set(tasks.filter(t => !isEndedStatus(t.status)).flatMap(t => t.after ?? []));
  return tasks.filter(t => !isEndedStatus(t.status) || recent.has(t) || named.has(t.id));
}

/** A plan has settled when none of its tasks runs or is going to run by itself (blocked ones wait for a person). */
export function planSettled(tasks: WorkerTask[], plan: string): boolean {
  return tasks.every(
    t =>
      t.plan !== plan ||
      (t.status !== TASK_STATUS.running && t.status !== TASK_STATUS.queued && t.status !== TASK_STATUS.waiting)
  );
}
