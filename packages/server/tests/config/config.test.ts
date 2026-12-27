import { mkdtempSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { LOCALES } from '@shared/locales';

import { expand, loadConfig, merge } from '../../src/config/config';

describe('merge', () => {
  it('merges objects deeply and replaces arrays', () => {
    expect(merge({ a: { b: 1, c: 2 }, l: [1] }, { a: { c: 3 }, l: [2] })).toEqual({ a: { b: 1, c: 3 }, l: [2] });
  });
});

describe('expand', () => {
  it('expands ~ only at the start', () => {
    expect(expand('~/x')).toBe(join(homedir(), 'x'));
    expect(expand('/a/~/b')).toBe('/a/~/b');
    expect(expand('~\\x')).toMatch(/[\\/]x$/);
  });
});

describe('loadConfig', () => {
  it('layers defaults, the private config and config.local.json', () => {
    const root = mkdtempSync(join(tmpdir(), 'sentinel-root-'));
    const priv = mkdtempSync(join(tmpdir(), 'sentinel-private-'));
    writeFileSync(
      join(priv, 'config.json'),
      JSON.stringify({
        port: 7000,
        agents: { coder: { name: 'Coder', role: 'R', color: '#fff', repo: '/code/app', instruction: 'Write code.' } },
      })
    );
    writeFileSync(join(root, 'config.local.json'), JSON.stringify({ port: 7100, home: '/home/ann/notes' }));
    const config = loadConfig(root, priv);
    expect(config.port).toBe(7100);
    expect(config.speechPort).toBe(7771);
    expect(config.homeLabel).toBe('notes');
    expect(config.agents.coder!.project).toBe('coder');
    expect(config.projects.coder).toEqual({ path: '/code/app', label: 'app' });
    expect(config.agents.coder!.focus).toBe('Write code.');
  });

  it('names projects after the last folder of a Windows path too', () => {
    const root = mkdtempSync(join(tmpdir(), 'sentinel-root-'));
    const agents = { coder: { name: 'Coder', role: 'R', color: '#fff', repo: 'C:\\code\\my-app' } };
    writeFileSync(join(root, 'config.local.json'), JSON.stringify({ home: 'C:\\Users\\ann\\notes', agents }));
    const config = loadConfig(root, null);
    expect(config.homeLabel).toBe('notes');
    expect(config.projects.coder!.label).toBe('my-app');
  });

  it('takes the voices and the unnamed user from the language', () => {
    const root = mkdtempSync(join(tmpdir(), 'sentinel-root-'));
    const polish = loadConfig(root, null);
    expect(polish.language).toBe('pl');
    expect(polish.voice).toBe('pl_PL-mc_speech-medium');
    expect(polish.user).toEqual(LOCALES.pl.language.defaultUser);
    writeFileSync(join(root, 'config.local.json'), JSON.stringify({ language: 'en', user: { name: 'Ann' } }));
    const english = loadConfig(root, null);
    expect(english.voice).toBe('en_US-john-medium');
    expect(english.voices).toEqual(LOCALES.en.language.voices);
    expect(english.user.name).toBe('Ann');
  });

  it('falls back to Polish for an unknown language, also in a file with a byte order mark', () => {
    const root = mkdtempSync(join(tmpdir(), 'sentinel-root-'));
    writeFileSync(join(root, 'config.local.json'), `\uFEFF${JSON.stringify({ language: 'de' })}`);
    expect(loadConfig(root, null).language).toBe('pl');
  });

  it('expands the folders of actions and starts without them when the section is empty', () => {
    const load = (approvals: unknown) => {
      const root = mkdtempSync(join(tmpdir(), 'sentinel-root-'));
      writeFileSync(join(root, 'config.local.json'), JSON.stringify({ approvals }));
      return loadConfig(root, null).approvals.actions;
    };
    expect(load({ actions: { shop: { dir: '~/shop' } } }).shop!.dir).toBe(join(homedir(), 'shop'));
    for (const empty of [undefined, null, {}, { actions: null }]) expect(load(empty)).toEqual({});
    expect(load({ actions: { shop: null } })).toEqual({ shop: null });
  });

  it('leaves the browser off until it is turned on', () => {
    const root = mkdtempSync(join(tmpdir(), 'sentinel-root-'));
    expect(loadConfig(root, null).chrome).toEqual({ enabled: false });
    writeFileSync(join(root, 'config.local.json'), JSON.stringify({ chrome: { enabled: true } }));
    expect(loadConfig(root, null).chrome).toEqual({ enabled: true });
  });

  it('does not share state between loads', () => {
    const root = mkdtempSync(join(tmpdir(), 'sentinel-root-'));
    const a = loadConfig(root, null);
    a.projects.x = { path: '/x' };
    expect(loadConfig(root, null).projects).toEqual({});
  });
});
