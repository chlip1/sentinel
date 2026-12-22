export type ApprovalState =
  /** The commands that need no consent are running, e.g. `tofu plan`. */
  | 'preparing'
  /** The result is on the screen and nothing more runs without the owner's key. */
  | 'waiting'
  | 'running'
  | 'done'
  | 'failed'
  | 'declined'
  | 'expired'
  | 'stopped'
  /** The server ended in the middle. */
  | 'interrupted';

export interface ApprovalStep {
  /** `run`: only after the owner agreed. */
  phase: 'prepare' | 'run';
  /** Exactly what is started, quoted like in a shell. */
  command: string;
  state: 'pending' | 'running' | 'done' | 'failed';
}

/** The state of the git repository the commands run in. */
export interface ApprovalCode {
  /** Empty for a detached HEAD. */
  branch: string;
  commit: string;
  subject: string;
  /** Files changed or added and not committed. */
  changed: number;
}

/** What an action sends somewhere, shown exactly as it goes out, e.g. the text of a comment on a pull request. */
export interface ApprovalContent {
  /** Where it goes, e.g. `owner/name #12 · 1a2b3c4d`. */
  target: string;
  /** What kind of thing it is, e.g. “comment”. */
  label: string;
  /** Byte for byte what is sent; may be empty, e.g. a merge. */
  text: string;
}

/** An action that somebody asked for: from the owner's configuration, or a fixed template of the core (pull requests). */
export interface Approval {
  id: string;
  action: string;
  name: string;
  dir: string;
  /** `null` for commands that send nothing of their own; part of what the owner signs. */
  content: ApprovalContent | null;
  /** `null` outside git, where a change of the code between the plan and the consent cannot be noticed. */
  code: ApprovalCode | null;
  steps: ApprovalStep[];
  state: ApprovalState;
  /** Why it did not go through. */
  error: string | null;
  /** This exact set of commands has not been approved before. */
  firstTime: boolean;
  /** What the owner agrees to: commands, folder, code and the plan. `null` before the plan is ready. */
  digest: string | null;
  requested: number;
  expires: number | null;
  ended: number | null;
  /** The output of all commands so far, without control characters. */
  output: string;
  /** The beginning of `output` did not fit; the whole of it is in `logFile`. */
  cut: boolean;
  logFile: string;
}

/** Which request the window shows; the server refuses when it has changed since. */
export interface ApprovalStart {
  digest: string;
}

/** POST /api/approvals: the key of the action and nothing else. */
export interface ApprovalRequest {
  action: string;
}
