import type { BrainMode, LanguageCode, UiConfig, Weekday } from '@shared/protocol';

export interface UserConfig {
  name: string;
  /** The name as the prompts inflect it ("the assistant of …"). */
  genitive: string;
}

export interface ProjectConfig {
  path: string;
  label?: string;
}

export interface AgentConfig {
  name: string;
  role: string;
  short?: string;
  color: string;
  /** Key in `projects`; filled from `repo` when the agent names a path instead. */
  project: string;
  repo?: string;
  worktree?: boolean;
  instruction?: string;
  /** What the agent is told about its job; defaults to `instruction`. */
  focus: string;
}

export interface ModelChoice {
  model: string;
  effort: string;
}

/** Claude in Chrome for the brain, never for the agents. */
export interface ChromeConfig {
  /** Off by default; see docs/security.md before turning it on. */
  enabled: boolean;
}

export interface LanguageRules {
  /** Recognition fixes: `[regex, replacement]`. */
  fixes: [string, string][];
  /** Pronunciation: `[regex, how to say it]`. */
  say: [string, string][];
  whisperPrompt: string;
}

/** The plain rules are for the language of the config; `pl` and `en` add rules for one language. */
export interface SpeechConfig extends LanguageRules {
  pl?: Partial<LanguageRules>;
  en?: Partial<LanguageRules>;
}

export interface RemoteConfig {
  /** Logins from the `Tailscale-User-Login` header that may come in from outside. */
  allowLogins: string[];
}

export interface PushConfig {
  /** Contact address sent to the push services with every notification: `mailto:…` or `https://…`. */
  contact: string;
}

export interface TerminalConfig {
  /** Off by default; see docs/terminal.md before turning it on. */
  enabled: boolean;
  /** At the Mac's own address: how long one unlock holds, also without typing. */
  localHours: number;
  /** Elsewhere (the phone): the terminal locks after this long without typing. */
  idleMinutes: number;
  /** Elsewhere: the longest time between two uses of the passkey. */
  maxMinutes: number;
  /** How long a shell nobody is connected to keeps running. */
  keepMinutes: number;
}

/** Something the brain may ask the owner to approve. Commands are lists of arguments, started without a shell. */
export interface ApprovalActionConfig {
  name: string;
  dir: string;
  /** Runs only on this branch with nothing uncommitted. */
  branch?: string;
  /** Run at once, without consent: only what changes nothing, e.g. `tofu plan -out={plan}`. */
  prepare?: string[][];
  /** Run in this order after the consent. */
  run: string[][];
  /** Files that must stay as they were when the plan was made, besides the plan itself. */
  pinned?: string[];
}

export interface ApprovalsConfig {
  /** How long a ready plan waits for the owner. */
  waitMinutes: number;
  actions: Record<string, ApprovalActionConfig>;
}

/** The pull requests panel, see docs/pull-requests.md. Uses `gh` signed in as the owner. */
export interface PullRequestsConfig {
  /** On by default; the panel shows only while `gh` is there and signed in. `false` turns it off altogether. */
  enabled: boolean;
  /**
   * `owner/name`, or `host/owner/name` for GitHub Enterprise: only these are read and written. Empty: a search of every
   * repository the account can reach.
   */
  repos: string[];
  /** Minutes between two readings of the lists. */
  poll: number;
  /** Older name of `reviewers.security`; still read when that is not set. */
  reviewer: string | null;
  /** The agents of the two reviews; by default ones whose key, name or role says so, otherwise the brain's model. */
  reviewers: PullRequestReviewersConfig;
  autoReview: AutoReviewConfig;
  publish: PublishStampsConfig;
}

export interface PullRequestReviewersConfig {
  security: string | null;
  quality: string | null;
}

/** Both reviews of every new commit of an open pull request, within limits. */
export interface AutoReviewConfig {
  /** On by default. */
  enabled: boolean;
  /** Reviews (each kind counts) running or waiting at once. */
  maxParallel: number;
  /** Reviews started by themselves in the last 24 hours. */
  maxPerDay: number;
  /** Pull requests not updated for longer are left alone. */
  maxAgeDays: number;
  /** Drafts too. */
  drafts: boolean;
  /** The model of the lighter review of a bot's update of dependencies. */
  lightModel: string;
}

/** Publishing the stamps as a comment. Through the approval window, unless `auto` is on for one of `repos`. */
export interface PublishStampsConfig {
  /** Off by default: publish without the approval window, only own pull requests in `repos`. */
  auto: boolean;
  /** `owner/name`, exactly; nothing else is published by itself. */
  repos: string[];
}

/** When the queue holds back another agent; 0 turns a check off. See docs/queue.md. */
export interface QueueConfig {
  /** Free memory below this share (%), or the system's critical memory pressure. */
  minFreeMemory: number;
  /** The 1-minute load average per processor core above this. */
  maxLoadPerCore: number;
  /** A Claude subscription limit used at least this much (%). */
  maxLimitPercent: number;
}

/** The morning briefing, see docs/configuration.md; the window's settings win over these defaults. */
export interface BriefingConfig {
  enabled: boolean;
  /** `HH:MM` in `timeZone`. */
  time: string;
  days: Weekday[];
  /** An IANA zone such as `Europe/Warsaw`; `null` is the Mac's own. */
  timeZone: string | null;
  /** A briefing missed while the Mac slept still comes this many hours later, never past midnight. */
  catchUpHours: number;
  /** Read its sentence aloud when a window wakes up. */
  aloud: boolean;
}

export interface SentinelConfig {
  /** The language until another one is chosen in the window. */
  language: LanguageCode;
  port: number;
  speechPort: number;
  /** Working directory of the brain (the continuous session). */
  home: string;
  homeLabel: string;
  user: UserConfig;
  projects: Record<string, ProjectConfig>;
  agents: Record<string, AgentConfig>;
  brain: Record<BrainMode, ModelChoice>;
  chrome: ChromeConfig;
  worker: ModelChoice;
  /** Agents at once, 1–10, until a window sets its own number. */
  maxParallel: number;
  queue: QueueConfig;
  voice: string;
  voices: string[];
  pace: number;
  maxSpokenChars: number;
  speech: SpeechConfig;
  personaExtra: string;
  /** Module paths relative to the private folder; `null` loads every `modules/*.mjs`. */
  modules: string[] | null;
  ui: UiConfig;
  /** Extra allowed origins besides the own window, e.g. the Tailscale Serve address. */
  allowedOrigins: string[];
  remote: RemoteConfig;
  push: PushConfig;
  terminal: TerminalConfig;
  /** See docs/approvals.md; takes the keys of the terminal. */
  approvals: ApprovalsConfig;
  pullRequests: PullRequestsConfig;
  briefing: BriefingConfig;
  /** Sections read by modules (e.g. `weather`). */
  [section: string]: unknown;
}
