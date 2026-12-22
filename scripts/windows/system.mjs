// What the `sentinel` command needs from Windows: finding and ending the server, opening the window, showing the log.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { entry } from '../server-process.mjs';

const system32 = (...path) => join(process.env.SystemRoot || 'C:\\Windows', 'System32', ...path);

/** Values come in as variables, never inside the command. PowerShell 7's module folders would break this one. */
function powershell(command, variables, options) {
  const { PSModulePath: _, ...env } = process.env;
  return execFileSync(
    system32('WindowsPowerShell', 'v1.0', 'powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-Command', command],
    { env: { ...env, ...variables }, encoding: 'utf8', windowsHide: true, ...options }
  );
}

const FIND = [
  "Get-CimInstance Win32_Process -Filter 'Name=''node.exe'''",
  "Where-Object { $_.CommandLine -and $_.CommandLine.ToLower().Replace('/', '\\').Contains($env:SENTINEL_ENTRY) }",
  'ForEach-Object { $_.ProcessId }',
].join(' | ');

/** The servers running from this checkout, by their command line; another checkout has another path. */
export const findServers = root =>
  powershell(FIND, { SENTINEL_ENTRY: entry(root).toLowerCase() })
    .split(/\s+/)
    .filter(id => /^\d+$/.test(id));

/** Ends the servers of this checkout with everything they started; `false` when none ran. */
export function stopServers(root) {
  const ids = findServers(root);
  for (const id of ids)
    spawnSync(system32('taskkill.exe'), ['/PID', id, '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  return ids.length > 0;
}

const BROWSERS = [
  ['Google', 'Chrome', 'Application', 'chrome.exe'],
  ['Microsoft', 'Edge', 'Application', 'msedge.exe'],
];

/** Chrome, or Edge, which every Windows has: both open a page without the browser bars. */
export function findBrowser(env = process.env) {
  const folders = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean);
  return BROWSERS.flatMap(path => folders.map(folder => join(folder, ...path))).find(existsSync);
}

export function openWindow(url) {
  const browser = findBrowser();
  const [file, args] = browser ? [browser, [`--app=${url}`, '--window-size=1512,945']] : ['explorer.exe', [url]];
  spawn(file, args, { detached: true, stdio: 'ignore' })
    .on('error', () => {})
    .unref();
}

const FOLLOW = [
  '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
  'Get-Content -LiteralPath $env:SENTINEL_LOG -Encoding UTF8 -Tail 20 -Wait',
].join('; ');

export function followLog(log) {
  try {
    powershell(FOLLOW, { SENTINEL_LOG: log }, { stdio: 'inherit' });
  } catch {}
}
