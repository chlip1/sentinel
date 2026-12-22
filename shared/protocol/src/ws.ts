import type { Approval } from './approvals';
import type {
  ActivityItem,
  AgentCard,
  BrainMode,
  BrainStatus,
  Hud,
  ProjectEntry,
  Reminder,
  Settings,
  SpeechHealth,
  TaskList,
  ToastTone,
  Todo,
  TranscriptEntry,
  UiConfig,
  UsageLimits,
  Via,
} from './models';
import type { Funnel, HabitsState, Panels, Player, Portfolio } from './panels';
import type { PullRequestsState } from './pull-requests';
import type { AutostartState } from './status';

/**
 * First message on every connection. Module fields (`portfolio`, `habits`, `funnel`, `player`, …) are present,
 * even as `null`, only when a module provides them: their presence switches the matching panel on.
 */
export interface HelloMessage extends Panels {
  type: 'hello';
  brain: BrainStatus;
  settings: Settings;
  tasks: TaskList;
  todos: Todo[];
  feed: ActivityItem[];
  hud: Hud | null;
  reminders: Reminder[];
  voices: string[];
  agents: Record<string, AgentCard>;
  projects: ProjectEntry[];
  modules: string[];
  ui: UiConfig;
  /** `null` until Claude Code reports them; accounts without a subscription have none. */
  limits: UsageLimits | null;
  /** Hash of the window files the server has now; `null` when unknown. */
  build: string | null;
  /** The terminal is turned on in the configuration; opening it takes a passkey. */
  terminal: boolean;
  /** The latest action somebody asked for since the server started. */
  approval: Approval | null;
  /** `null` on a system where Sentinel cannot start at login yet. */
  autostart: AutostartState | null;
  /** Present only when the pull requests panel is turned on in the configuration. */
  pullRequests?: PullRequestsState;
}

export interface Toast {
  title: string;
  text?: string;
  tone?: ToastTone;
  agent?: string | null;
}

export type ServerMessage =
  | HelloMessage
  | { type: 'brain'; status: BrainStatus }
  | ({ type: 'speech'; ready: true } & Partial<SpeechHealth>)
  | { type: 'user'; text: string; via: Via }
  | { type: 'hearing' }
  | { type: 'stt'; text: string; ms: number }
  | { type: 'reply'; delta: string }
  | { type: 'replyEnd'; ok: boolean; ms?: number; turns?: number; error: string | null }
  | { type: 'activity'; item: ActivityItem }
  | { type: 'tasks'; list: TaskList }
  | { type: 'todos'; list: Todo[] }
  | { type: 'hud'; hud: Hud | null }
  | { type: 'settings'; settings: Settings }
  | ({ type: 'toast' } & Toast)
  | { type: 'reminders'; list: Reminder[] }
  | { type: 'limits'; limits: UsageLimits }
  | { type: 'history'; list: TranscriptEntry[] }
  | { type: 'approval'; approval: Approval }
  | { type: 'approvalOutput'; id: string; text: string }
  | { type: 'pullRequests'; data: PullRequestsState | null }
  | { type: 'portfolio'; data: Portfolio }
  | { type: 'funnel'; data: Funnel | null }
  | { type: 'habits'; data: HabitsState }
  | { type: 'player'; data: Player | null };

export type ServerMessageType = ServerMessage['type'];

export type TodoOp =
  { op: 'add'; text: string } | { op: 'done'; id: string; done?: boolean } | { op: 'remove'; id: string };

export type HabitOp = { op: 'check'; id: string; done: boolean } | { op: 'add'; name: string; days?: string };

export type PlayerAction = 'play' | 'pause' | 'next' | 'previous';

/**
 * What the queue view does with a task: cancel it, raise its priority by one, move it before another task (`before`,
 * or to the end), run a failed one again, or start a blocked one despite the failure.
 */
export type QueueOp =
  | { op: 'cancel'; id: string }
  | { op: 'bump'; id: string }
  | { op: 'move'; id: string; before: string | null }
  | { op: 'retry'; id: string }
  | { op: 'force'; id: string };

/** Core messages from the window. Anything else is offered to modules (`onMessage`). */
export type CoreClientMessage =
  | { type: 'say'; text: string }
  | { type: 'image'; mime: string; data: string }
  | { type: 'audioMeta'; via: Via }
  | { type: 'history' }
  | { type: 'taskStart'; agent: string; prompt: string; title?: string }
  | { type: 'taskStop'; id: string }
  | ({ type: 'taskQueue' } & QueueOp)
  | { type: 'clientLog'; text: string }
  | { type: 'stopSpeech' }
  | { type: 'warm' }
  | { type: 'interrupt' }
  | { type: 'mode'; mode: BrainMode }
  | { type: 'newSession' }
  | { type: 'settings'; settings: Partial<Settings> }
  | { type: 'audioOut'; on: boolean }
  | ({ type: 'todo' } & TodoOp)
  | { type: 'refresh' }
  | { type: 'briefingSeen' };

/** Messages the window sends for module panels: habits, the music player and the talking state (for ducking). */
export type PanelClientMessage =
  ({ type: 'habit' } & HabitOp) | { type: 'player'; action: PlayerAction } | { type: 'talking'; on: boolean };

export type ClientMessage = CoreClientMessage | PanelClientMessage;

/** JSON header of a binary audio frame: `[u32 LE header length][header JSON][WAV bytes]`. */
export interface AudioHeader {
  seq: number;
  epoch: number;
  text: string;
}
