import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/** Written into the packed app by `scripts/pack.mjs`: the Sentinel folder it was built from. */
export const ROOT_FILE = 'sentinel-root.json';

const isRoot = (dir: string) => existsSync(join(dir, 'bin', 'sentinel'));

const packedRoot = (appDir: string): string | null => {
  try {
    return (JSON.parse(readFileSync(join(appDir, ROOT_FILE), 'utf8')) as { root?: string }).root ?? null;
  } catch {
    return null;
  }
};

/** The Sentinel folder: `SENTINEL_ROOT`, the one the app was packed from, or the repo the app runs in. */
export function findSentinel(appDir: string, env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.SENTINEL_ROOT) return isRoot(resolve(env.SENTINEL_ROOT)) ? resolve(env.SENTINEL_ROOT) : null;
  const packed = packedRoot(appDir);
  if (packed) return isRoot(packed) ? packed : null;
  for (let dir = appDir; dir !== dirname(dir); dir = dirname(dir)) if (isRoot(dir)) return dir;
  return null;
}
