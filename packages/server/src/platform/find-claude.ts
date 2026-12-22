import { existsSync, readFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';

import type { Command } from './types';

/** What an npm `.cmd` shim starts is the last of these: `"%dp0%\node_modules\…\claude.exe"`, or a script in older versions. */
const SHIM_TARGET = /"%(?:~dp0|dp0%)\\?([^"%]+\.(?:exe|[cm]?js))"/gi;
const NODE_SCRIPT = /^#!.*\bnode\b/;

const read = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : '');

const command = (path: string): Command =>
  /\.exe$/i.test(path) ? { file: path, args: [] } : { file: process.execPath, args: [path] };

/**
 * Claude Code on Windows, by its full path: `claude.exe`, or what the `claude.cmd` of an npm install points to.
 * Node starts a `.cmd` only through a shell, where the prompts would have to be escaped. A Node script named
 * `claude` counts too: the stand-in of the tests is one.
 */
export function findClaude(path = process.env.PATH ?? ''): Command {
  for (const folder of path.split(delimiter).filter(Boolean)) {
    const dir = folder.replace(/^"|"$/g, '');
    if (existsSync(join(dir, 'claude.exe'))) return command(join(dir, 'claude.exe'));
    const target = [...read(join(dir, 'claude.cmd')).matchAll(SHIM_TARGET)].at(-1)?.[1];
    if (target) return command(join(dir, ...target.split('\\')));
    if (NODE_SCRIPT.test(read(join(dir, 'claude')))) return command(join(dir, 'claude'));
  }
  return { file: 'claude', args: [] };
}
