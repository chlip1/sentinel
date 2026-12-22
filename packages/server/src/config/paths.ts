import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Walks up from this file to the folder holding `bin/sentinel`, so the same code works from `src/` and `dist/`. */
export function findRoot(start: string): string {
  for (let dir = start; dir !== dirname(dir); dir = dirname(dir))
    if (existsSync(join(dir, 'bin', 'sentinel'))) return dir;
  throw new Error(`Sentinel root not found above ${start}`);
}

export const ROOT = findRoot(dirname(fileURLToPath(import.meta.url)));

/** Local state: conversation, tasks, reminders, settings, logs. `SENTINEL_DATA` points elsewhere (tests). */
export const DATA = resolve(process.env.SENTINEL_DATA || join(ROOT, 'data'));
mkdirSync(DATA, { recursive: true });

/** Where test instances send phone notifications instead of the real push services. */
export const PUSH_RELAY: string | null = process.env.SENTINEL_PUSH_RELAY || null;

const privateCandidate = resolve(process.env.SENTINEL_PRIVATE || join(ROOT, '..', 'sentinel-private'));

/** Optional private folder with config and modules; the core runs without it. */
export const PRIVATE: string | null = existsSync(privateCandidate) ? privateCandidate : null;
