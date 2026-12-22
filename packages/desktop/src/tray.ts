import { join } from 'node:path';

import { Menu, nativeImage, Tray } from 'electron';
import type { MenuItemConstructorOptions } from 'electron';

import { desktopText } from '@shared/locales';

import { platform } from './platform';
import { SHORTCUTS } from './settings';

export interface TrayState {
  online: boolean;
  talking: boolean;
  shortcut: string | null;
  /** The chosen shortcut is registered; `false` when another app has it. */
  shortcutWorks: boolean;
  openAtLogin: boolean;
  /** Only a packed app can start with the system: during development that would register bare Electron. */
  canOpenAtLogin: boolean;
}

export interface TrayActions {
  show(): void;
  toggleTalk(): void;
  setShortcut(shortcut: string | null): void;
  setOpenAtLogin(on: boolean): void;
  reconnect(): void;
  quit(): void;
}

export function trayMenu(state: TrayState, act: TrayActions): MenuItemConstructorOptions[] {
  const text = desktopText.tray;
  const offered = state.shortcut && !SHORTCUTS.includes(state.shortcut) ? [state.shortcut, ...SHORTCUTS] : SHORTCUTS;
  return [
    { label: text.show, click: act.show },
    {
      label: state.talking ? text.send : text.talk,
      enabled: state.online,
      click: act.toggleTalk,
      ...(state.shortcut && state.shortcutWorks ? { accelerator: state.shortcut, registerAccelerator: false } : {}),
    },
    { type: 'separator' },
    {
      label: text.shortcut,
      submenu: [
        ...offered.map((shortcut): MenuItemConstructorOptions => ({
          label: shortcut === state.shortcut && !state.shortcutWorks ? text.shortcutTaken(shortcut) : shortcut,
          type: 'radio',
          checked: shortcut === state.shortcut,
          click: () => act.setShortcut(shortcut),
        })),
        { label: text.shortcutOff, type: 'radio', checked: !state.shortcut, click: () => act.setShortcut(null) },
      ],
    },
    {
      label: state.canOpenAtLogin ? text.openAtLogin : text.openAtLoginPackedOnly,
      type: 'checkbox',
      checked: state.openAtLogin,
      enabled: state.canOpenAtLogin,
      click: () => act.setOpenAtLogin(!state.openAtLogin),
    },
    { type: 'separator' },
    { label: text.reconnect, click: act.reconnect },
    { label: text.quit, click: act.quit },
  ];
}

/** The logo in the menu bar (macOS) or the notification area (Windows), with a dot while it is listening. */
export function createTray(appDir: string, act: TrayActions): (state: TrayState) => void {
  const image = (talking: boolean) => nativeImage.createFromPath(join(appDir, 'assets', platform.trayImage(talking)));
  const tray = new Tray(image(false));
  if (process.platform !== 'darwin') tray.on('click', act.show);
  return state => {
    const text = desktopText.tray;
    tray.setImage(image(state.talking));
    tray.setToolTip(state.talking ? text.talking : state.online ? text.ready : text.offline);
    tray.setContextMenu(Menu.buildFromTemplate(trayMenu(state, act)));
  };
}
