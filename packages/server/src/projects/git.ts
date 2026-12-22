import { execFile } from 'node:child_process';

/** Runs git in `cwd`; resolves to trimmed stdout, or "" on any error. */
export const git = (cwd: string, args: string[]): Promise<string> =>
  new Promise(resolve =>
    execFile('git', ['-C', cwd, ...args], { timeout: 8000, windowsHide: true }, (err, out) =>
      resolve(err ? '' : out.trim())
    )
  );
