import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  LAUNCH_AGENT_LABEL,
  LAUNCHD_SUPERVISOR,
  macosAutostart,
} from '../../packages/server/src/platform/macos-autostart';
import { autostart, NOT_INSTALLED } from '../autostart.mjs';
import { messages } from '../messages.mjs';
import {
  buildPlist,
  install,
  LABEL,
  launchEnvironment,
  plistPath,
  startNow,
  status,
  uninstall,
} from '../platform/macos-launchd.mjs';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
const FAKE_LAUNCHCTL = fileURLToPath(new URL('./fixtures/launchctl', import.meta.url));
/** A Node that is nowhere, so the status reports it missing. */
const NODE = '/opt/sentinel-test/bin/node';

let root: string;
let home: string;
let fake: string;
const calls = () =>
  existsSync(join(fake, 'calls'))
    ? readFileSync(join(fake, 'calls'), 'utf8')
        .trim()
        .split('\n')
        .map(line => JSON.parse(line)[0])
    : [];
const service = `gui/${process.getuid?.()}/${LABEL}`;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'sentinel-autostart-root-'));
  home = mkdtempSync(join(tmpdir(), 'sentinel-autostart-home-'));
  fake = mkdtempSync(join(tmpdir(), 'sentinel-launchctl-'));
  cpSync(join(REPO, 'scripts', 'locales'), join(root, 'scripts', 'locales'), { recursive: true });
  cpSync(join(REPO, 'scripts', 'language.mjs'), join(root, 'scripts', 'language.mjs'));
  vi.stubEnv('SENTINEL_LAUNCHCTL', FAKE_LAUNCHCTL);
  vi.stubEnv('FAKE_LAUNCHCTL_DIR', fake);
  vi.stubEnv('SENTINEL_DATA', join(root, 'data'));
});
afterEach(() => vi.unstubAllEnvs());

describe('the LaunchAgent file', () => {
  const env = { PATH: '/Users/x/.local/bin:/usr/bin', LANG: 'pl_PL.UTF-8', HOME: '/Users/x', SECRET_TOKEN: 'no' };

  it('runs keep-running.mjs of this checkout with this Node, and logs to data/', () => {
    const plist = buildPlist({ root: '/Users/x/A & B/sentinel/', node: NODE, env });
    expect(plist).toContain(`<string>${LABEL}</string>`);
    expect(plist).toContain(
      `<string>${NODE}</string>\n    <string>/Users/x/A &amp; B/sentinel/scripts/keep-running.mjs</string>`
    );
    expect(plist).toContain(
      '<key>StandardOutPath</key>\n  <string>/Users/x/A &amp; B/sentinel/data/sentinel.log</string>'
    );
    expect(plist).toMatch(/<key>KeepAlive<\/key>\s*<dict>\s*<key>SuccessfulExit<\/key>\s*<false\/>/);
    expect(plist).toMatch(/<key>ThrottleInterval<\/key>\s*<integer>30<\/integer>/);
    expect(plist).toMatch(/<key>RunAtLoad<\/key>\s*<true\/>/);
    expect(plist).not.toMatch(/UserName|GroupName|SECRET_TOKEN/);
  });

  it('passes the PATH with Node first, the language and Sentinel’s variables, nothing else', () => {
    expect(launchEnvironment(env, NODE)).toEqual({
      PATH: '/opt/sentinel-test/bin:/Users/x/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin',
      SENTINEL_SUPERVISOR: 'launchd',
      LANG: 'pl_PL.UTF-8',
    });
  });

  it.skipIf(process.platform !== 'darwin')('is a valid property list', () => {
    const file = join(home, 'test.plist');
    writeFileSync(file, buildPlist({ root, node: NODE, env }));
    expect(spawnSync('/usr/bin/plutil', ['-lint', file]).status).toBe(0);
  });

  it('is what the server reads for the window', () => {
    expect(LAUNCH_AGENT_LABEL).toBe(LABEL);
    expect(macosAutostart(root, {}, home)).toEqual({ enabled: false, supervised: false });
    install({ root, node: NODE, env, home });
    expect(macosAutostart(root, {}, home)).toEqual({ enabled: true, supervised: false });
    expect(macosAutostart(root, { SENTINEL_SUPERVISOR: LAUNCHD_SUPERVISOR }, home)).toEqual({
      enabled: true,
      supervised: true,
    });
    expect(macosAutostart(join(root, 'other'), { SENTINEL_SUPERVISOR: 'launchd' }, home).enabled).toBe(false);
  });
});

