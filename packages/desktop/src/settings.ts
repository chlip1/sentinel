import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** Shortcuts offered in the tray menu; any other Electron accelerator works when written into the settings file. */
export const SHORTCUTS = ['Control+Shift+Space', 'Alt+Shift+Space', 'F8'];

export interface DesktopSettings {
  /** An Electron accelerator, or `null` for none. */
  shortcut: string | null;
}

const DEFAULTS: DesktopSettings = { shortcut: SHORTCUTS[0]! };

/** The app's own settings. Starting with the system is not here: the system remembers it. */
export function loadSettings(file: string): DesktopSettings {
  try {
    const saved = JSON.parse(readFileSync(file, 'utf8')) as Partial<DesktopSettings> | null;
    const shortcut = saved?.shortcut;
    return { shortcut: shortcut === null || typeof shortcut === 'string' ? shortcut : DEFAULTS.shortcut };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(file: string, settings: DesktopSettings): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(settings, null, 2) + '\n');
}
