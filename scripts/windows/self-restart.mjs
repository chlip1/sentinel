// A restart Sentinel asks for itself on Windows: a detached process, no new window. It builds first and restarts only
// when there is something new to run; a failed build keeps the running server untouched. A new
// server that does not answer ends with a notification. The Mac has bin/self-restart.
import { spawn } from 'node:child_process';
import { appendFileSync, closeSync, mkdirSync, openSync } from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { BUILD, ensureBuild } from '../ensure-build.mjs';
import { messages } from '../messages.mjs';
import { loadSdk, logFile, waitUntilStopped } from '../server-process.mjs';
import { startAndWait } from '../start-server.mjs';
import { stopServers } from './system.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const LOG = logFile(ROOT);
const DELAY_MS = 20_000;
const text = messages(ROOT);

/** The parent ends at once, so ending the server's process tree does not reach the process that restarts it. */
function detach() {
  mkdirSync(dirname(LOG), { recursive: true });
  const log = openSync(LOG, 'a');
  spawn(process.execPath, [fileURLToPath(import.meta.url), '--run'], {
    cwd: ROOT,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', log, log],
  }).unref();
  closeSync(log);
  console.log(text.RESTART_SOON);
}

async function restart() {
  await sleep(DELAY_MS);
  if (ensureBuild(ROOT) !== BUILD.current) {
    const line = 'build failed, Sentinel keeps running the previous version';
    appendFileSync(LOG, `${new Date().toISOString()} [self-restart] ${line}\n`);
    const { platform } = await loadSdk(ROOT);
    platform.notify(text.RESTART_TITLE, text.RESTART_FAILED);
    return;
  }
  const { config, platform } = await loadSdk(ROOT);
  stopServers(ROOT);
  await waitUntilStopped(config);
  if (!(await startAndWait(ROOT, config))) platform.notify(text.RESTART_TITLE, text.START_FAILED);
}

if (process.argv.includes('--run')) await restart();
else detach();
