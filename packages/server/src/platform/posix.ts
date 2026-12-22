import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { MemoryState, Platform } from './types';

/** `kill -0`: the process exists (EPERM: it does, but belongs to somebody else). */
export function exists(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** Linux: `MemAvailable` of /proc/meminfo, which counts the cache the system can give back. */
export async function procMemory(): Promise<MemoryState | null> {
  try {
    const info = await readFile('/proc/meminfo', 'utf8');
    const kb = (name: string) => Number(new RegExp(`^${name}:\\s+(\\d+)`, 'm').exec(info)?.[1]);
    const free = (kb('MemAvailable') / kb('MemTotal')) * 100;
    return Number.isFinite(free) ? { pressure: null, freePercent: Math.round(free) } : null;
  } catch {
    return null;
  }
}

/** What macOS shares with other Unix-like systems. */
export const posix: Pick<
  Platform,
  'python' | 'claude' | 'shellTools' | 'shortCommandLine' | 'stop' | 'stopPid' | 'isAlive' | 'memory'
> = {
  python: root => join(root, '.venv', 'bin', 'python'),
  claude: () => ({ file: 'claude', args: [] }),
  shellTools: ['Bash'],
  shortCommandLine: false,
  stop: child => void child.kill('SIGTERM'),
  stopPid(pid) {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {}
  },
  isAlive(pid, marker) {
    if (!exists(pid)) return false;
    try {
      return execFileSync('ps', ['-ww', '-p', String(pid), '-o', 'command='], {
        encoding: 'utf8',
        timeout: 5000,
        stdio: ['ignore', 'pipe', 'ignore'],
      }).includes(marker);
    } catch {
      return false;
    }
  },
  memory: procMemory,
};
