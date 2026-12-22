import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import type { AutostartState } from '@shared/protocol';

/** The launchd label of the login item `sentinel autostart on` installs; scripts/platform/macos-launchd.mjs has it too. */
export const LAUNCH_AGENT_LABEL = 'local.sentinel.server';

/** The value of `SENTINEL_SUPERVISOR` in the environment of a server the login item started. */
export const LAUNCHD_SUPERVISOR = 'launchd';

export const launchAgentPath = (home: string): string =>
  join(home, 'Library', 'LaunchAgents', `${LAUNCH_AGENT_LABEL}.plist`);

const xml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Reads the login item's file only, without asking launchd: whether it is installed for this checkout (it runs this
 * checkout's scripts/keep-running.mjs), and whether it started this server.
 */
export function macosAutostart(root: string, env: NodeJS.ProcessEnv = process.env, home = homedir()): AutostartState {
  let plist: string;
  try {
    plist = readFileSync(launchAgentPath(home), 'utf8');
  } catch {
    return { enabled: false, supervised: false };
  }
  const enabled = plist.includes(`<string>${xml(join(root, 'scripts', 'keep-running.mjs'))}</string>`);
  return { enabled, supervised: enabled && env.SENTINEL_SUPERVISOR === LAUNCHD_SUPERVISOR };
}
