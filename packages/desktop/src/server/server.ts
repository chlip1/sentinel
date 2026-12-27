import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { desktopText } from '@shared/locales';

import type { DesktopPlatform } from '../platform/types';

const PROBE_MS = 2000;
const START_TRIES = 60;
const RETRY_MS = 500;

export type Occupant = 'sentinel' | 'other' | 'nobody';

/** Who answers on the port. Only Sentinel's `/api/meta` names agents and module tools. */
export async function whoAnswers(origin: string): Promise<Occupant> {
  let response: Response;
  try {
    response = await fetch(`${origin}/api/meta`, { signal: AbortSignal.timeout(PROBE_MS), redirect: 'error' });
  } catch (e) {
    return (e as Error).name === 'TimeoutError' ? 'other' : 'nobody';
  }
  try {
    const meta = (await response.json()) as { agents?: unknown; tools?: unknown } | null;
    return meta?.agents && Array.isArray(meta.tools) ? 'sentinel' : 'other';
  } catch {
    return 'other';
  }
}

interface ServerSetup {
  origin: string;
  port: number;
  data: string;
  log: string;
}

/** The port and the data folder, from the server's own configuration (`dist/server/sdk.js`). */
export async function readSetup(root: string): Promise<ServerSetup | null> {
  const sdk = join(root, 'dist', 'server', 'sdk.js');
  if (!existsSync(sdk)) return null;
  const { config, DATA } = (await import(/* @vite-ignore */ `${pathToFileURL(sdk).href}?t=${Date.now()}`)) as {
    config: { port: number };
    DATA: string;
  };
  return { port: config.port, origin: `http://127.0.0.1:${config.port}`, data: DATA, log: join(DATA, 'sentinel.log') };
}

export type ServerPlatform = Pick<DesktopPlatform, 'serverEnv' | 'prepareBuild'>;

/**
 * Resolves to the origin of a running Sentinel, starting one when nobody answers. The server is a process of its
 * own, exactly like the one `bin/sentinel` starts: it outlives the app, and `sentinel stop` ends it. A running one is
 * never rebuilt, restarted or stopped from here.
 */
export async function ensureServer(
  root: string,
  platform: ServerPlatform,
  onStarting: () => void = () => {}
): Promise<string> {
  const before = await readSetup(root);
  if (before && (await answered(before))) return before.origin;

  onStarting();
  const env = await platform.serverEnv();
  const logFile = before?.log ?? join(root, 'data', 'sentinel.log');
  mkdirSync(join(logFile, '..'), { recursive: true });
  const log = openSync(logFile, 'a');
  try {
    if (!(await platform.prepareBuild(root, env, log))) throw new Error(desktopText.status.buildFailed(logFile));
    const setup = await readSetup(root);
    if (!setup) throw new Error(desktopText.status.buildFailed(logFile));
    if (await answered(setup)) return setup.origin;

    let exited = false;
    const server = spawn('node', [join(root, 'dist', 'server', 'index.js')], {
      cwd: root,
      env,
      detached: true,
      windowsHide: true,
      stdio: ['ignore', log, log],
    });
    server.on('error', () => (exited = true));
    server.on('exit', () => (exited = true));
    server.unref();
    for (let i = 0; i < START_TRIES && !exited; i++) {
      await new Promise(r => setTimeout(r, RETRY_MS));
      if ((await whoAnswers(setup.origin)) === 'sentinel') return setup.origin;
    }
    throw new Error(desktopText.status.startFailed(logFile));
  } finally {
    closeSync(log);
  }
}

/** `true` for a running Sentinel, `false` for a free port; another program on the port is an error. */
async function answered(setup: ServerSetup): Promise<boolean> {
  const who = await whoAnswers(setup.origin);
  if (who === 'other') throw new Error(desktopText.status.portTaken(setup.port));
  return who === 'sentinel';
}
