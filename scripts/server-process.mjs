// Starting the server as a process of its own and asking whether it runs, for the Node scripts.
import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const TRIES = 60;
const EVERY_MS = 500;

export const entry = root => join(root, 'dist', 'server', 'index.js');

export const logFile = root => join(root, 'data', 'sentinel.log');

/** The built entry for scripts: the configuration and the platform adapter. */
export const loadSdk = root => import(pathToFileURL(join(root, 'dist', 'server', 'sdk.js')).href);

const answers = url =>
  fetch(url, { signal: AbortSignal.timeout(2000) }).then(
    () => true,
    () => false
  );

/** Any answer on the port counts, like in bin/sentinel. */
export const isRunning = ({ port }) => answers(`http://127.0.0.1:${port}/api/todos`);

async function until(check, hopeless = () => false) {
  for (let i = 0; i < TRIES; i++) {
    if (await check()) return true;
    if (hopeless()) return false;
    await sleep(EVERY_MS);
  }
  return false;
}

/** Gives up early when `server`, the process that should answer, has ended. */
export const waitUntilRunning = (config, server = null) =>
  until(
    () => isRunning(config),
    () => server !== null && (server.exitCode !== null || server.signalCode !== null)
  );

/** Also waits for the speech service: a new server would take one that is about to end for its own. */
export const waitUntilStopped = ({ port, speechPort }) =>
  until(async () => !(await isRunning({ port })) && !(await answers(`http://127.0.0.1:${speechPort}/health`)));

/**
 * Starts the server in the background with its output added to data/sentinel.log, and returns the process. It has its own
 * process group, so it outlives this one also when launchd ends everything a job left behind. `SENTINEL_NODE` stays
 * out: a later restart asked for from inside the server would insist on that Node.
 */
export function startServer(root) {
  mkdirSync(join(root, 'data'), { recursive: true });
  const log = openSync(logFile(root), 'a');
  const { SENTINEL_NODE: _, ...env } = process.env;
  const server = spawn(process.execPath, [entry(root)], {
    cwd: root,
    env,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', log, log],
  });
  server.unref();
  closeSync(log);
  return server;
}
