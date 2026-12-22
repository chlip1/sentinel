import type { Approval, AutostartState, LanguageCode, PullRequestsState, Settings } from '@shared/protocol';

import type { Alerts } from '../alerts/alerts';
import type { Brain } from '../brain/brain';
import type { MorningBriefing } from '../briefing/briefing';
import type { SentinelConfig } from '../config';
import type { Attachments } from '../conversation/attachments';
import type { Conversation } from '../conversation/conversation';
import type { Transcript } from '../conversation/transcript';
import type { HudCard } from '../hud/hud-card';
import type { Hub } from '../hub/hub';
import type { UsageLimitsWatch } from '../limits/usage-limits';
import type { LoadedModule } from '../modules/types';
import type { ProjectInfoCache } from '../projects/projects';
import type { PushService } from '../push/push-service';
import type { Reminders } from '../reminders/reminders';
import type { Client } from '../hub/client';
import type { Guard } from '../security/guard';
import type { Speaker } from '../speech/speaker';
import type { SpeechClient } from '../speech/speech-client';
import type { VoiceModels } from '../speech/voice-models';
import type { JsonStore } from '../store/json-store';
import type { TodoService } from '../todos/todo-service';
import type { Workers } from '../workers/workers';

export interface ApprovalsView {
  /** Names by key; empty when none are configured. */
  names: Record<string, string>;
  current(): Approval | null;
}

/** Everything the HTTP routes and WebSocket handlers work with, created once at startup. */
export interface Services {
  config: SentinelConfig;
  store: JsonStore;
  settings: Settings;
  hub: Hub;
  guard: Guard;
  brain: Brain;
  workers: Workers;
  todos: TodoService;
  reminders: Reminders;
  hud: HudCard;
  projects: ProjectInfoCache;
  transcript: Transcript;
  attachments: Attachments;
  conversation: Conversation;
  speaker: Speaker;
  speech: SpeechClient;
  voiceModels: VoiceModels;
  alerts: Alerts;
  limits: UsageLimitsWatch;
  push: PushService;
  briefing: MorningBriefing<Client>;
  /** Whether the window offers the terminal. The terminal itself is not a service on purpose. */
  hasTerminal: boolean;
  /** What the brain and the window may know about approvals. Giving one is not a service, like the terminal. */
  approvals: ApprovalsView;
  /** The pull requests panel; `null` when it is off. */
  pullRequests: { visible(): PullRequestsState | null } | null;
  /** Hash of the built window files; an open window with another one is out of date. */
  webBuild(): string | null;
  /** Whether the server starts at login; read from the system on every call, never changed from here. */
  autostart(): AutostartState | null;
  /** Loaded after the services exist, since modules receive a context built from them. */
  modules: LoadedModule[];
  saveSettings(): void;
  /** Switches the texts, the voice and the brain (which keeps its conversation) to another language. */
  setLanguage(code: LanguageCode): void;
}
