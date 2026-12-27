import type { TerminalPass, TouchIdKey } from './terminal';

/** `cancelled`: the owner refused or waited too long. `unavailable`: no Secure Enclave, no password, or no helper. */
export type TouchIdFailure = 'cancelled' | 'unavailable' | 'failed';

/** What the app does for the terminal. Every signature takes the owner's finger, or the password of the Mac. */
export interface DesktopTerminal {
  touchIdWorks(): Promise<boolean>;
  /** Makes a key in the Secure Enclave and signs the challenge with it. */
  createKey(challenge: string): Promise<TouchIdKey | { failure: TouchIdFailure }>;
  sign(key: string, challenge: string): Promise<{ signature: string } | { failure: TouchIdFailure }>;
  /** Signs the consent for one action, named in the prompt. Missing in an app packed before it learned that. */
  approve?(key: string, challenge: string, name: string): Promise<{ signature: string } | { failure: TouchIdFailure }>;
  /** Keeps the pass in the memory of the app, so a reloaded window still has it. */
  remember(pass: TerminalPass | null): void;
  recall(): Promise<TerminalPass | null>;
}

/** The file in the data folder with the key the app shows the server, new at every start of the server. */
export const APP_KEY_FILE = 'desktop-app.key';
/** The header the app puts the key in. The page never sees it. */
export const APP_KEY_HEADER = 'x-sentinel-app-key';

/** What the desktop app adds to the window as `window.sentinelDesktop`. In a browser it is missing. */
export interface DesktopBridge {
  /** The global shortcut or the tray asked to start talking, or to stop and send. */
  onToggleTalk(handler: () => void): void;
  /** Tells the app whether the window is recording, for the tray icon. */
  talking(on: boolean): void;
  /** Missing in an app packed before it learned Touch ID. */
  terminal?: DesktopTerminal;
}
