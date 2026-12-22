import { join } from 'node:path';

import { BrowserWindow } from 'electron';

/** The window. Closing it only hides it, so the conversation and the shortcut keep working from the tray. */
export function createWindow(appDir: string, isQuitting: () => boolean): BrowserWindow {
  const window = new BrowserWindow({
    width: 1512,
    height: 945,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: '#04030b',
    icon: join(appDir, 'assets', 'icon.png'),
    webPreferences: {
      preload: join(appDir, 'dist', 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      webviewTag: false,
      webSecurity: true,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
      spellcheck: false,
    },
  });
  window.on('close', event => {
    if (isQuitting()) return;
    event.preventDefault();
    window.hide();
  });
  return window;
}

export function showWindow(window: BrowserWindow): void {
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}
