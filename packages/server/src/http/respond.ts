import type { IncomingMessage, ServerResponse } from 'node:http';

/** Text as text/plain, anything else as indented JSON. */
export function send(res: ServerResponse, code: number, data: unknown): void {
  res.writeHead(code, { 'content-type': typeof data === 'string' ? 'text/plain; charset=utf-8' : 'application/json' });
  res.end(typeof data === 'string' ? data : JSON.stringify(data, null, 1));
}

/** The request body as JSON (`{}` when empty); rejects on invalid JSON. */
export function readJson<T = Record<string, unknown>>(req: IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString();
      try {
        resolve((raw ? JSON.parse(raw) : {}) as T);
      } catch (e) {
        reject(e as Error);
      }
    });
  });
}
