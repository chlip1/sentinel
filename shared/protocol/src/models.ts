/**
 * Codes kept on disk (workers.json) and sent to the window, which shows them in the user's language. `queued`: ready,
 * waits for a free place; `waiting`: waits for the tasks it runs after or for its time; `blocked`: one of those failed.
 */
export type TaskStatus = 'running' | 'queued' | 'waiting' | 'blocked' | 'done' | 'failed' | 'stopped' | 'interrupted';

/** What a task that has not started does when a task it runs after fails or is stopped. */
export type TaskOnFailure = 'block' | 'continue';

/** Why a task has not started yet; the window and the brain put it into words. */
export type TaskWait =
  | { kind: 'slot'; running: number; limit: number }
  | { kind: 'memory'; freePercent: number | null }
  | { kind: 'cpu'; load: number }
  | { kind: 'limit'; limit: string; percent: number; resetsAt: number | null }
  | { kind: 'after'; ids: string[] }
  | { kind: 'time'; at: number }
  | { kind: 'blocked'; by: string };

export type BrainMode = 'fast' | 'deep';

/** How an utterance reached the brain: push-to-talk, continuous listening (voice activity) or typed text. */
export type Via = 'ptt' | 'vad' | 'text';

export type ToastTone = 'amber' | 'gain' | 'loss';

export type ActivityKind = 'tool' | 'task' | 'system';

export type LanguageCode = 'pl' | 'en';

export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

export type Weekday = (typeof WEEKDAYS)[number];

/** One part of the morning briefing, from the core or a module (`briefingSummary`). */
export interface BriefingSection {
  title: string;
  lines: string[];
}

export interface Settings {
  /** The language of the window, the voice and the brain. */
  language: LanguageCode;
  voice: string;
  /** The voice last used in each language, so switching back brings it back. */
  voiceByLanguage?: Partial<Record<LanguageCode, string>>;
  speak: boolean;
  pace: number;
  /** The morning briefing the server puts together at `briefingTime` on `briefingDays`. */
  briefing: boolean;
  /** `HH:MM`, local time of the briefing's time zone. */
  briefingTime?: string;
  briefingDays?: Weekday[];
  /** Read the briefing's sentence aloud when a window wakes up (or at once, when one is listening). */
  briefingAloud?: boolean;
  alerts: boolean;
  /** Continuous listening reacts only to phrases that start with the assistant's name. */
  wake?: boolean;
  /** How many agents may work at once (1–10); the config's `maxParallel` until it is set in a window. */
  maxParallel?: number;
  [key: string]: unknown;
}

export interface ActivityItem {
  at: number;
  kind: ActivityKind;
  text: string;
  /** Set by the window for agent steps; the server's own entries are Sentinel's. */
  who?: string;
}

export interface Todo {
  id: string;
  text: string;
  project: string | null;
  due: string | null;
  done: boolean;
  created?: number;
  doneAt?: number;
}

export interface Reminder {
  id: string;
  text: string;
  at: number;
  fired: boolean;
}

export type HudKind = 'markdown' | 'stats' | 'chart';

export interface HudStat {
  label: string;
  value: string | number;
  note?: string;
  tone?: 'up' | 'down' | 'warn';
}

export interface HudChart {
  points: { x: string | number; y: number }[];
  unit?: string;
}

/** The card in the middle of the screen (hud_show): markdown, stat tiles or a line chart. */
export interface Hud {
  title?: string;
  kind?: HudKind;
  markdown?: string;
  data?: unknown;
  at: number;
}

export interface BrainStatus {
  running: boolean;
  busy: boolean;
  mode: BrainMode;
  model: string;
  effort: string;
  sessionId: string | null;
  /** Full model name reported by Claude Code when the session starts. */
  modelName?: string;
}

