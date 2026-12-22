import { language } from '@shared/locales';

const END = /[.!?…:](?=\s)/g;
const MIN_SENTENCE = 12;

/**
 * Where the first speakable piece of `buf` ends: after a newline, or after sentence punctuation followed by
 * whitespace that is not a decimal or time ("3.5", "12:30"), not an abbreviation ("e.g.") and not
 * a fragment shorter than 12 characters. -1 when no piece is complete yet.
 */
export function sentenceEnd(buf: string): number {
  const nl = buf.indexOf('\n');
  if (nl >= 0) return nl + 1;
  const re = new RegExp(END);
  let match;
  while ((match = re.exec(buf))) {
    const end = match.index + 1;
    const before = buf.slice(0, end);
    if (/\d[.:]$/.test(before) && /^\s*\d/.test(buf.slice(end))) continue;
    if (language.abbreviation.test(before)) continue;
    if (before.trim().length < MIN_SENTENCE) continue;
    return end;
  }
  return -1;
}

/** Lines that are never read aloud: table rows and horizontal rules. Code fences are handled by the speaker. */
export const isUnspeakable = (line: string): boolean => !line || line.startsWith('|') || /^[-=*_]{3,}$/.test(line);
