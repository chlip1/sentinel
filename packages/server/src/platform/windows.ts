import { spawn, spawnSync } from 'node:child_process';
import { freemem, totalmem } from 'node:os';
import { join } from 'node:path';

import { findClaude } from './find-claude';
import { exists } from './posix';
import type { Platform } from './types';

const system32 = (...path: string[]) => join(process.env.SystemRoot || 'C:\\Windows', 'System32', ...path);

/** Windows shows a toast only for a registered application; Windows PowerShell is one on every computer. */
const APP_ID = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe';

/** The title and the text come in as variables and go in as text nodes, so nothing in them can run. */
const TOAST = [
  "$ErrorActionPreference = 'Stop'",
  '[void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]',
  '[void][Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]',
  "[xml]$toast = '<toast><visual><binding template=''ToastGeneric''><text/><text/></binding></visual></toast>'",
  "$lines = $toast.GetElementsByTagName('text')",
  '[void]$lines.Item(0).AppendChild($toast.CreateTextNode($env:SENTINEL_NOTICE_TITLE))',
  '[void]$lines.Item(1).AppendChild($toast.CreateTextNode($env:SENTINEL_NOTICE_TEXT))',
  '$xml = New-Object Windows.Data.Xml.Dom.XmlDocument',
  '$xml.LoadXml($toast.OuterXml)',
  '$notice = New-Object Windows.UI.Notifications.ToastNotification $xml',
  `[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('${APP_ID}').Show($notice)`,
].join('; ');

const printable = (text: string) => String(text).replace(/\p{Cc}+/gu, ' ');

/** PowerShell 7 leaves its own module folders in the environment, and Windows PowerShell cannot load from them. */
function powershellEnv(): NodeJS.ProcessEnv {
  const { PSModulePath: _, ...env } = process.env;
  return env;
}

const taskkill = (pid: number) =>
  spawnSync(system32('taskkill.exe'), ['/PID', String(pid), '/T', '/F'], {
    stdio: 'ignore',
    windowsHide: true,
    timeout: 5000,
  }).status;

/** Written without a Windows computer at hand; docs/windows.md says what still needs a try on a real one. */
export const windows: Platform = {
  computer: 'other',
  terminal: null,
  autostart: () => null,
  /** A toast through Windows PowerShell (PowerShell 7 has no access to these classes); the log when it fails. */
  notify(title, text) {
    const child = spawn(
      system32('WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-Command', TOAST],
      {
        stdio: 'ignore',
        windowsHide: true,
        env: { ...powershellEnv(), SENTINEL_NOTICE_TITLE: printable(title), SENTINEL_NOTICE_TEXT: printable(text) },
      }
    );
    const log = () => console.log(`[notification] ${title}: ${text}`);
    child.on('error', log);
    child.on('exit', code => code && log());
  },
  python: root => join(root, '.venv', 'Scripts', 'python.exe'),
  claude: () => findClaude(),
  shellTools: ['Bash', 'PowerShell'],
  shortCommandLine: true,
  /** Windows has no SIGTERM and does not end the children of a process with it, so the whole tree is ended. */
  stop(child) {
    if (!child.pid || child.exitCode !== null) return;
    if (taskkill(child.pid) !== 0) child.kill();
  },
  stopPid: pid => void taskkill(pid),
  /** The command line through CIM; when it cannot be read, a running process counts. */
  isAlive(pid, marker) {
    if (!exists(pid)) return false;
    const { status, stdout } = spawnSync(
      system32('WindowsPowerShell', 'v1.0', 'powershell.exe'),
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`,
      ],
      { encoding: 'utf8', windowsHide: true, timeout: 10_000, env: powershellEnv() }
    );
    return status !== 0 || !stdout.trim() || stdout.includes(marker);
  },
  /** Windows counts the memory it can hand out as free. */
  memory: () => Promise.resolve({ pressure: null, freePercent: Math.round((freemem() / totalmem()) * 100) }),
};
