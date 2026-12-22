import { language } from '@shared/locales';

export const hasWakeWord = (text: string): boolean => language.wakeWord.test(text);

/** The utterance without the call; unchanged if nothing would be left. */
export const stripWakeWord = (text: string): string => text.replace(language.wakeWord, '').trim() || text;