describe('launchctl', () => {
  const env = { PATH: '/usr/bin' };

  it('loads the job in the user’s own domain and unloads it again', () => {
    expect(install({ root, node: NODE, env, home })).toMatchObject({ ok: true, changed: true });
    expect(readFileSync(plistPath(home), 'utf8')).toBe(buildPlist({ root, node: NODE, env }));
    expect(status(root, home)).toMatchObject({ installed: true, forThis: true, loaded: true, node: NODE });
    expect(install({ root, node: NODE, env, home })).toMatchObject({ ok: true, changed: false });
    expect(uninstall(home)).toEqual({ removed: true, stopped: false });
    expect(existsSync(plistPath(home))).toBe(false);
    expect(status(root, home)).toMatchObject({ installed: false, loaded: false });
    const log = readFileSync(join(fake, 'calls'), 'utf8');
    expect(log).toContain(JSON.stringify(['bootstrap', `gui/${process.getuid?.()}`, plistPath(home)]));
    expect(log).toContain(JSON.stringify(['bootout', service]));
  });

  it('replaces a job with another file by unloading it first', () => {
    install({ root, node: NODE, env, home });
    install({ root, node: '/usr/local/bin/node', env, home });
    expect(calls()).toEqual(['print', 'bootstrap', 'print', 'bootout', 'bootstrap']);
    expect(status(root, home).node).toBe('/usr/local/bin/node');
  });

  it('starts the job now only for this checkout', () => {
    expect(startNow(root, home)).toBe(false);
    install({ root, node: NODE, env, home });
    expect(startNow(join(root, 'elsewhere'), home)).toBe(false);
    expect(startNow(root, home)).toBe(true);
    expect(calls().at(-1)).toBe('kickstart');
    execFileSync(FAKE_LAUNCHCTL, ['bootout', service]);
    expect(startNow(root, home)).toBe(true);
    expect(calls().at(-1)).toBe('bootstrap');
  });

  it('says that the job runs and with which pid', () => {
    install({ root, node: process.execPath, env, home });
    vi.stubEnv('FAKE_LAUNCHCTL_PID', '4242');
    expect(status(root, home)).toMatchObject({ pid: 4242, nodeExists: true });
    expect(uninstall(home)).toEqual({ removed: true, stopped: true });
  });
});

describe('sentinel autostart', () => {
  let out: string[];
  const run = (command: string, system: NodeJS.Platform = 'darwin') =>
    autostart(command, {
      root,
      home,
      env: { PATH: '/usr/bin' },
      node: NODE,
      system,
      print: (t: string) => out.push(t),
    });
  beforeEach(() => (out = []));
  const text = () => messages(root);

  it('turns on, says so, and turns off', async () => {
    expect(await run('status')).toBe(0);
    expect(out).toEqual([text().AUTOSTART_STATUS_OFF]);
    expect(await run('on')).toBe(0);
    expect(out.at(-1)).toBe(`${text().AUTOSTART_ON} ${plistPath(home)}`);
    out = [];
    await run('status');
    expect(out).toEqual([
      `${text().AUTOSTART_STATUS_ON} ${plistPath(home)}`,
      text().AUTOSTART_IDLE,
      text().AUTOSTART_NODE_MISSING,
    ]);
    expect(await run('off')).toBe(0);
    expect(out.at(-1)).toBe(text().AUTOSTART_OFF);
    expect(await run('off')).toBe(0);
    expect(out.at(-1)).toBe(text().AUTOSTART_ALREADY_OFF);
  });

  it('names the other checkout it is on for', async () => {
    install({ root: join(root, 'other'), node: NODE, env: {}, home });
    await run('status');
    expect(out).toEqual([`${text().AUTOSTART_OTHER_CHECKOUT} ${join(root, 'other')}`]);
    expect(await run('start')).toBe(NOT_INSTALLED);
  });

  it('reports what launchctl refused', async () => {
    vi.stubEnv('SENTINEL_LAUNCHCTL', '/usr/bin/false');
    expect(await run('on')).toBe(1);
    expect(out.at(-1)).toMatch(new RegExp(`^${text().AUTOSTART_FAILED}`));
  });

  it('is not offered where there is no adapter, and tells the usage', async () => {
    expect(await run('on', 'linux')).toBe(1);
    expect(out).toEqual([text().AUTOSTART_UNSUPPORTED]);
    expect(await run('start', 'win32')).toBe(NOT_INSTALLED);
    expect(await run('sideways')).toBe(1);
    expect(out.at(-1)).toBe(text().AUTOSTART_USAGE);
  });

  it.skipIf(process.platform !== 'darwin')('runs from bin/sentinel before any build, with a stand-in launchctl', () => {
    const env = { ...process.env, HOME: home, SENTINEL_LAUNCHCTL: FAKE_LAUNCHCTL, FAKE_LAUNCHCTL_DIR: fake };
    const sentinel = join(REPO, 'bin', 'sentinel');
    const own = messages(REPO);
    expect(execFileSync(sentinel, ['autostart', 'status'], { env, encoding: 'utf8' }).trim()).toBe(
      own.AUTOSTART_STATUS_OFF
    );
    const r = spawnSync(sentinel, ['autostart'], { env, encoding: 'utf8' });
    expect([r.status, r.stdout.trim()]).toEqual([1, own.AUTOSTART_USAGE]);
    expect(existsSync(plistPath(home))).toBe(false);
  });
});
