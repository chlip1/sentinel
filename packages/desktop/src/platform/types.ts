import type { TouchIdDevice } from './touch-id';

export type Env = NodeJS.ProcessEnv;

/** What the desktop app needs from the operating system. One file per system implements it. */
export interface DesktopPlatform {
  /** The tray image in `assets`; the "@2x" variant next to it is picked up by itself. */
  trayImage: (talking: boolean) => string;
  /** The environment for the server, with a PATH that has `node` and `claude`. */
  serverEnv(): Promise<Env>;
  /** Makes sure `dist/` in the Sentinel folder is ready to run; output goes to the open log file. */
  prepareBuild(root: string, env: Env, log: number): Promise<boolean>;
  /** The system's own microphone prompt, shown before the page gets the microphone. */
  askForMicrophone(): Promise<boolean>;
  /** The key that unlocks the terminal, or `null` where there is none. */
  touchId(appDir: string): TouchIdDevice | null;
  /** Started by the system at login, so the window stays in the tray. */
  startedAtLogin(): boolean;
  setOpenAtLogin(on: boolean): void;
}
