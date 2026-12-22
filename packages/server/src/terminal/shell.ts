import { chmodSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import type { IPty } from 'node-pty';

import type { Command } from '../platform/types';

/** How much output a window that connects again gets. */
const REPLAY_CHARS = 200_000;
/** Set by Sentinel and by a Claude Code session it was started from; a `claude` in the terminal must not see them. */
const INTERNAL = /^(SENTINEL|CLAUDECODE$|CLAUDE_CODE_|npm_)/;

export interface Size {
  cols: number;
  rows: number;
}

export interface ShellHooks {
  output(data: string): void;
  exit(code: number): void;
}

/** What the server uses of a shell; tests bring their own. */
export interface Shell {
  write(data: string): void;
  resize(size: Size): void;
  /** Stops and resumes reading, when the window is slower than the shell. */
  pause(): void;
  resume(): void;
  kill(): void;
  /** Recent output. */
  replay(): string;
}

export type StartShell = (size: Size, hooks: ShellHooks) => Promise<Shell>;

export const shellEnv = (env: NodeJS.ProcessEnv): Record<string, string> => ({
  ...Object.fromEntries(
    Object.entries(env).filter((e): e is [string, string] => e[1] !== undefined && !INTERNAL.test(e[0]))
  ),
  LANG: env.LANG || 'en_US.UTF-8',
  TERM: 'xterm-256color',
  COLORTERM: 'truecolor',
  TERM_PROGRAM: 'Sentinel',
});

/** node-pty 1.1 comes with a helper program that npm unpacks without the right to run it. */
function allowHelper() {
  const root = dirname(createRequire(import.meta.url).resolve('node-pty/package.json'));
  const helper = join(root, 'prebuilds', `${process.platform}-${process.arch}`, 'spawn-helper');
  if (existsSync(helper)) chmodSync(helper, 0o755);
}

/** Starts the login shell on a real pseudoterminal. node-pty is native code, so it is loaded only when needed. */
export const ptyShell =
  (command: () => Command, cwd: string): StartShell =>
  async (size, hooks) => {
    allowHelper();
    const { spawn } = await import('node-pty');
    const { file, args } = command();
    const pty: IPty = spawn(file, args, { ...size, cwd, name: 'xterm-256color', env: shellEnv(process.env) });
    let recent = '';
    pty.onData(data => {
      recent = (recent + data).slice(-REPLAY_CHARS);
      hooks.output(data);
    });
    pty.onExit(({ exitCode }) => hooks.exit(exitCode));
    return {
      write: data => pty.write(data),
      resize: ({ cols, rows }) => pty.resize(cols, rows),
      pause: () => pty.pause(),
      resume: () => pty.resume(),
      kill: () => pty.kill(),
      replay: () => recent,
    };
  };