export interface WorkerTask {
  id: string;
  agent: string | null;
  project: string;
  title: string;
  prompt: string;
  model: string;
  worktree: boolean;
  status: TaskStatus;
  queued: number;
  started: number | null;
  ended: number | null;
  sessionId: string | null;
  result: string | null;
  tools: number;
  log: string[];
  cwd?: string;
  turns?: number;
  /** Set by the core, never by a request: the folder to work in instead of the project's. */
  dir?: string;
  /** Set by the core, never by a request: only tools that read, confined to the folder, no MCP servers. */
  readOnly?: boolean;
  /** Set by the core, never by a request: started by itself, so its end is only written to the work log. */
  quiet?: boolean;
  /** Tasks that must end with success first. */
  after?: string[];
  /** Higher starts first; 0 by default. */
  priority?: number;
  /** Order among tasks of the same priority; the window can move a task, which changes it. */
  seq?: number;
  /** Not before this time (ms). */
  notBefore?: number | null;
  onFailure?: TaskOnFailure;
  /** The plan the task belongs to (task_plan) and its title. */
  plan?: string;
  planTitle?: string;
  /** Why it has not started yet; `null` once it runs or ends. */
  wait?: TaskWait | null;
  /** 1 for the first run, more after "retry". */
  attempt?: number;
  /** The agent's process, so a restarted server can find it again. */
  pid?: number;
}

export type TaskSummary = Omit<WorkerTask, 'log'> & { last: string | null };

/** Another Claude Code session on this Mac (`claude agents --json`), shown next to the team. */
export interface ExternalSession {
  name?: string;
  cwd: string;
  status: string;
  kind?: string;
  startedAt?: number | string;
}

export interface TaskList {
  own: TaskSummary[];
  external: ExternalSession[];
  /** Agents working now and how many may work at once. */
  slots?: { running: number; limit: number };
}

export interface TranscriptEntry {
  role: 'user' | 'sentinel';
  text: string;
  at: number;
}

export interface AgentCard {
  name: string;
  role: string;
  short: string | null;
  color: string;
  project: string;
}

export interface ProjectEntry {
  id: string;
  label: string;
  agent: string | null;
}

export interface Commit {
  hash: string;
  subject: string;
  /** Unix seconds, as git prints them. */
  when: string;
}

export interface ProjectInfo {
  id: string;
  label: string;
  branch: string;
  dirty: number;
  commits: Commit[];
  agent: string | null;
}

export interface Note {
  name: string;
  title: string;
  at: number;
  text: string;
}

export interface UiCommand {
  label: string;
  ask: string;
  k?: string;
}

export interface UiHabitsTexts {
  connectTitle?: string;
  /** Trusted HTML from the owner's config or a module, e.g. with a `<code>` hint. */
  connectHtml?: string;
  errorTitle?: string;
}

/** Window look, merged from module `ui` hooks and `config.ui` (see the README). */
export interface UiConfig {
  projects?: string[];
  commands?: UiCommand[];
  alerts?: string;
  voiceLabels?: Record<string, string>;
  funnelProject?: string;
  habits?: UiHabitsTexts;
  allocColors?: Record<string, string>;
  [key: string]: unknown;
}

export type UsageSeverity = 'normal' | 'warning' | 'critical';

/** One limit of the Claude subscription, as Claude Code reports it. */
export interface UsageLimit {
  /** `session` (the 5-hour window), `weekly_all`, `weekly_scoped` (one model or surface) or a newer kind. */
  kind: string;
  /** What a scoped limit is for, e.g. a model name. */
  scope: string | null;
  /** 0–100. */
  percent: number;
  /** When the window renews (ms), or `null` when Claude Code gives no time. */
  resetsAt: number | null;
  severity: UsageSeverity;
}

export interface UsageLimits {
  /** When the numbers were read (ms). */
  at: number;
  limits: UsageLimit[];
}

export interface SpeechHealth {
  ok: boolean;
  stt: string | null;
  voices: string[];
  vox: string[];
}
