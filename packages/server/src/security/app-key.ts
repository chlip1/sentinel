import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { APP_KEY_FILE, APP_KEY_HEADER } from '@shared/protocol';

import type { TerminalAccess } from '../terminal/access';

const OWNER_ONLY = 0o600;
const digest = (text: string) => createHash('sha256').update(text).digest();

/** A new key for this run of the server, left where only programs of the owner can read it, never a page. */
export function newAppKey(dataDir: string): string {
  const path = join(dataDir, APP_KEY_FILE);
  const key = randomBytes(32).toString('base64url');
  rmSync(path, { force: true });
  writeFileSync(path, key, { mode: OWNER_ONLY, flag: 'wx' });
  return key;
}

/**
 * Lets in only the desktop app, which adds the key to its requests outside the page. A browser has no way to learn it, so
 * whatever leads the browser to Sentinel's window (a link, a redirect, a script), the server refuses it here.
 */
export function onlyFromApp(access: TerminalAccess, key: string): TerminalAccess {
  const expected = digest(key);
  return headers => {
    const caller = access(headers);
    if ('denied' in caller) return caller;
    const shown = headers[APP_KEY_HEADER];
    if (typeof shown === 'string' && timingSafeEqual(digest(shown), expected)) return caller;
    return { denied: 'not the desktop app, and the brain has a browser (chrome.enabled)', appOnly: true };
  };
}
