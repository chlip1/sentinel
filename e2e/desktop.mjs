// Checks the desktop app against a test instance: attaches to a running server, talks through the tray's path with
// Chromium's stand-in microphone, keeps to its own origin, and starts a server that outlives it.
//
//   npm run build && npm run e2e:desktop [-- --port 7930]
//
// The window stays hidden, and the app's settings live in a temporary folder.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import electron from 'electron';
import { _electron, chromium } from 'playwright-core';

import text from './fixtures/locales/pl.json' with { type: 'json' };

const { values } = parseArgs({ options: { port: { type: 'string', default: '7930' }, shot: { type: 'string' } } });
const ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const FIXTURES = join(ROOT, 'e2e', 'fixtures');
const ORIGIN = `http://127.0.0.1:${values.port}`;
const SHORTCUT = 'Control+Alt+Shift+F12';
const work = mkdtempSync(join(tmpdir(), 'sentinel-desktop-e2e-'));

const step = name => console.log(`ok: ${name}`);
const until = async (what, check, ms = 20_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 150)))
    if (await check()) return;
  throw new Error(`timed out: ${what}`);
};
const answers = () =>
  fetch(`${ORIGIN}/api/meta`).then(
    r => r.ok,
    () => false
  );
/** The server's process, only when it was started from this checkout. */
const serverPid = () => {
  try {
    return Number(execFileSync('pgrep', ['-f', `${ROOT}/dist/server/index\\.js`], { encoding: 'utf8' }).split('\n')[0]);
  } catch {
    return null;
  }
};

async function launch(name) {
  const userData = join(work, name);
  mkdirSync(userData);
  writeFileSync(join(userData, 'settings.json'), JSON.stringify({ shortcut: SHORTCUT }));
  const app = await _electron.launch({
    executablePath: electron,
    args: [
      join(ROOT, 'packages', 'desktop'),
      `--user-data-dir=${userData}`,
      '--hidden',
      '--use-fake-device-for-media-stream',
    ],
    env: {
      ...process.env,
      TERM: 'xterm',
      PATH: `${join(FIXTURES, 'bin')}:${process.env.PATH}`,
      SENTINEL_ROOT: ROOT,
      SENTINEL_PRIVATE: join(FIXTURES, 'private'),
      SENTINEL_DATA: `/tmp/sentinel-e2e/${values.port}/data`,
    },
  });
  const page = await app.firstWindow();
  await until('the window loads the server', () => page.url() === `${ORIGIN}/`, 60_000);
  await page.waitForLoadState();
  return { app, page };
}

