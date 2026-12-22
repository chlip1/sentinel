// sentinel [start | stop | restart | logs | <private command>] on Windows, started by bin/sentinel.ps1 and .cmd.
// The same steps as bin/sentinel (zsh) on a Mac. `--browser`, also after start and restart, or SENTINEL_WINDOW=browser
// opens the browser even when the desktop app is installed.
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BUILD, ensureBuild } from '../ensure-build.mjs';
import { messages } from '../messages.mjs';
import { isRunning, loadSdk, logFile, waitUntilStopped } from '../server-process.mjs';
import { startAndWait } from '../start-server.mjs';
import { followLog, openWindow, stopServers } from './system.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const text = messages(ROOT);
const args = process.argv.slice(2);
const [command = 'start', ...rest] = args[0] === '--browser' ? ['start', ...args] : args;
const browserOnly = rest[0] === '--browser' || process.env.SENTINEL_WINDOW === 'browser';

/** `<private>/bin/<name>.mjs` runs in Node, `<name>.ps1` in PowerShell. */
function privateCommand(name, url) {
  const file = join(process.env.SENTINEL_PRIVATE || join(ROOT, '..', 'sentinel-private'), 'bin', name);
  const env = { ...process.env, SENTINEL_ROOT: ROOT, SENTINEL_URL: url };
  const run = (program, args) => spawnSync(program, [...args, ...rest], { stdio: 'inherit', env }).status ?? 1;
  if (/^[\w-]+$/.test(name)) {
    if (existsSync(`${file}.mjs`)) return run(process.execPath, [`${file}.mjs`]);
    if (existsSync(`${file}.ps1`))
      return run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', `${file}.ps1`]);
  }
  console.log(`${text.UNKNOWN_COMMAND}: ${name} (start | stop | restart | logs)`);
  return 1;
}

async function main() {
  if (command === 'stop') {
    console.log(stopServers(ROOT) ? text.STOPPED : text.NOT_RUNNING);
    return 0;
  }
  if (command === 'logs') {
    followLog(logFile(ROOT));
    return 0;
  }
  const stopped = command === 'restart' && stopServers(ROOT);
  if (command === 'restart') console.log(stopped ? text.STOPPED : text.NOT_RUNNING);
  if (ensureBuild(ROOT) === BUILD.nothing) return 1;
  const { config } = await loadSdk(ROOT);
  const url = `http://127.0.0.1:${config.port}`;
  if (!['start', 'restart'].includes(command)) return privateCommand(command, url);
  if (stopped) await waitUntilStopped(config);
  if (!(await isRunning(config))) {
    console.log(text.STARTING);
    if (!(await startAndWait(ROOT, config, line => appendFileSync(logFile(ROOT), `${line}\n`)))) {
      console.error(text.START_FAILED);
      return 1;
    }
  }
  openWindow(url, ROOT, browserOnly);
  console.log(`Sentinel: ${url}  (sentinel stop | sentinel logs | sentinel restart)`);
  return 0;
}

process.exitCode = await main();
