import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { DATA } from '../config';
import { replaceFile } from '../util/replace-file';

export interface JsonStore {
  load<T>(name: string, fallback: T): T;
  /** `mode`: file permissions, for secrets. */
  save(name: string, value: unknown, mode?: number): void;
}

/** JSON files in one folder; writes go through a temporary file and a rename, so a crash never leaves half a file. */
export function createStore(dir: string): JsonStore {
  return {
    load<T>(name: string, fallback: T): T {
      const path = join(dir, name);
      if (!existsSync(path)) return fallback;
      try {
        return JSON.parse(readFileSync(path, 'utf8')) as T;
      } catch {
        return fallback;
      }
    },
    save(name: string, value: unknown, mode?: number) {
      const path = join(dir, name);
      writeFileSync(path + '.tmp', JSON.stringify(value, null, 2) + '\n', { mode });
      replaceFile(path + '.tmp', path);
    },
  };
}

const dataStore = createStore(DATA);

export const load = dataStore.load;
export const save = dataStore.save;

export const newId = (): string => Math.random().toString(36).slice(2, 8);
