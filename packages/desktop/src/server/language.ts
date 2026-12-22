import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { DEFAULT_LANGUAGE, isLanguage } from '@shared/locales';
import type { LanguageCode } from '@shared/protocol';

/**
 * The language a Sentinel folder is set to, read the way its own scripts do (`scripts/language.mjs`), so it is known
 * before the server answers. Once the window is loaded, the language of its page counts.
 */
export async function sentinelLanguage(root: string | null): Promise<LanguageCode> {
  if (!root) return DEFAULT_LANGUAGE;
  try {
    const script = pathToFileURL(join(root, 'scripts', 'language.mjs')).href;
    const { readLanguage } = (await import(/* @vite-ignore */ script)) as { readLanguage: () => unknown };
    const code = readLanguage();
    return isLanguage(code) ? code : DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}
