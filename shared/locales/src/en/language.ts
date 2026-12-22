import type { language as Shape } from '../pl/language';

/** English with European habits: a 24-hour clock and the day before the month. */
export const language: typeof Shape = {
  code: 'en',
  name: 'English',
  tag: 'en-GB',
  currency: 'PLN',
  thousands: 'k',
  dayMonth: (day, month) => `${day}/${month}`,
  and: 'and',
  defaultUser: { name: 'the user', genitive: 'the user' },
  /** All free to use: public domain (john, kristin) and CC0 (joe). */
  voices: ['en_US-john-medium', 'en_US-joe-medium', 'en_US-kristin-medium'],
  /** "Sentinel, …", "Senti, …", "hey Senti …" and the usual recognition slips ("A Sentinel", "Centinel", "Senty"). */
  wakeWord:
    /^\s*(?:hey|hi|hello|a|ok|okay)?[\s,]*(?:s[ae]nt(?:i|y|ie)|[sc][ae]nt[aeiy]n(?:el|al|ell|le))(?=$|[\s,.!?:])[\s,.!?:]*/i,
  abbreviation: /\b(e\.g|i\.e|etc|vs|approx|no|mr|mrs|ms|dr|st|jr|sr|inc|ltd|min|hr|hrs|fig|a\.m|p\.m)\.$/i,
  amount:
    /[$€£]\s?\d+(?:[\s.,]\d{3}(?!\d))*(?:[.,]\d+)?(?:\s?(?:k|m|bn|thousand|million)\b)?|(?<![\d:])\d+(?:[\s.,]\d{3}(?!\d))*(?:[.,]\d+)?\s?(?:k|m|bn|thousand|million)?\s?(?:pln|zloty|eur|euros?|usd|dollars?|gbp|btc|[$€£])(?!\p{L})/giu,
  builtInMic: /macbook|wbudowan|built-in|internal/i,
};
