/** The language itself: formats, recognition rules and grammar the code needs. */
export const language = {
  code: 'pl',
  /** The language's own name, for the settings. */
  name: 'Polski',
  /** BCP 47 tag for dates and numbers. */
  tag: 'pl-PL',
  currency: 'zł',
  /** Short for "thousand", after an amount divided by 1000. */
  thousands: 'tys.',
  dayMonth: (day: string, month: string) => `${day}.${month}`,
  /** Joins the last two items of a list. */
  and: 'i',
  /** Used when the config names no user. */
  defaultUser: { name: 'użytkownik', genitive: 'użytkownika' },
  /** The Piper voices offered by default; the first one speaks until another is chosen. */
  voices: ['pl_PL-mc_speech-medium', 'pl_PL-darkman-medium', 'pl_PL-gosia-medium'],
  /** "Sentinel, …", "Senti, …", "hej Senti …" and the usual recognition slips ("Centy", "Sentinał"). */
  wakeWord:
    /^\s*(?:hej|hey|ok|okej|halo)?[\s,]*(?:s[ae]nt[iy]|[sc][ae]nt[iy]n(?:el|ał|al|a|e)?)(?=$|[\s,.!?:])[\s,.!?:]*/i,
  /** Abbreviations whose full stop does not end a sentence. */
  abbreviation: /\b(np|tys|mln|mld|ok|r|zł|godz|min|ul|nr|tj|itd|itp|m\.in)\.$/i,
  /** Amounts of money, hidden in phone notifications: "1 200 zł", "30 tys.", "$5", "0,5 BTC". */
  amount:
    /[$€£]\s?\d+(?:[\s.,]\d{3}(?!\d))*(?:[.,]\d+)?|(?<![\d:])\d+(?:[\s.,]\d{3}(?!\d))*(?:[.,]\d+)?\s?(?:(?:tys\.?|tysi\p{L}+|mln|mld|k)?\s?(?:zł(?:ot\p{L}*)?|pln|eur|euro|usd|dolar\p{L}*|btc|[$€£])(?!\p{L})|(?:tys\.|tys(?!\p{L})|tysi\p{L}+|mln|mld))/giu,
  /** Labels of the Mac's own microphone, as the system may name it. */
  builtInMic: /macbook|wbudowan|built-in|internal/i,
};
