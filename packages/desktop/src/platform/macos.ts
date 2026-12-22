import { join } from 'node:path';

import { app, systemPreferences } from 'electron';

import { loginShellEnv } from './login-shell';
import { run } from './run';
import { touchIdHelper } from './touch-id';
import type { DesktopPlatform } from './types';

/** `ensure-build.sh`: the build failed and there is no earlier version to run. */
const NOTHING_TO_RUN = 1;

export const macos: DesktopPlatform = {
  trayImage: talking => (talking ? 'tray-talking.png' : 'tray.png'),
  serverEnv: () => loginShellEnv(),
  async prepareBuild(root, env, log) {
    const code = await run(join(root, 'scripts', 'ensure-build.sh'), [], root, env, log);
    return code !== NOTHING_TO_RUN && code !== -1;
  },
  askForMicrophone: () => systemPreferences.askForMediaAccess('microphone'),
  touchId: appDir => touchIdHelper(join(appDir.replace(/\.asar$/, '.asar.unpacked'), 'dist', 'native', 'Sentinel')),
  startedAtLogin: () => app.getLoginItemSettings().wasOpenedAtLogin,
  setOpenAtLogin: on => app.setLoginItemSettings({ openAtLogin: on }),
};
