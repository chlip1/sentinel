import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { APP_KEY_FILE, APP_KEY_HEADER } from '@shared/protocol';

import { needsAppKey, readAppKey, withAppKey } from '../src/app-key';

const ORIGIN = 'http://127.0.0.1:7770';
const KEY = 'k'.repeat(43);

describe('the key of the app', () => {
  it('goes only to the terminal and approvals of its own server', () => {
    for (const url of [
      `${ORIGIN}/api/terminal/status`,
      `${ORIGIN}/api/approvals/touch-id/start`,
      'ws://127.0.0.1:7770/terminal',
    ])
      expect(needsAppKey(url, ORIGIN), url).toBe(true);
    for (const url of [
      `${ORIGIN}/`,
      `${ORIGIN}/api/todos`,
      `${ORIGIN}/terminal.js`,
      'http://127.0.0.1:7771/api/terminal/status',
      'https://127.0.0.1:7770/api/terminal/status',
      'http://evil.example/api/terminal/status',
      'http://127.0.0.1:7770@evil.example/api/terminal/status',
      'not an address',
    ])
      expect(needsAppKey(url, ORIGIN), url).toBe(false);
    expect(needsAppKey(`${ORIGIN}/api/terminal/status`, null)).toBe(false);
  });

  it('replaces whatever the page put there', () => {
    const headers = { Accept: '*/*', 'X-Sentinel-App-Key': 'from the page' };
    expect(withAppKey(headers, KEY)).toEqual({ Accept: '*/*', [APP_KEY_HEADER]: KEY });
    expect(withAppKey(headers, null)).toEqual({ Accept: '*/*' });
  });

  it('is read from the data folder of the server, and only when it is whole', () => {
    const data = mkdtempSync(join(tmpdir(), 'sentinel-app-key-'));
    expect(readAppKey(null)).toBeNull();
    expect(readAppKey(data)).toBeNull();
    writeFileSync(join(data, APP_KEY_FILE), 'half');
    expect(readAppKey(data)).toBeNull();
    writeFileSync(join(data, APP_KEY_FILE), KEY);
    expect(readAppKey(data)).toBe(KEY);
  });
});
