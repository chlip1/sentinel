import type { IncomingMessage, ServerResponse } from 'node:http';

import type { WebSocket } from 'ws';

import type {
  ActivityKind,
  BriefingSection,
  ServerMessage,
  Settings,
  Todo,
  TodoAddRequest,
  ToastTone,
  ToolSpec,
  UiConfig,
} from '@shared/protocol';

import type { ToolLabel } from '../activity/describe-tool';
import type { SentinelConfig } from '../config';

/** Anything a module broadcasts: core messages or its own, e.g. `{ type: "portfolio", data }`. */
export type Broadcast = ServerMessage | { type: string; [key: string]: unknown };

/** Everything a module may use from the core. */
export interface ModuleContext {
  config: SentinelConfig;
  ROOT: string;
  DATA: string;
  PRIVATE: string | null;
  load<T>(name: string, fallback: T): T;
  save(name: string, value: unknown): void;
  broadcast(msg: Broadcast): void;
  activity(kind: ActivityKind, text: string): void;
  toast(title: string, text: string, tone?: ToastTone): void;
  /**
   * Work log, toast, macOS notification and, when the voice is on, a spoken sentence. Phones get the title only: it
   * shows on a locked screen, so keep amounts and names out of it.
   */
  raiseAlert(title: string, text: string, tone?: ToastTone): void;
  notifyMac(title: string, text: string): void;
  speak(text: string): void;
  /** Live settings object; read it when needed, the window can change it at any time. */
  settings: Settings;
  /** Persistent alert state shared by modules (e.g. what was already announced); save with `saveAlerts`. */
  alerts: Record<string, unknown>;
  saveAlerts(): void;
}

export interface RouteHelpers {
  url: URL;
  path: string;
  method: string | undefined;
  /** Parses the JSON body (`{}` when empty). */
  body(): Promise<Record<string, unknown>>;
  send(code: number, data: unknown): void;
}

/** A to-do backend that replaces the local list while `connected`. */
export interface TodoBackend {
  connected: boolean;
  cached(): Todo[] | null;
  list(all?: boolean): Todo[] | Promise<Todo[]>;
  add(item: TodoAddRequest): Todo | Promise<Todo>;
  done(id: string, done: boolean): Todo | null | Promise<Todo | null>;
  remove(id: string): boolean | Promise<boolean>;
}

/** A client message as a module sees it: any `type`, any fields. */
export type ModuleMessage = { type: string; [key: string]: unknown };

/**
 * Hooks returned by a module's `setup(ctx)`. Every hook is optional. A field returned by `hello` (even `null`)
 * switches on the matching window panel: `portfolio`, `habits`, `funnel`, `player`.
 */
export interface SentinelModule {
  name?: string;
  /** Sentences added to the "what you do" part of the brain's prompt. */
  persona?: string[];
  /** Tools to call for a briefing, e.g. `["portfolio"]`. */
  briefing?: string[];
  /**
   * The module's part of the scheduled morning briefing: a title and a few short lines (at most 8 are shown), or
   * `null` to leave it out. Only the title reaches the notifications; the lines stay in the window.
   */
  briefingSummary?(): BriefingSection | null | undefined | Promise<BriefingSection | null | undefined>;
  tools?: ToolSpec[];
  /** Work log labels for the module's tools. */
  describe?: Record<string, ToolLabel>;
  /** Resolves to `true` when the module answered the request. */
  routes?(req: IncomingMessage, res: ServerResponse, helpers: RouteHelpers): boolean | Promise<boolean>;
  /** Resolves to `true` when the module handled the WebSocket message. */
  onMessage?(msg: ModuleMessage, ws: WebSocket): boolean | Promise<boolean> | void;
  hello?(): Record<string, unknown>;
  ui?: UiConfig | (() => UiConfig);
  refresh?(): unknown;
  todos?: TodoBackend;
  start?(): unknown;
  stop?(): unknown;
}

export type ModuleSetup = (
  ctx: ModuleContext
) => SentinelModule | null | undefined | Promise<SentinelModule | null | undefined>;

/** A loaded module: its hooks plus the name (from the hooks or the file) and the file it came from. */
export type LoadedModule = SentinelModule & { name: string; file: string };
