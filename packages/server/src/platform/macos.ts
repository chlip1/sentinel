import { execFile, spawn } from 'node:child_process';

import { macosAutostart } from './macos-autostart';
import { macosTerminal } from './macos-terminal';
import { posix } from './posix';
import type { MemoryState, Platform } from './types';

const PRESSURE: Record<string, MemoryState['pressure']> = { '1': 'normal', '2': 'warn', '4': 'critical' };

const quoted = (v: string) => JSON.stringify(String(v)).slice(1, -1).replace(/'/g, '’');

export const macos: Platform = {
  ...posix,
  computer: 'mac',
  terminal: macosTerminal,
  autostart: root => macosAutostart(root),
  /** AppleScript through osascript, with the "Glass" sound. */
  notify(title, text) {
    spawn(
      'osascript',
      ['-e', `display notification "${quoted(text)}" with title "${quoted(title)}" sound name "Glass"`],
      { stdio: 'ignore' }
    );
  },
  /** The kernel's memory pressure level (what Activity Monitor draws) and the share of memory it counts as free. */
  memory: () =>
    new Promise(resolve =>
      execFile(
        'sysctl',
        ['-n', 'kern.memorystatus_vm_pressure_level', 'kern.memorystatus_level'],
        { timeout: 5000 },
        (err, out) => {
          if (err) return resolve(null);
          const [level, free] = out.trim().split(/\s+/);
          const percent = Number(free);
          resolve({
            pressure: PRESSURE[level ?? ''] ?? null,
            freePercent: free !== undefined && Number.isFinite(percent) ? percent : null,
          });
        }
      )
    ),
};
