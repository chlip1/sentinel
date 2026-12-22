// Start at login on macOS: one LaunchAgent of the user (~/Library/LaunchAgents), no root, nothing else in the system
// changes. launchd runs scripts/keep-running.mjs after the login and again when it fails; that script keeps the
// server running. Used by scripts/autostart.mjs; another system needs the same exports.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';

/** The same label is in packages/server/src/platform/macos-autostart.ts, which reads the file for the window. */
export const LABEL = 'local.sentinel.server';
/** launchd waits this long before starting a job that ended with an error again. */
export const THROTTLE_SECONDS = 30;
/** And this long after SIGTERM before SIGKILL, so the server can end the brain and the speech service. */
export const EXIT_TIMEOUT_SECONDS = 30;
/** Variables the job gets when they are set where `sentinel autostart on` runs. */
const PASSED = ['LANG', 'LC_ALL', 'SENTINEL_PRIVATE', 'SENTINEL_DATA'];
const SYSTEM_PATH = ['/usr/bin', '/bin', '/usr/sbin', '/sbin'];

/** Tests point this at a stand-in; nothing else should. */
const launchctl = () => process.env.SENTINEL_LAUNCHCTL || '/bin/launchctl';

export const plistPath = (home = homedir()) => join(home, 'Library', 'LaunchAgents', `${LABEL}.plist`);
export const runnerPath = root => join(resolve(root), 'scripts', 'keep-running.mjs');
const domain = () => `gui/${process.getuid()}`;
const service = () => `${domain()}/${LABEL}`;

const xml = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unxml = text => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/**
 * launchd starts jobs with a bare PATH, so the job gets the one of the shell that turned it on, with the folder of
 * this Node first: the server needs `node`, `npm` and `claude` from it.
 */
export function launchEnvironment(env, node) {
  const path = [dirname(node), ...(env.PATH || '').split(delimiter), ...SYSTEM_PATH].filter(Boolean);
  const vars = { PATH: [...new Set(path)].join(delimiter), SENTINEL_SUPERVISOR: 'launchd' };
  for (const name of PASSED) if (env[name]) vars[name] = env[name];
  return vars;
}

/** The property list of the job: the checkout, the Node that runs it and the environment are written in. */
export function buildPlist({ root, node, env }) {
  const dir = resolve(root);
  const log = join(dir, 'data', 'sentinel.log');
  const vars = Object.entries(launchEnvironment(env, node))
    .map(([key, value]) => `    <key>${xml(key)}</key>\n    <string>${xml(value)}</string>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${xml(node)}</string>
    <string>${xml(runnerPath(dir))}</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${xml(dir)}</string>
  <key>EnvironmentVariables</key>
  <dict>
${vars}
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
  <key>ThrottleInterval</key>
  <integer>${THROTTLE_SECONDS}</integer>
  <key>ExitTimeOut</key>
  <integer>${EXIT_TIMEOUT_SECONDS}</integer>
  <key>LimitLoadToSessionType</key>
  <string>Aqua</string>
  <key>ProcessType</key>
  <string>Interactive</string>
  <key>StandardOutPath</key>
  <string>${xml(log)}</string>
  <key>StandardErrorPath</key>
  <string>${xml(log)}</string>
</dict>
</plist>
`;
}

function run(args) {
  const r = spawnSync(launchctl(), args, { encoding: 'utf8' });
  return { ok: r.status === 0, out: `${r.stdout || ''}${r.stderr || ''}`.trim() || String(r.error?.message || '') };
}

/** Whether launchd has the job, and the pid of the script it runs when it runs. */
function loaded() {
  const r = run(['print', service()]);
  if (!r.ok) return { loaded: false, pid: null };
  const pid = Number(r.out.match(/^\s*pid = (\d+)/m)?.[1]);
  return { loaded: true, pid: pid || null };
}

/** What is installed, for which checkout, and what launchd does with it. Changes nothing. */
export function status(root, home = homedir()) {
  const file = plistPath(home);
  if (!existsSync(file)) return { installed: false, file, ...loaded() };
  const text = readFileSync(file, 'utf8');
  const args = [
    ...(text.match(/<key>ProgramArguments<\/key>\s*<array>([\s\S]*?)<\/array>/)?.[1] ?? '').matchAll(
      /<string>([^<]*)<\/string>/g
    ),
  ].map(m => unxml(m[1]));
  const [node = '', runner = ''] = args;
  return {
    installed: true,
    file,
    forThis: runner === runnerPath(root),
    root: runner ? dirname(dirname(runner)) : null,
    node,
    nodeExists: !!node && existsSync(node),
    ...loaded(),
  };
}

/**
 * Writes the file and hands it to launchd, which starts the job at once (`RunAtLoad`). An older job with another file
 * is unloaded first, which ends the server it runs; the same file again changes nothing.
 */
export function install({ root, node, env, home = homedir() }) {
  const file = plistPath(home);
  const plist = buildPlist({ root, node, env });
  const before = loaded();
  if (before.loaded && existsSync(file) && readFileSync(file, 'utf8') === plist) return { ok: true, changed: false };
  mkdirSync(dirname(file), { recursive: true });
  mkdirSync(join(resolve(root), 'data'), { recursive: true });
  if (before.loaded) run(['bootout', service()]);
  writeFileSync(file, plist);
  const r = run(['bootstrap', domain(), file]);
  return { ok: r.ok, changed: true, error: r.ok ? null : r.out };
}

/** Unloads the job (launchd ends the server it runs) and removes the file. */
export function uninstall(home = homedir()) {
  const file = plistPath(home);
  const before = loaded();
  if (before.loaded) run(['bootout', service()]);
  const installed = existsSync(file);
  rmSync(file, { force: true });
  return { removed: installed || before.loaded, stopped: before.pid !== null };
}

/**
 * Starts the job now, when it is installed for this checkout: `bin/sentinel` and `bin/self-restart` use it instead
 * of starting the server themselves, so only launchd runs it and there is never a second one. `false` otherwise.
 */
export function startNow(root, home = homedir()) {
  const s = status(root, home);
  if (!s.installed || !s.forThis) return false;
  return (s.loaded ? run(['kickstart', service()]) : run(['bootstrap', domain(), s.file])).ok;
}
