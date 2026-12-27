import { join } from 'node:path';

import { app, globalShortcut, ipcMain, session } from 'electron';
import type { BrowserWindow, WebFrameMain } from 'electron';

import { desktopText, isLanguage, language, setLanguage } from '@shared/locales';
import type { LanguageCode, TerminalPass } from '@shared/protocol';

import { CHANNEL } from './channels';
import { harden, showAppKey } from './harden';
import { setAppMenu } from './menu';
import { platform } from './platform';
import { isOwnOrigin } from './security';
import { sentinelLanguage } from './server/language';
import { findSentinel } from './server/locate';
import { ensureServer, readSetup } from './server/server';
import { loadSettings, saveSettings } from './settings';
import { registerShortcut } from './shortcut';
import { statusPage } from './status-page';
import { terminalHelp } from './terminal';
import { createTray } from './tray';
import type { TrayState } from './tray';
import { createWindow, showWindow } from './window';

const APP_DIR = app.getAppPath();
/** Chromium's stand-in microphone (e2e) needs no consent from the system. */
const FAKE_MICROPHONE = 'use-fake-device-for-media-stream';

let quitting = false;
let origin: string | null = null;
let dataDir: string | null = null;
let window: BrowserWindow;

async function start(): Promise<void> {
  setLanguage(await sentinelLanguage(findSentinel(APP_DIR)));
  const settingsFile = join(app.getPath('userData'), 'settings.json');
  const settings = loadSettings(settingsFile);
  const state: TrayState = {
    online: false,
    talking: false,
    shortcut: settings.shortcut,
    shortcutWorks: true,
    openAtLogin: app.isPackaged && app.getLoginItemSettings().openAtLogin,
    canOpenAtLogin: app.isPackaged,
  };
  const change = (patch: Partial<TrayState>) => renderTray(Object.assign(state, patch));

  const followLanguage = (code: LanguageCode) => {
    if (code === language.code) return;
    setLanguage(code);
    setAppMenu();
    change({});
  };

  const toggleTalk = () => {
    if (isOwnOrigin(window.webContents.getURL(), origin)) window.webContents.send(CHANNEL.toggleTalk);
    else showWindow(window);
  };

  let connecting = false;
  const status = (title: string, details?: string[]) => window.loadURL(statusPage(title, details)).catch(() => {});
  const connect = async () => {
    if (connecting) return;
    connecting = true;
    origin = null;
    change({ online: false, talking: false });
    try {
      const root = findSentinel(APP_DIR);
      followLanguage(await sentinelLanguage(root));
      await status(desktopText.status.connecting);
      if (!root) throw new Error(desktopText.status.noRoot);
      const found = await ensureServer(root, platform, () => void status(desktopText.status.starting));
      dataDir = (await readSetup(root))?.data ?? null;
      origin = found;
      await window.loadURL(`${origin}/`);
      change({ online: true });
    } catch (e) {
      origin = null;
      await status(desktopText.status.failed, [(e as Error).message, desktopText.status.hint]);
    } finally {
      connecting = false;
    }
  };

  const renderTray = createTray(APP_DIR, {
    show: () => showWindow(window),
    toggleTalk,
    setShortcut: shortcut => {
      saveSettings(settingsFile, { ...settings, shortcut });
      change({ shortcut, shortcutWorks: registerShortcut(shortcut, toggleTalk) });
    },
    setOpenAtLogin: on => {
      platform.setOpenAtLogin(on);
      change({ openAtLogin: app.getLoginItemSettings().openAtLogin });
    },
    reconnect: () => {
      showWindow(window);
      void connect();
    },
    quit: () => app.quit(),
  });

  harden(session.defaultSession, {
    origin: () => origin,
    askForMicrophone: () =>
      app.commandLine.hasSwitch(FAKE_MICROPHONE) ? Promise.resolve(true) : platform.askForMicrophone(),
  });
  showAppKey(session.defaultSession, { origin: () => origin, dataDir: () => dataDir });
  setAppMenu();
  window = createWindow(APP_DIR, () => quitting);
  window.webContents.on('render-process-gone', () => void connect());
  window.webContents.on('did-start-navigation', details => {
    if (details.isMainFrame && !details.isSameDocument) change({ talking: false });
  });
  const isOurPage = ({ senderFrame }: { senderFrame: WebFrameMain | null }) =>
    senderFrame === window.webContents.mainFrame && isOwnOrigin(senderFrame.url, origin);
  ipcMain.on(CHANNEL.talking, (event, on: unknown) => {
    if (isOurPage(event)) change({ talking: on === true });
  });
  ipcMain.on(CHANNEL.language, (event, code: unknown) => {
    if (isOurPage(event) && isLanguage(code)) followLanguage(code);
  });

  const terminal = terminalHelp({
    device: platform.touchId(APP_DIR),
    origin: () => origin,
    inFront: () => window.isFocused(),
  });
  const answer = <Args extends unknown[]>(channel: string, handle: (...args: Args) => Promise<unknown>) =>
    ipcMain.handle(channel, (event, ...args) => {
      if (!isOurPage(event)) throw new Error('only the page of Sentinel may ask');
      return handle(...(args as Args));
    });
  answer(CHANNEL.touchIdWorks, terminal.touchIdWorks);
  answer(CHANNEL.createKey, terminal.createKey);
  answer(CHANNEL.sign, terminal.sign);
  answer(CHANNEL.approve, terminal.approve);
  answer(CHANNEL.recall, terminal.recall);
  ipcMain.on(CHANNEL.remember, (event, pass: TerminalPass | null) => {
    if (isOurPage(event)) terminal.remember(pass);
  });

  change({ shortcutWorks: registerShortcut(settings.shortcut, toggleTalk) });
  if (!platform.startedAtLogin() && !process.argv.includes('--hidden')) showWindow(window);
  app.on('second-instance', () => showWindow(window));
  app.on('activate', () => showWindow(window));
  void connect();
}

if (app.requestSingleInstanceLock()) {
  app.on('before-quit', () => (quitting = true));
  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.on('window-all-closed', () => {});
  void app.whenReady().then(start);
} else app.quit();
