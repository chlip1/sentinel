import { join } from 'node:path';

import { generic } from './generic';
import { run } from './run';
import type { DesktopPlatform } from './types';

/** `ensure-build.mjs`: the build failed and there is no earlier version to run. */
const NOTHING_TO_RUN = 1;

/** Written without a Windows computer at hand; docs/windows.md says what still needs a try on a real one. */
export const windows: DesktopPlatform = {
  ...generic,
  async prepareBuild(root, env, log) {
    const code = await run('node', [join(root, 'scripts', 'ensure-build.mjs')], root, env, log);
    return code !== NOTHING_TO_RUN && code !== -1;
  },
};
