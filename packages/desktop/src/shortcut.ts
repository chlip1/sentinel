import { globalShortcut } from 'electron';

/** Replaces the global shortcut; `false` when it is invalid or another app has it. */
export function registerShortcut(shortcut: string | null, onPress: () => void): boolean {
  globalShortcut.unregisterAll();
  if (!shortcut) return true;
  try {
    return globalShortcut.register(shortcut, onPress);
  } catch {
    return false;
  }
}
