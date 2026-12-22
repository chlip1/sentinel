import { language } from '@shared/locales';

/** Shortens to `n` characters with an ellipsis. */
export const short = (s: string, n = 140): string => (s.length > n ? s.slice(0, n - 1) + '…' : s);

export const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** "a, b and c" */
export const joinList = (xs: string[]): string =>
  xs.length > 1 ? `${xs.slice(0, -1).join(', ')} ${language.and} ${xs.at(-1)}` : xs.join('');

export const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));
