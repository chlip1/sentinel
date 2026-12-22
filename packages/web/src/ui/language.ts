import { isLanguage, language } from '@shared/locales';

const ASKED_KEY = 'sentinel.reloadedFor';

/**
 * The page, the stylesheet and the scripts come in one language, so a window reloads when the server speaks
 * another one. Only once per change: a page that still comes in the old language is better than a reload loop.
 */
export function followLanguage(code: unknown): boolean {
  if (!isLanguage(code) || code === language.code) {
    sessionStorage.removeItem(ASKED_KEY);
    return false;
  }
  if (sessionStorage.getItem(ASKED_KEY) === code) return false;
  sessionStorage.setItem(ASKED_KEY, code);
  location.reload();
  return true;
}
