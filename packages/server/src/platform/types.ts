import type { ChildProcess } from 'node:child_process';

import type { AutostartState } from '@shared/protocol';

import type { TerminalHost } from '../terminal/host';

/** A program and the arguments that always come first, for `spawn` without a shell. */
export interface Command {
  file: string;
  args: string[];
}

/** How much memory the system has left; `pressure` is the system's own judgement where it gives one. */
export interface MemoryState {
  pressure: 'normal' | 'warn' | 'critical' | null;
  /** 0–100, or `null` when the system does not say. */
  freePercent: number | null;
}

/** What the server needs from the operating system. One file per system implements it; nothing else may name one. */
export interface Platform {
  /** What the brain is told it runs on. */
  computer: 'mac' | 'other';
  /** A system notification with a sound, shown even when no window is open. */
  notify(title: string, text: string): void;
  /** The Python interpreter of the project's virtual environment, which runs the speech service. */
  python(root: string): string;
  /** How to start Claude Code. */
  claude(): Command;
  /** Claude Code's tools that run shell commands. A rule for one does not cover the others. */
  shellTools: readonly string[];
  /** Prompts may not fit on the command line, so they go through a file or the standard input. */
  shortCommandLine: boolean;
  /** Ends a child process. */
  stop(child: ChildProcess): void;
  /** Ends a process this server did not start itself, e.g. an agent started before a restart. */
  stopPid(pid: number): void;
  /** Whether the process runs and its command line has `marker`, so a reused process number does not count. */
  isAlive(pid: number, marker: string): boolean;
  /** `null` where it cannot be read. */
  memory(): Promise<MemoryState | null>;
  /** `null` where there is no safe place for passkeys yet; the terminal is not available there. */
  terminal: TerminalHost | null;
  /** Whether the server starts at login (`sentinel autostart`); `null` where it cannot yet. Only reads, never changes. */
  autostart(root: string): AutostartState | null;
}
