import { execFile } from 'node:child_process';

import type { TouchIdFailure, TouchIdKey } from '@shared/protocol';

/** Longer than the server waits for the answer. */
const PROMPT_TIMEOUT_MS = 130_000;
const CHECK_TIMEOUT_MS = 5_000;

type Failure = { failure: TouchIdFailure };

/** The key in the Secure Enclave. Every signature shows the system's Touch ID prompt with `reason`. */
export interface TouchIdDevice {
  works(): Promise<boolean>;
  create(message: string, reason: string): Promise<TouchIdKey | Failure>;
  sign(key: string, message: string, reason: string): Promise<{ signature: string } | Failure>;
}

/**
 * Talks to the helper built from `native/touch-id.swift`. The request goes through the standard input, as arguments are
 * visible to every program. An app built without the helper has no Touch ID and unlocks in the browser.
 */
export function touchIdHelper(file: string): TouchIdDevice {
  const ask = <T>(request: object, timeout = PROMPT_TIMEOUT_MS) =>
    new Promise<T | Failure>(resolve => {
      const child = execFile(file, [], { timeout }, (error, out, err) => {
        if (err) console.warn(`[touch-id] ${err.trim()}`);
        try {
          resolve(JSON.parse(out) as T);
        } catch {
          resolve({ failure: (error as NodeJS.ErrnoException | null)?.code === 'ENOENT' ? 'unavailable' : 'failed' });
        }
      });
      child.stdin?.on('error', () => {});
      child.stdin?.end(JSON.stringify(request));
    });
  return {
    works: async () => {
      const answer = await ask<{ works: boolean }>({ action: 'check' }, CHECK_TIMEOUT_MS);
      return 'works' in answer && answer.works;
    },
    create: (message, reason) => ask({ action: 'create', message, reason }),
    sign: (key, message, reason) => ask({ action: 'sign', key, message, reason }),
  };
}
