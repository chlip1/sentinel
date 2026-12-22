import type { JsonStore } from '../src/store/json-store';

/** A JsonStore kept in memory; `files` shows what was saved. */
export function memoryStore(initial: Record<string, unknown> = {}): JsonStore & { files: Record<string, unknown> } {
  const files: Record<string, unknown> = structuredClone(initial);
  return {
    files,
    load: <T>(name: string, fallback: T) => (name in files ? (structuredClone(files[name]) as T) : fallback),
    save: (name: string, value: unknown) => {
      files[name] = structuredClone(value);
    },
  };
}
