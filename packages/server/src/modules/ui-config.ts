import type { UiConfig } from '@shared/protocol';

import type { SentinelModule } from './types';

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);

/** Merges window settings: lists are concatenated, objects merged, other values replaced. */
export function joinUi(a: Json, b: unknown): Json {
  const out: Json = { ...a };
  if (!isObject(b)) return out;
  for (const [k, v] of Object.entries(b)) {
    const prev = out[k];
    if (Array.isArray(v) && Array.isArray(prev)) out[k] = [...prev, ...v];
    else if (isObject(v) && isObject(prev)) out[k] = joinUi(prev, v);
    else out[k] = v;
  }
  return out;
}

/**
 * Window settings: the modules' `ui` hooks first, `config.ui` last, so the config wins on single values and adds
 * to lists. `projects` stays out: the window gets the project list separately.
 */
export function uiConfig(
  modules: (Pick<SentinelModule, 'ui'> & { name: string })[],
  configUi: UiConfig | undefined,
  onError: (module: string, e: Error) => void
): UiConfig {
  let ui: Json = {};
  for (const mod of modules) {
    try {
      ui = joinUi(ui, typeof mod.ui === 'function' ? mod.ui() : mod.ui);
    } catch (e) {
      onError(mod.name, e as Error);
    }
  }
  const { projects: _projects, ...rest } = configUi || {};
  return joinUi(ui, rest) as UiConfig;
}
