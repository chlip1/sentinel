import { existsSync, readdirSync } from 'node:fs';
import { basename, isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import type { SentinelConfig } from '../config';
import type { LoadedModule, ModuleContext, ModuleSetup, SentinelModule } from './types';

/** Module files: `config.modules` (relative to the private folder) or every `<private>/modules/*.mjs` alphabetically. */
export function moduleFiles(config: Pick<SentinelConfig, 'modules'>, privateDir: string | null): string[] {
  if (Array.isArray(config.modules))
    return config.modules.map(m => (isAbsolute(m) ? m : join(privateDir || process.cwd(), m)));
  if (!privateDir) return [];
  const dir = join(privateDir, 'modules');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter(f => f.endsWith('.mjs') && !f.startsWith('_'))
    .sort()
    .map(f => join(dir, f));
}

/** Imports each module and runs its `setup(ctx)`; a module that fails is logged and skipped. */
export async function loadModules(files: string[], ctx: ModuleContext): Promise<LoadedModule[]> {
  const out: LoadedModule[] = [];
  for (const file of files) {
    try {
      const mod = (await import(pathToFileURL(file).href)) as { default?: ModuleSetup | SentinelModule };
      const setup = mod.default;
      const hooks = typeof setup === 'function' ? await setup(ctx) : setup;
      if (hooks) out.push({ name: basename(file, '.mjs'), ...hooks, file });
    } catch (e) {
      console.error(`Sentinel: module not loaded: ${file}: ${(e as Error).stack || (e as Error).message}`);
    }
  }
  return out;
}
