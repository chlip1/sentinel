import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_LANGUAGE, LOCALES, setLanguage } from '@shared/locales';

import { loginShellEnv, parseEnv } from '../src/platform/login-shell';
import { sentinelLanguage } from '../src/server/language';
import { findSentinel, ROOT_FILE } from '../src/server/locate';
import { ensureServer, whoAnswers } from '../src/server/server';
import { loadSettings, saveSettings, SHORTCUTS } from '../src/settings';
import { statusPage } from '../src/status-page';
import { trayMenu } from '../src/tray';
import type { TrayActions } from '../src/tray';

const temp = () => mkdtempSync(join(tmpdir(), 'sentinel-desktop-test-'));
const closers: (() => void)[] = [];
afterEach(() => {
  closers.splice(0).forEach(close => close());
  vi.unstubAllEnvs();
  setLanguage(DEFAULT_LANGUAGE);
});

/** A program on a free port that answers every request with `body`. */
const answering = (body: string) =>
  new Promise<number>(resolve => {
    const server = createServer((_req, res) => res.end(body)).listen(0, '127.0.0.1', () =>
      resolve((server.address() as AddressInfo).port)
    );
    closers.push(() => server.close());
  });

/** A Sentinel folder with a stand-in configuration. */
function sentinelFolder(port?: number): string {
  const root = temp();
  mkdirSync(join(root, 'bin'));
  writeFileSync(join(root, 'bin', 'sentinel'), '');
  if (port) {
    mkdirSync(join(root, 'dist', 'server'), { recursive: true });
    writeFileSync(join(root, 'package.json'), '{"type":"module"}');
    writeFileSync(
      join(root, 'dist', 'server', 'sdk.js'),
      `export const config = { port: ${port} }; export const DATA = ${JSON.stringify(join(root, 'data'))};`
    );
  }
  return root;
}

describe('settings', () => {
  it('starts with a default shortcut and keeps "off"', () => {
    const file = join(temp(), 'deep', 'settings.json');
    expect(loadSettings(file).shortcut).toBe(SHORTCUTS[0]);
    saveSettings(file, { shortcut: null });
    expect(loadSettings(file).shortcut).toBeNull();
  });

  it('survives a broken file', () => {
    const file = join(temp(), 'settings.json');
    for (const broken of ['{', 'null', '{"shortcut":5}']) {
      writeFileSync(file, broken);
      expect(loadSettings(file).shortcut).toBe(SHORTCUTS[0]);
    }
  });
});

describe('findSentinel', () => {
  it('prefers SENTINEL_ROOT, then the packed folder, then the folders above', () => {
    const [named, packedFrom, repo] = [sentinelFolder(), sentinelFolder(), sentinelFolder()];
    const app = join(repo, 'packages', 'desktop');
    mkdirSync(app, { recursive: true });
    expect(findSentinel(app, {})).toBe(repo);
    writeFileSync(join(app, ROOT_FILE), JSON.stringify({ root: packedFrom }));
    expect(findSentinel(app, {})).toBe(packedFrom);
    expect(findSentinel(app, { SENTINEL_ROOT: named })).toBe(named);
    expect(findSentinel(app, { SENTINEL_ROOT: temp() })).toBeNull();
  });
});

describe('the language', () => {
  const write = (root: string, file: string, language: string) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), JSON.stringify({ language }));
  };

  it('is the one chosen in the window, then the one from the config, read again every time', async () => {
    vi.stubEnv('SENTINEL_DATA', '');
    const root = sentinelFolder();
    mkdirSync(join(root, 'scripts'));
    copyFileSync(
      fileURLToPath(new URL('../../../scripts/language.mjs', import.meta.url)),
      join(root, 'scripts', 'language.mjs')
    );
    expect(await sentinelLanguage(root)).toBe('pl');
    write(root, 'config.local.json', 'en');
    expect(await sentinelLanguage(root)).toBe('en');
    write(root, 'data/settings.json', 'pl');
    expect(await sentinelLanguage(root)).toBe('pl');
    write(root, 'data/settings.json', 'en');
    expect(await sentinelLanguage(root)).toBe('en');
    write(root, 'data/settings.json', 'xx');
    expect(await sentinelLanguage(root)).toBe('pl');
  });

  it('has a fallback without a folder or its script', async () => {
    expect(await sentinelLanguage(null)).toBe('pl');
    expect(await sentinelLanguage(temp())).toBe('pl');
  });

  it('changes in the tray menu and on the status page', () => {
    const state = { online: true, talking: false, shortcut: null, shortcutWorks: true, openAtLogin: false };
    const first = () => trayMenu({ ...state, canOpenAtLogin: true }, {} as TrayActions)[0]!.label;
    expect(first()).toBe(LOCALES.pl.desktopText.tray.show);
    setLanguage('en');
    expect(first()).toBe(LOCALES.en.desktopText.tray.show);
    expect(decodeURIComponent(statusPage('x'))).toContain('<html lang="en">');
  });
});

describe('the login shell environment', () => {
  it('ignores what a profile prints', () => {
    const mark = '__SENTINEL_ENV__';
    expect(parseEnv(`hello\n${mark}PATH=/a:/b\0EMPTY=\0MULTI=x\ny=z\0${mark}bye`)).toEqual({
      PATH: '/a:/b',
      EMPTY: '',
      MULTI: 'x\ny=z',
    });
    expect(parseEnv('no marks')).toBeNull();
  });

  it('is not asked for in a terminal, and has a fallback', async () => {
    const terminal = { TERM: 'xterm', PATH: '/x' };
    expect(await loginShellEnv(terminal)).toBe(terminal);
    const fallback = await loginShellEnv({ SHELL: '/usr/bin/false', PATH: '/x' });
    expect(fallback.PATH!.split(':').slice(0, 2)).toEqual(['/x', '/opt/homebrew/bin']);
  });
});

describe('the server', () => {
  const META = '{"agents":{},"tools":[]}';
  const platform = { serverEnv: vi.fn(async () => process.env), prepareBuild: vi.fn(async () => false) };

  it('is recognised by its API', async () => {
    expect(await whoAnswers(`http://127.0.0.1:${await answering(META)}`)).toBe('sentinel');
    expect(await whoAnswers(`http://127.0.0.1:${await answering('{}')}`)).toBe('other');
    expect(await whoAnswers(`http://127.0.0.1:${await answering('<html>')}`)).toBe('other');
    expect(await whoAnswers('http://127.0.0.1:1')).toBe('nobody');
  });

  it('is left alone when it runs', async () => {
    const port = await answering(META);
    expect(await ensureServer(sentinelFolder(port), platform)).toBe(`http://127.0.0.1:${port}`);
    expect(platform.prepareBuild).not.toHaveBeenCalled();
  });

  it('is not started over another program or without a build', async () => {
    await expect(ensureServer(sentinelFolder(await answering('{}')), platform)).rejects.toThrow();
    expect(platform.prepareBuild).not.toHaveBeenCalled();
    await expect(ensureServer(sentinelFolder(1), platform)).rejects.toThrow(/sentinel\.log/);
    expect(platform.prepareBuild).toHaveBeenCalledOnce();
  });
});

it('escapes errors on the status page', () => {
  const page = decodeURIComponent(statusPage('<b>', ['"x" & <script>']));
  expect(page).toContain('&#60;b&#62;');
  expect(page).not.toContain('<script>');
});
