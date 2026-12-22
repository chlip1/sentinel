import type { BrainMode, Hud, TaskOnFailure, TaskStatus } from './models';

/** Input of a module tool: `"string"`, `"string?"`, `"number?"`, `"boolean?"`, `"any"` or a full spec. */
export type ToolInputSpec =
  | string
  | {
      type?: 'string' | 'number' | 'boolean' | 'any';
      optional?: boolean;
      enum?: [string, ...string[]];
      describe?: string;
    };

/**
 * An MCP tool backed by an HTTP route of the Sentinel server. GET and DELETE pass arguments in the query,
 * other methods as a JSON body; `{name}` in `path` is replaced by that argument.
 */
export interface ToolSpec {
  name: string;
  description?: string;
  method?: string;
  path?: string;
  input?: Record<string, ToolInputSpec>;
}

export interface MetaAgent {
  name: string;
  role: string;
  short: string | null;
  project: string;
  worktree: boolean;
}

/** GET /api/meta: what the MCP server needs to describe its tools. */
export interface Meta {
  user: { name: string; genitive: string };
  agents: Record<string, MetaAgent>;
  projects: string[];
  tools: ToolSpec[];
  /** What the brain may ask the owner to approve: names by key. */
  approvals: Record<string, string>;
  /** Set by the MCP server itself when the Sentinel server did not answer. */
  offline?: boolean;
}

export type HudInput = Omit<Hud, 'at'>;

export interface TaskStartRequest {
  agent?: string;
  project?: string;
  title?: string;
  prompt: string;
  worktree?: boolean;
  model?: string;
  /** Ids of tasks that must end with success first. */
  after?: string[];
  /** -9 to 9, higher starts first; 0 by default. */
  priority?: number;
  /** Not before this time: ISO (local time) or ms. */
  notBefore?: string | number;
  /** What to do when a task in `after` fails: `block` (default) or `continue`. */
  onFailure?: TaskOnFailure;
}

/** One task of a plan; `after` names keys of the same plan or ids of tasks that already exist. */
export interface PlanTaskRequest extends TaskStartRequest {
  key: string;
}

/** POST /api/plans: a whole plan at once, created only when all of it is valid. */
export interface TaskPlanRequest {
  title?: string;
  tasks: PlanTaskRequest[];
}

export interface TaskPlanResult {
  plan: string;
  /** Task ids by the plan's keys. */
  ids: Record<string, string>;
}

/** POST /api/tasks/:id/cancel */
export interface TaskCancelRequest {
  /** Also cancel the tasks that wait for this one, and those that wait for them. */
  withDependents?: boolean;
}

/** POST /api/tasks/:id/priority */
export interface TaskPriorityRequest {
  priority: number;
}

/** A task in GET /api/queue, for the brain: what waits for what, in words. */
export interface QueueItem {
  id: string;
  title: string;
  agent: string | null;
  status: TaskStatus;
  priority: number;
  plan: string | null;
  /** Titles of the tasks it runs after. */
  after: string[];
  /** Why it has not started, or when it ended, in the user's language. */
  note: string;
}

/** GET /api/queue */
export interface QueueView {
  running: number;
  limit: number;
  lanes: Record<'running' | 'queued' | 'waiting' | 'blocked' | 'doneToday', QueueItem[]>;
}

export interface ReminderRequest {
  text: string;
  in_minutes?: number;
  at?: string;
}

export interface TodoAddRequest {
  text: string;
  project?: string | null;
  due?: string | null;
}

export interface TodoDoneRequest {
  done?: boolean;
}

export interface ModeRequest {
  mode: BrainMode;
}

/** GET /api/push: the server's public VAPID key, which a phone subscribes with. */
export interface PushKey {
  publicKey: string;
}

/** What the browser returns when it subscribes (`PushSubscription.toJSON()`). */
export interface PushSubscriptionData {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface PushSubscribeRequest {
  subscription: PushSubscriptionData;
  /** Send this phone a notification at once, to show that it works. */
  confirm?: boolean;
}

export interface PushSubscribed {
  /** Whether the push service took the confirmation; `null` when none was asked for. */
  delivered: boolean | null;
}

export interface PushUnsubscribeRequest {
  endpoint: string;
}

/** The content of a phone notification. It shows on a locked screen, so it says little. */
export interface PushNotice {
  title: string;
  body: string;
  /** A newer notification with the same tag replaces the older one. */
  tag: string;
}
