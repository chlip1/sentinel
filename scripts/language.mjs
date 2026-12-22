// Sentinel's language, readable also before there is a build: the choice made in the window, then config.local.json,
// then the private config, like the server. Run by the shell scripts it prints it; the desktop app imports it.
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(import.meta.url);
const ROOT = fileURLToPath(new URL('..', import.meta.url));

function languageIn(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, '')).language;
  } catch {
    return undefined;
  }
}

/** Reads the files again on every call. */
export function readLanguage(env = process.env) {
  const files = [
    join(env.SENTINEL_DATA || join(ROOT, 'data'), 'settings.json'),
    join(ROOT, 'config.local.json'),
    join(env.SENTINEL_PRIVATE || join(ROOT, '..', 'sentinel-private'), 'config.json'),
  ];
  return files.map(languageIn).find(Boolean) ?? 'pl';
}

function isRunDirectly() {
  try {
    return realpathSync(process.argv[1]) === SCRIPT;
  } catch {
    return false;
  }
}

if (isRunDirectly()) console.log(readLanguage());
