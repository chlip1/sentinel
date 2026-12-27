import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { APP_KEY_FILE, APP_KEY_HEADER } from '@shared/protocol';

const KEY = /^[\w-]{43}$/;
/** What the server may keep for the app alone: the terminal with its socket, and approving. */
const OWNER_ONLY = /^\/(terminal$|api\/(terminal|approvals)\/)/;

/** The key the server left at its last start, or `null` when it left none. */
export function readAppKey(dataDir: string | null): string | null {
  if (!dataDir) return null;
  try {
    const key = readFileSync(join(dataDir, APP_KEY_FILE), 'utf8').trim();
    return KEY.test(key) ? key : null;
  } catch {
    return null;
  }
}

/** Whether a request goes to those places of the app's own server; its socket has the same host under `ws:`. */
export function needsAppKey(address: string, origin: string | null): boolean {
  if (!origin) return false;
  try {
    const url = new URL(address);
    const home = new URL(origin);
    const schemes = home.protocol === 'https:' ? ['https:', 'wss:'] : ['http:', 'ws:'];
    return url.host === home.host && schemes.includes(url.protocol) && OWNER_ONLY.test(url.pathname);
  } catch {
    return false;
  }
}

/** The headers with the key; one set by the page never goes through. */
export function withAppKey(headers: Record<string, string>, key: string | null): Record<string, string> {
  const others = Object.entries(headers).filter(([name]) => name.toLowerCase() !== APP_KEY_HEADER);
  return Object.fromEntries(key ? [...others, [APP_KEY_HEADER, key]] : others);
}
