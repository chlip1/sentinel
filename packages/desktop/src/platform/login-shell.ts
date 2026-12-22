import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';

import type { Env } from './types';

const MARK = '__SENTINEL_ENV__';
const TIMEOUT_MS = 8000;

/** Reads `env -0` printed between two marks, so whatever a profile prints around it does not matter. */
export function parseEnv(output: string): Env | null {
  const [, block] = output.split(MARK);
  if (!block) return null;
  const pairs = block.split('\0').flatMap(line => {
    const at = line.indexOf('=');
    return at > 0 ? [[line.slice(0, at), line.slice(at + 1)] as const] : [];
  });
  return pairs.length ? Object.fromEntries(pairs) : null;
}

/** Usual install folders, for when the shell cannot be asked. */
export const withUsualFolders = (env: Env): Env => ({
  ...env,
  PATH: [env.PATH, '/opt/homebrew/bin', '/usr/local/bin', join(homedir(), '.local', 'bin')]
    .filter(Boolean)
    .join(delimiter),
});

/**
 * The environment of the user's login shell. An app opened from the Finder or at login gets a bare PATH without
 * `node` and `claude`; one started from a terminal already has the right one.
 */
export function loginShellEnv(env: Env = process.env): Promise<Env> {
  if (env.TERM) return Promise.resolve(env);
  const script = `printf ${MARK}; /usr/bin/env -0; printf ${MARK}`;
  return new Promise(resolve => {
    const child = execFile(
      env.SHELL || '/bin/zsh',
      ['-ilc', script],
      { env, timeout: TIMEOUT_MS, maxBuffer: 4_000_000 },
      (_error, stdout) => {
        const found = parseEnv(stdout);
        resolve(found ? { ...env, ...found } : withUsualFolders(env));
      }
    );
    child.stdin?.end();
  });
}
