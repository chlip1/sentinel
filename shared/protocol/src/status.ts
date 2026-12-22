import type { TaskStatus, WorkerTask } from './models';

export const TASK_STATUS = {
  running: 'running',
  queued: 'queued',
  waiting: 'waiting',
  blocked: 'blocked',
  done: 'done',
  failed: 'failed',
  stopped: 'stopped',
  interrupted: 'interrupted',
} as const satisfies Record<string, TaskStatus>;

/** Running, or going to run without anybody doing anything: queued or waiting for its turn. */
export const isActiveStatus = (status: TaskStatus): boolean =>
  status === TASK_STATUS.running || status === TASK_STATUS.queued || status === TASK_STATUS.waiting;

/** Not started yet: queued, waiting or blocked. */
export const isPendingStatus = (status: TaskStatus): boolean =>
  status === TASK_STATUS.queued || status === TASK_STATUS.waiting || status === TASK_STATUS.blocked;

/** Ended one way or another; a blocked task has not, it can still run. */
export const isEndedStatus = (status: TaskStatus): boolean =>
  status === TASK_STATUS.done ||
  status === TASK_STATUS.failed ||
  status === TASK_STATUS.stopped ||
  status === TASK_STATUS.interrupted;

export const MAX_PARALLEL = 10;
export const MAX_PRIORITY = 9;
/** The most tasks one plan may have. */
export const MAX_PLAN_TASKS = 30;

/** The order of the queue: higher priority first, then the order tasks were planned (or moved) in. */
export const byTurn = (a: Pick<WorkerTask, 'priority' | 'seq' | 'queued'>, b: typeof a): number =>
  (b.priority ?? 0) - (a.priority ?? 0) || (a.seq ?? a.queued) - (b.seq ?? b.queued);

/** Whether Sentinel starts by itself after the owner logs in (`sentinel autostart on`); read-only in the window. */
export interface AutostartState {
  /** A login item for this checkout is installed. */
  enabled: boolean;
  /** This server was started by it: it is restarted after a crash or when it stops answering. */
  supervised: boolean;
}
