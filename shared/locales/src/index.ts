import type { LanguageCode } from '@shared/protocol';

import { en } from './en';
import { pl } from './pl';

export { reviewComment } from './en/review-comment';
export type { CommentFacts, CommentPlace } from './en/review-comment';
export { savedTaskStatus } from './pl';
export { fillTemplate } from './template';
export type { ReviewPromptFacts } from './pl/review';

export type Locale = typeof pl;

export const LOCALES: Record<LanguageCode, Locale> = { pl, en };

export const DEFAULT_LANGUAGE: LanguageCode = 'pl';

export const isLanguage = (code: unknown): code is LanguageCode =>
  typeof code === 'string' && Object.hasOwn(LOCALES, code);

/** The page is built once per language, so the window's scripts start in the language of their page. */
function pageLanguage(): LanguageCode {
  const { document } = globalThis as { document?: { documentElement: { lang: string } } };
  const code = document?.documentElement.lang;
  return isLanguage(code) ? code : DEFAULT_LANGUAGE;
}

/**
 * The texts of the current language. `setLanguage` replaces them, so code that outlives a language change (the
 * server) reads them when it needs them instead of keeping a part in a constant.
 */
export let { desktopText, language, mcpText, personaText, reviewText, serverText, webText }: Locale =
  LOCALES[pageLanguage()];

export function setLanguage(code: LanguageCode): void {
  ({ desktopText, language, mcpText, personaText, reviewText, serverText, webText } = LOCALES[code]);
}
