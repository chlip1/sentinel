import type { Readable } from 'node:stream';

/** Calls `onLine` for every non-empty line of a newline-delimited stream (Claude Code's stream-json). */
export function onLines(stream: Readable, onLine: (line: string) => void): void {
  let buf = '';
  stream.on('data', (d: Buffer | string) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (line.trim()) onLine(line);
    }
  });
}

/** Keeps the last `max` characters of a stream, e.g. stderr for an error message. */
export function tail(stream: Readable, max: number): () => string {
  let text = '';
  stream.on('data', (d: Buffer | string) => {
    text = (text + d).slice(-max);
  });
  return () => text;
}
