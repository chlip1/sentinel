import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { loadModules, moduleFiles } from '../../src/modules/loader';
import type { ModuleContext } from '../../src/modules/types';
import { joinUi, uiConfig } from '../../src/modules/ui-config';

describe('moduleFiles', () => {
  it('takes config.modules relative to the private folder, or every modules/*.mjs alphabetically', () => {
    const priv = mkdtempSync(join(tmpdir(), 'sentinel-private-'));
    mkdirSync(join(priv, 'modules'));
    for (const f of ['b.mjs', 'a.mjs', '_off.mjs', 'notes.txt']) writeFileSync(join(priv, 'modules', f), '');
    expect(moduleFiles({ modules: null }, priv)).toEqual([join(priv, 'modules/a.mjs'), join(priv, 'modules/b.mjs')]);
    expect(moduleFiles({ modules: ['modules/b.mjs', '/abs/x.mjs'] }, priv)).toEqual([
      join(priv, 'modules/b.mjs'),
      '/abs/x.mjs',
    ]);
    expect(moduleFiles({ modules: null }, null)).toEqual([]);
  });
});

describe('loadModules', () => {
  it('runs setup with the context, names modules by file and skips broken ones', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sentinel-modules-'));
    writeFileSync(join(dir, 'good.mjs'), 'export default ctx => ({ persona: [ctx.config.user.name] });');
    writeFileSync(join(dir, 'named.mjs'), 'export default { name: "its own name" };');
    writeFileSync(join(dir, 'broken.mjs'), 'export default () => { throw new Error("boom"); };');
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ctx = { config: { user: { name: 'Ann' } } } as unknown as ModuleContext;
    const mods = await loadModules(
      ['good.mjs', 'named.mjs', 'broken.mjs'].map(f => join(dir, f)),
      ctx
    );
    expect(mods.map(m => m.name)).toEqual(['good', 'its own name']);
    expect(mods[0]!.persona).toEqual(['Ann']);
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });
});

describe('uiConfig', () => {
  it('concatenates lists, lets config.ui win on values and leaves projects out', () => {
    const ui = uiConfig(
      [
        { name: 'a', ui: { alerts: 'from the module', commands: [{ label: 'A', ask: 'a' }] } },
        { name: 'b', ui: () => ({ habits: { errorTitle: 'x' } }) },
        {
          name: 'c',
          ui: () => {
            throw new Error('bad ui');
          },
        },
      ],
      {
        alerts: 'from the config',
        projects: ['p'],
        commands: [{ label: 'B', ask: 'b' }],
        habits: { connectTitle: 'y' },
      },
      () => {}
    );
    expect(ui).toEqual({
      alerts: 'from the config',
      commands: [
        { label: 'A', ask: 'a' },
        { label: 'B', ask: 'b' },
      ],
      habits: { errorTitle: 'x', connectTitle: 'y' },
    });
    expect(joinUi({ a: 1 }, null)).toEqual({ a: 1 });
  });
});
