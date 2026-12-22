import { generic } from './generic';
import { macos } from './macos';
import type { DesktopPlatform } from './types';
import { windows } from './windows';

export type { DesktopPlatform, Env } from './types';

const ADAPTERS: Partial<Record<NodeJS.Platform, DesktopPlatform>> = { darwin: macos, win32: windows };

/** The adapter for the system the app runs on. */
export const platform: DesktopPlatform = ADAPTERS[process.platform] ?? generic;
