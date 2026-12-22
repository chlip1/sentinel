import { spawn } from 'node:child_process';

import type { Env } from './types';

/** Runs a command to its end and resolves to its exit code, or -1 when it could not start. */
export const run = (command: string, args: string[], cwd: string, env: Env, log: number): Promise<number> =>
  new Promise(resolve => {
    const proc = spawn(command, args, { cwd, env, stdio: ['ignore', log, log], windowsHide: true });
    proc.on('error', () => resolve(-1));
    proc.on('exit', code => resolve(code ?? -1));
  });
