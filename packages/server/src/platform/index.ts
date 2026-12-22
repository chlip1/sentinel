import { macos } from './macos';
import type { Platform } from './types';
import { unsupported } from './unsupported';
import { windows } from './windows';

export type { Command, MemoryState, Platform } from './types';

const ADAPTERS: Partial<Record<NodeJS.Platform, Platform>> = { darwin: macos, win32: windows };

export const platformFor = (system: NodeJS.Platform): Platform => ADAPTERS[system] ?? unsupported;

/** The adapter for the system the server runs on. */
export const platform = platformFor(process.platform);
