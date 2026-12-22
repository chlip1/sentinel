// What the login item runs (`sentinel autostart on`): builds when needed, starts the server as its child and keeps it
// running. A server that crashes or stops answering is started again after a growing pause, at most POLICY.maxAttempts
// times in a row, then one notification. A server that ends with code 0 (`sentinel stop`, bin/self-restart) is not
// started again, and this script ends with 0 as well, so launchd leaves it until `sentinel` or the next login.
import { spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { BUILD, ensureBuild } from './ensure-build.mjs';
import { messages } from './messages.mjs';
import { entry, isRunning, loadSdk } from './server-process.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** Read by the server (packages/server/src/health/server-restart.ts), which reports the restart in the work log. */
export const RESTARTED_ENV = 'SENTINEL_RESTARTED';

export const POLICY = {
  firstDelayMs: 2000,
  maxDelayMs: 120_000,
  maxAttempts: 6,
  /** A server that ran this long before failing starts a new count. */
  stableMs: 10 * 60_000,
  checkEveryMs: 30_000,
  /** Unanswered checks in a row before a running server counts as hung. */
  misses: 3,
  /** A new server has this long to answer for the first time. */
  firstAnswerMs: 120_000,
  killAfterMs: 10_000,
};

/** The pause before restart number `attempt` (from 1). */
export const delay = (attempt, policy = POLICY) =>
  Math.min(policy.firstDelayMs * 2 ** (attempt - 1), policy.maxDelayMs);

const describe = end =>
  end.hung ? 'stopped answering' : end.signal ? `ended by ${end.signal}` : `exited with code ${end.code}`;

/** Waits for the child to end; asks it regularly and ends it when it stops answering. */
function watch(child, o, p, stopping) {
  return new Promise(resolve => {
    const born = o.now();
    let answered = false;
    let misses = 0;
    let hung = false;
    const timer = setInterval(async () => {
      if (stopping() || hung) return;
      if (await o.answers()) {
        answered = true;
        misses = 0;
        return;
      }
      if (!answered && o.now() - born < p.firstAnswerMs) return;
      if (++misses < p.misses) return;
      hung = true;
      o.log('the server stopped answering, ending it');
      child.kill('SIGTERM');
      setTimeout(() => {
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      }, p.killAfterMs).unref();
    }, p.checkEveryMs);
    const done = end => {
      clearInterval(timer);
      resolve({ ...end, hung });
    };
    child.once('exit', (code, signal) => done({ code, signal }));
    child.once('error', e => done({ code: null, signal: null, error: e.message }));
  });
}

/**
 * Runs the server until it ends on purpose, this script is stopped, or it keeps failing. Resolves with the exit code
 * for launchd: always 0, since launchd should not start it again on its own; an exception means a bug here, and then
 * launchd's `KeepAlive` starts this script again after `ThrottleInterval`.
 *
 * `o`: `start(env)` → child process, `answers()` → whether a server answers on the port, `notify(text)`, `log(line)`,
 * `onStop(handler)` for SIGTERM, optional `policy`, `now`, `wait(ms, signal)`.
 */
export async function keepRunning(o) {
  const p = { ...POLICY, ...o.policy };
  const now = o.now ?? Date.now;
  const wait = o.wait ?? ((ms, signal) => sleep(ms, undefined, { signal }));
  const ctx = { ...o, now };
  const stop = new AbortController();
  let stopping = false;
  let child = null;
  o.onStop(() => {
    stopping = true;
    stop.abort();
    child?.kill('SIGTERM');
  });
  let attempts = 0;
  let last = null;
  while (!stopping) {
    if (await o.answers()) {
      o.log('a Sentinel already answers on its port, launchd leaves it alone');
      return 0;
    }
    const startedAt = now();
    child = o.start(last ? { [RESTARTED_ENV]: JSON.stringify({ attempt: attempts, ...last }) } : {});
    const end = await watch(child, ctx, p, () => stopping);
    child = null;
    if (stopping || (end.code === 0 && !end.hung)) return 0;
    if (now() - startedAt >= p.stableMs) attempts = 0;
    if (attempts >= p.maxAttempts) {
      o.log(`the server ${describe(end)}; giving up after ${attempts} restarts`);
      o.notify();
      return 0;
    }
    attempts++;
    last = end.hung ? { hung: true } : { code: end.code };
    const ms = delay(attempts, p);
    o.log(`the server ${describe(end)}; starting it again in ${ms / 1000} s (${attempts} of ${p.maxAttempts})`);
    await wait(ms, stop.signal).catch(() => {});
  }
  return 0;
}

async function main() {
  const text = messages(ROOT);
  const log = line => console.log(`${new Date().toISOString()} [keep-running] ${line}`);
  if (ensureBuild(ROOT, log) === BUILD.nothing) {
    log('nothing to run, the build failed and there is no previous one');
    return 0;
  }
  const { config, platform } = await loadSdk(ROOT);
  return keepRunning({
    start: env =>
      spawn(process.execPath, [entry(ROOT)], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...env } }),
    answers: () => isRunning(config),
    notify: () => platform.notify(text.SUPERVISOR_TITLE, text.SUPERVISOR_GAVE_UP),
    log,
    onStop: handler => {
      process.once('SIGTERM', handler);
      process.once('SIGINT', handler);
    },
  });
}

function isRunDirectly() {
  try {
    return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (isRunDirectly()) process.exitCode = await main();
