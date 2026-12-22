import { spawn } from 'node:child_process';
import { closeSync, openSync, readSync } from 'node:fs';
import { StringDecoder } from 'node:string_decoder';

import { shellEnv } from '../terminal/shell';

const OWNER_ONLY = 0o600;
const READ_EVERY_MS = 200;
const CHUNK_BYTES = 64 * 1024;
/** How much of the output the window and the memory hold. */
const SHOWN_CHARS = 200_000;

export interface RunningCommand {
  /** The exit code; -1 when it did not start or a signal ended it. */
  done: Promise<number>;
  signal(name: 'SIGINT' | 'SIGKILL'): void;
}

/**
 * Starts a program without a shell and without a terminal, so it cannot ask anything. It writes straight to the log file,
 * not through this process, and has a process group of its own: a restart of Sentinel in the middle of `tofu apply` must
 * not break it off before it saves its state.
 */
export function startCommand([file = '', ...args]: string[], cwd: string, logFile: string): RunningCommand {
  const log = openSync(logFile, 'a', OWNER_ONLY);
  const { TERM: _term, COLORTERM: _color, TERM_PROGRAM: _program, ...env } = shellEnv(process.env);
  try {
    const child = spawn(file, args, { cwd, env, stdio: ['ignore', log, log], detached: true });
    return {
      done: new Promise(resolve => {
        child.on('error', e => {
          console.error(`[approvals] ${file}: ${e.message}`);
          resolve(-1);
        });
        child.on('exit', code => resolve(code ?? -1));
      }),
      signal: name => {
        try {
          if (child.pid) process.kill(-child.pid, name);
        } catch {}
      },
    };
  } finally {
    closeSync(log);
  }
}

const ESC = '\\x1b';
const SEQUENCES = new RegExp(
  `${ESC}\\[[0-?]*[ -/]*[@-~]|${ESC}\\][^\\x07\\x1b]*(?:\\x07|${ESC}\\\\)|${ESC}[@-Z\\\\^_a-z0-9=>]`,
  'g'
);
const UNFINISHED = new RegExp(`(?:\\r|${ESC}[^\\x07\\n]{0,200})$`);
/** Control and invisible characters, and those that turn the direction of the text around. */
const INVISIBLE = /[^\P{C}\n\t]|[\u2028\u2029]/gu;

/** Output fit to be judged by: no colours, no cursor movements that rewrite earlier lines, nothing hidden. */
export const plain = (text: string): string =>
  text.replace(SEQUENCES, '').replace(/\r\n?/g, '\n').replace(INVISIBLE, '');

/** Follows a log file. `text` is its end, already cleaned. */
export class LogTail {
  text = '';
  cut = false;
  private readonly fd: number;
  private readonly timer: NodeJS.Timeout;
  private readonly decoder = new StringDecoder('utf8');
  private readonly buffer = Buffer.alloc(CHUNK_BYTES);
  /** The end of the last chunk that may be the first half of a control sequence. */
  private held = '';

  constructor(
    file: string,
    private readonly added: (text: string) => void
  ) {
    this.fd = openSync(file, 'a+', OWNER_ONLY);
    this.timer = setInterval(() => this.read(), READ_EVERY_MS);
  }

  read(last = false): void {
    let raw = this.held;
    for (let n; (n = readSync(this.fd, this.buffer)) > 0;) raw += this.decoder.write(this.buffer.subarray(0, n));
    this.held = last ? '' : (raw.match(UNFINISHED)?.[0] ?? '');
    const fresh = plain(raw.slice(0, raw.length - this.held.length));
    if (!fresh) return;
    this.text += fresh;
    if (this.text.length > SHOWN_CHARS) {
      this.text = this.text.slice(-SHOWN_CHARS);
      this.cut = true;
    }
    this.added(fresh);
  }

  close(): void {
    clearInterval(this.timer);
    this.read(true);
    closeSync(this.fd);
  }
}
