import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { app } from 'electron';

import { run } from './run';
import type { DesktopPlatform } from './types';

const HIDDEN = '--hidden';

/** Linux, and most of what Windows needs. Not tried on those systems yet (docs/platforms.md). */
export const generic: DesktopPlatform = {
  trayImage: talking => (talking ? 'tray-talking@2x.png' : 'tray@2x.png'),
  serverEnv: () => Promise.resolve(process.env),
  async prepareBuild(root, env, log) {
    if (existsSync(join(root, 'dist', 'server', 'index.js'))) return true;
    return (await run('node', [join(root, 'scripts', 'build.mjs')], root, env, log)) === 0;
  },
  askForMicrophone: () => Promise.resolve(true),
  touchId: () => null,
  startedAtLogin: () => process.argv.includes(HIDDEN),
  setOpenAtLogin: on => app.setLoginItemSettings({ openAtLogin: on, args: [HIDDEN] }),
};