let instance;
let app;
/** The language of the page, and whether the app's own menu is in English. */
const languages = async page => ({
  page: await page.evaluate(() => document.documentElement.lang),
  english: await app.evaluate(({ Menu }) => Menu.getApplicationMenu().items.some(item => item.label === 'Edit')),
});
try {
  assert.equal(await answers(), false, `port ${values.port} is in use`);
  const config = JSON.stringify({ terminal: { enabled: true }, chrome: { enabled: true } });
  const args = [join(ROOT, 'e2e', 'instance.mjs'), '--port', values.port, '--config', config];
  instance = spawn(process.execPath, args, { stdio: 'pipe' });
  await new Promise((resolve, reject) => {
    instance.stdout.on('data', d => String(d).includes('READY') && resolve());
    instance.on('exit', code => reject(new Error(`instance exited with ${code}`)));
  });

  const running = serverPid();
  let page;
  ({ app, page } = await launch('attach'));
  assert.equal(serverPid(), running);
  step('attaches to a running server');

  const prefs = await app.evaluate(({ BrowserWindow, globalShortcut, app: a }, shortcut) => {
    const [w] = BrowserWindow.getAllWindows();
    return {
      visible: w.isVisible(),
      web: w.webContents.getLastWebPreferences(),
      shortcut: globalShortcut.isRegistered(shortcut),
      openAtLogin: a.getLoginItemSettings().openAtLogin,
    };
  }, SHORTCUT);
  assert.equal(prefs.visible, false);
  assert.equal(prefs.shortcut, true);
  assert.equal(prefs.openAtLogin, false);
  assert.deepEqual(
    [prefs.web.contextIsolation, prefs.web.sandbox, prefs.web.nodeIntegration, prefs.web.webviewTag],
    [true, true, false, false]
  );
  assert.deepEqual(await page.evaluate(() => [typeof require, typeof process, Object.keys(window.sentinelDesktop)]), [
    'undefined',
    'undefined',
    ['onToggleTalk', 'talking', 'terminal'],
  ]);
  assert.equal(
    await page.evaluate(() => window.sentinelDesktop.terminal.touchIdWorks()),
    process.platform === 'darwin'
  );
  const asked = await page.evaluate(c => window.sentinelDesktop.terminal.sign('k'.repeat(300), c), 'c'.repeat(43));
  assert.deepEqual(asked, { failure: 'failed' });
  step('Touch ID is there, and a hidden window cannot ask for it');
  step('safe window settings, shortcut registered, start with the system off');

  if (process.platform === 'darwin') {
    /** Whether the terminal answers a page, over HTTP and its socket. */
    const terminalAnswers = page =>
      page.evaluate(async () => {
        const status = await fetch('/api/terminal/status', { method: 'POST', body: '{}' });
        const socket = new WebSocket(`${location.origin.replace('http', 'ws')}/terminal`);
        const opened = await new Promise(resolve =>
          Object.assign(socket, { onopen: () => resolve(true), onerror: () => resolve(false) })
        );
        socket.close();
        return [status.status, opened];
      });
    assert.deepEqual(await terminalAnswers(page), [200, true]);
    const browser = await chromium.launch({ channel: 'chromium' });
    try {
      const other = await browser.newPage();
      await other.goto(`${ORIGIN}/?preview`);
      assert.deepEqual(await terminalAnswers(other), [403, false]);
    } finally {
      await browser.close();
    }
    step('while the brain has a browser, the terminal answers the app and refuses Chromium at the same address');
  }

  const ask = constraints =>
    page.evaluate(
      c =>
        navigator.mediaDevices.getUserMedia(c).then(
          s => (s.getTracks().forEach(t => t.stop()), 'granted'),
          e => e.name
        ),
      constraints
    );
  assert.equal(await ask({ audio: true }), 'granted');
  assert.equal(await ask({ video: true }), 'NotAllowedError');
  assert.equal(await page.evaluate(() => Notification.requestPermission()), 'denied');
  await page.evaluate(() => (location.href = 'file:///etc/hosts'));
  await page.evaluate(() => void window.open('file:///etc/hosts'));
  await new Promise(r => setTimeout(r, 500));
  assert.equal(page.url(), `${ORIGIN}/`);
  assert.equal(app.windows().length, 1);
  step('microphone only, no camera, no leaving the origin, no new windows');

  const toggle = () =>
    app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('sentinel:toggle-talk'));
  const dot = on => () => page.evaluate(v => document.querySelector('#micDot').classList.contains('live') === v, on);
  assert.equal(await page.evaluate(() => document.querySelector('#gate').hidden), false);
  await toggle();
  await until('talking starts', dot(true));
  await new Promise(r => setTimeout(r, 1500));
  const question = text.heard.split(', ').at(-1);
  const heard = page.waitForFunction(q => document.body.innerText.toLowerCase().includes(q), question.toLowerCase(), {
    timeout: 10_000,
  });
  await toggle();
  await until('talking ends', dot(false));
  await heard;
  step('the first press wakes the window and talks, the second one sends');
  if (values.shot) await page.screenshot({ path: values.shot });

  assert.deepEqual(await languages(page), { page: 'pl', english: false });
  const socket = new WebSocket(`ws://127.0.0.1:${values.port}`);
  await new Promise((resolve, reject) => Object.assign(socket, { onopen: resolve, onerror: reject }));
  socket.send(JSON.stringify({ type: 'settings', settings: { language: 'en' } }));
  await until('the app speaks English', async () => {
    const now = await languages(page).catch(() => null);
    return now?.page === 'en' && now.english;
  });
  socket.close();
  step('follows a language chosen in another window');

  await app.close();
  app = null;
  assert.equal(await answers(), true);
  step('the server stays when the app quits');
  const closed = new Promise(r => instance.on('exit', r));
  instance.removeAllListeners('exit');
  instance.kill('SIGTERM');
  await Promise.race([closed, new Promise(r => setTimeout(r, 1500))]);
  instance = null;
  await until('the instance stops', async () => !(await answers()));

  ({ app, page } = await launch('start'));
  assert.deepEqual(await languages(page), { page: 'en', english: true });
  const started = serverPid();
  assert.ok(started);
  await app.close();
  app = null;
  assert.equal(await answers(), true);
  process.kill(started, 'SIGTERM');
  await until('the started server stops', async () => !(await answers()));
  step('starts the server when none runs, and leaves it running');
} finally {
  await app?.close().catch(() => {});
  instance?.kill('SIGTERM');
  try {
    execFileSync('pkill', ['-f', `${FIXTURES}/bin/claude`]);
  } catch {}
  rmSync(work, { recursive: true, force: true });
}
