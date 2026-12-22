// Starts the server and waits until it answers, for the `sentinel` and `self-restart` commands: through the login item
// when it is on for this checkout, so launchd is the only one that runs it, otherwise as a process of its own.
//
// Exit codes: 0 = the new server answers, 1 = it does not. `start-server.mjs check` starts nothing: it says whether the
// build and the configuration can be read.
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

import { autostart } from './autostart.mjs';
import { isRunning, loadSdk, startServer, waitUntilRunning } from './server-process.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

const say = line => console.log(`${new Date().toISOString()} [start-server] ${line}`);

/** `false` when the port is taken, the new server ends, or it does not answer in time; `log` gets the reason. */
export async function startAndWait(root, config, log = say) {
  if (await isRunning(config)) {
    log(`something already answers on port ${config.port}, no server was started`);
    return false;
  }
  const login = await autostart('start', { root, home: homedir(), system: process.platform });
  const server = login === 0 ? null : startServer(root);
  if (await waitUntilRunning(config, server)) return true;
  const ended = server && (server.signalCode ?? server.exitCode);
  log(
    ended === null
      ? `the server does not answer on port ${config.port}`
      : `the server ended before it answered (${ended})`
  );
  return false;
}

function isRunDirectly() {
  try {
    return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (isRunDirectly()) {
  const { config } = await loadSdk(ROOT);
  if (process.argv[2] !== 'check') process.exitCode = (await startAndWait(ROOT, config)) ? 0 : 1;
}
