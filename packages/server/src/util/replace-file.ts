import { renameSync } from 'node:fs';

const TRIES = 20;
const WAIT_MS = 25;
const BUSY = ['EPERM', 'EACCES', 'EBUSY'];

/** Renames over an existing file. On Windows an antivirus or the search index may hold the file for a moment. */
export function replaceFile(from: string, to: string, rename = renameSync): void {
  for (let i = 1; ; i++) {
    try {
      return rename(from, to);
    } catch (e) {
      if (i === TRIES || !BUSY.includes((e as NodeJS.ErrnoException).code ?? '')) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, WAIT_MS);
    }
  }
}
