// sentinel autostart on | off | status: Sentinel starting by itself after the owner logs in, through the adapter of
// this system (scripts/platform/macos-launchd.mjs on a Mac). `start` is for bin/sentinel and bin/self-restart: it
// starts the login item now and exits with 0, or with 3 when there is none for this checkout.
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

import { messages } from './messages.mjs';
import { isRunning, loadSdk, startServer, waitUntilStopped } from './server-process.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const NOT_INSTALLED = 3;

/** The adapter of the system, or `null` where Sentinel cannot start at login yet (see docs/platforms.md). */
export const adapterFor = system => (system === 'darwin' ? import('./platform/macos-launchd.mjs') : null);

/** The server's configuration, when there is a build to read it from. */
async function config(root) {
  try {
    return (await loadSdk(root)).config;
  } catch {
    return null;
  }
}

/**
 * Runs one command; `o` holds `root`, `home`, `env`, `node`, `system` and `print`, so tests can use a temporary home
 * and a stand-in for launchctl. `node` is the one from the PATH (`SENTINEL_NODE` from bin/sentinel), so a link that
 * survives updates, like Homebrew's, goes into the file rather than the versioned path it points to.
 */
export async function autostart(command, o) {
  const text = messages(o.root);
  const adapter = await adapterFor(o.system);
  if (!['on', 'off', 'status', 'start'].includes(command)) {
    o.print(text.AUTOSTART_USAGE);
    return 1;
  }
  if (!adapter) {
    if (command === 'start') return NOT_INSTALLED;
    o.print(text.AUTOSTART_UNSUPPORTED);
    return command === 'status' ? 0 : 1;
  }
  if (command === 'start') return adapter.startNow(o.root, o.home) ? 0 : NOT_INSTALLED;

  if (command === 'on') {
    const r = adapter.install({ root: o.root, node: o.node, env: o.env, home: o.home });
    if (!r.ok) {
      o.print(`${text.AUTOSTART_FAILED} ${r.error}`);
      return 1;
    }
    o.print(`${text.AUTOSTART_ON} ${adapter.plistPath(o.home)}`);
    const c = await config(o.root);
    if (c && (await isRunning(c)) && adapter.status(o.root, o.home).pid === null) o.print(text.AUTOSTART_MANUAL);
    return 0;
  }

  if (command === 'off') {
    const r = adapter.uninstall(o.home);
    if (!r.removed) {
      o.print(text.AUTOSTART_ALREADY_OFF);
      return 0;
    }
    const c = r.stopped && (await config(o.root));
    if (c) {
      await waitUntilStopped(c);
      startServer(o.root);
      o.print(text.AUTOSTART_OFF_KEPT);
    } else o.print(text.AUTOSTART_OFF);
    return 0;
  }

  const s = adapter.status(o.root, o.home);
  if (!s.installed) {
    o.print(text.AUTOSTART_STATUS_OFF);
    return 0;
  }
  if (!s.forThis) {
    o.print(`${text.AUTOSTART_OTHER_CHECKOUT} ${s.root}`);
    return 0;
  }
  o.print(`${text.AUTOSTART_STATUS_ON} ${s.file}`);
  o.print(
    s.pid ? `${text.AUTOSTART_SUPERVISING} ${s.pid}` : s.loaded ? text.AUTOSTART_IDLE : text.AUTOSTART_NOT_LOADED
  );
  if (!s.nodeExists) o.print(text.AUTOSTART_NODE_MISSING);
  return 0;
}

function isRunDirectly() {
  try {
    return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (isRunDirectly()) {
  process.exitCode = await autostart(process.argv[2], {
    root: ROOT,
    home: homedir(),
    env: process.env,
    node: process.env.SENTINEL_NODE || process.execPath,
    system: process.platform,
    print: console.log,
  });
}
