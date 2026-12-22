import { lstatSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';

const ROOT_USER = 0;
const WRITABLE_BY_OTHERS = 0o022;

type Stat = Pick<ReturnType<typeof lstatSync> & object, 'uid' | 'mode' | 'isSymbolicLink' | 'isFile'>;

/** Why the file could have been written by somebody other than root: it, or any folder above it; `null` when it is safe. */
export function whyUnprotected(file: string, stat: (path: string) => Stat = lstatSync): string | null {
  if (!stat(file).isFile()) return `${file} is not a plain file`;
  for (let path = file; ; path = dirname(path)) {
    const s = stat(path);
    if (s.isSymbolicLink()) return `${path} is a link`;
    if (Number(s.uid) !== ROOT_USER) return `${path} does not belong to root`;
    if (Number(s.mode) & WRITABLE_BY_OTHERS) return `${path} can be written by others`;
    if (path === dirname(path)) return null;
  }
}

/** The content of a file only root can change; `null` when there is none. Throws when somebody else could change it. */
export function readProtected(file: string): string | null {
  try {
    lstatSync(file);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
  const why = whyUnprotected(file);
  if (why) throw new Error(why);
  return readFileSync(file, 'utf8');
}
