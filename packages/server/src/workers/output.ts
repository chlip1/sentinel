import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { StringDecoder } from 'node:string_decoder';

const READ_EVERY_MS = 250;

/**
 * Follows an agent's output file and calls `onLine` for every complete line. The agent writes into the file, not into
 * a pipe of this server, so it keeps working while the server restarts, and the new server reads the same file.
 */
export class OutputFollower {
  private offset = 0;
  private rest = '';
  private readonly decoder = new StringDecoder('utf8');
  private readonly timer: NodeJS.Timeout;

  constructor(
    private readonly path: string,
    private readonly onLine: (line: string) => void,
    every = READ_EVERY_MS
  ) {
    this.timer = setInterval(() => this.read(), every);
    this.timer.unref();
  }

  /** Reads what was added since the last time. */
  read(): void {
    let fd: number;
    try {
      fd = openSync(this.path, 'r');
    } catch {
      return;
    }
    try {
      const size = fstatSync(fd).size;
      if (size <= this.offset) return;
      const buf = Buffer.alloc(size - this.offset);
      const n = readSync(fd, buf, 0, buf.length, this.offset);
      this.offset += n;
      this.rest += this.decoder.write(buf.subarray(0, n));
    } finally {
      closeSync(fd);
    }
    let i;
    while ((i = this.rest.indexOf('\n')) >= 0) {
      const line = this.rest.slice(0, i);
      this.rest = this.rest.slice(i + 1);
      if (line.trim()) this.onLine(line);
    }
  }

  /** Stops reading, leaving the rest unread (the server is going down; the next one reads the file again). */
  stop(): void {
    clearInterval(this.timer);
  }

  /** Reads the rest, including a last line without a newline, and stops. */
  close(): void {
    this.stop();
    this.read();
    const last = this.rest + this.decoder.end();
    this.rest = '';
    if (last.trim()) this.onLine(last);
  }
}

/** The last `max` bytes of a file as text, e.g. an agent's stderr for an error message; empty when there is none. */
export function readTail(path: string, max: number): string {
  let fd: number;
  try {
    fd = openSync(path, 'r');
  } catch {
    return '';
  }
  try {
    const size = fstatSync(fd).size;
    const len = Math.min(size, max);
    const buf = Buffer.alloc(len);
    readSync(fd, buf, 0, len, size - len);
    return buf.toString('utf8');
  } finally {
    closeSync(fd);
  }
}
