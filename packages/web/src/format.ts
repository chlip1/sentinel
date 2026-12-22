import { language, webText } from '@shared/locales';

type Num = number | null | undefined;

const bad = (v: Num): v is null | undefined => v == null || isNaN(v);

/** A number in the user's locale with `d` decimals; "—" for no value. */
export const formatNumber = (v: Num, d = 0): string =>
  bad(v) ? '—' : v.toLocaleString(language.tag, { minimumFractionDigits: d, maximumFractionDigits: d });

/** A signed percentage of a fraction: 0.012 → "+1.2%". */
export const pct = (v: Num, d = 1): string =>
  bad(v)
    ? '—'
    : (v > 0 ? '+' : v < 0 ? '−' : '') +
      Math.abs(v * 100).toLocaleString(language.tag, { minimumFractionDigits: d, maximumFractionDigits: d }) +
      '%';

/** A signed amount of money. */
export const signed = (v: number): string =>
  (v > 0 ? '+' : v < 0 ? '−' : '') + formatNumber(Math.abs(v)) + ' ' + language.currency;

/** CSS class for a gain or a loss. */
export const tone = (v: number | null | undefined): 'up' | 'down' | '' => (v! > 0 ? 'up' : v! < 0 ? 'down' : '');

/** "42 s", "5 min", "1 h 05 min" */
export const ago = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60
    ? `${s} s`
    : s < 3600
      ? `${Math.floor(s / 60)} min`
      : `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} min`;
};

/** Time to a moment ahead, to the minute: "42 min", "1 h 05 min", "2 d 16 h". */
export const timeLeft = (ms: number): string => {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;
  return `${Math.floor(minutes / 1440)} d ${Math.floor((minutes % 1440) / 60)} h`;
};

/** A stopwatch: "04:09" or "1:04:09". */
export const clockOf = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${mm}:${ss}` : `${mm}:${ss}`;
};

/** How long ago a Unix time (seconds) was: "5 min ago", "3 days ago". */
export const relTime = (sec: number): string => {
  const d = Math.max(0, Date.now() / 1000 - sec);
  if (d < 3600) return webText.time.minutesAgo(Math.max(1, Math.round(d / 60)));
  if (d < 86400) return webText.time.hoursAgo(Math.round(d / 3600));
  if (d < 86400 * 14) return webText.time.daysAgo(Math.round(d / 86400));
  return webText.time.weeksAgo(Math.round(d / 604800));
};

export const sameDay = (t: number): boolean => new Date(t).toDateString() === new Date().toDateString();

/** The first line of a markdown result without heading or list marks, for a one-line summary. */
export const firstLine = (s: unknown = ''): string => {
  const lines = String(s)
    .split('\n')
    .map(x => x.trim())
    .filter(Boolean);
  const body = lines.find(x => !/^#/.test(x)) || lines[0] || '';
  return body
    .replace(/[#*_`>]/g, '')
    .replace(/^[-•]\s*/, '')
    .trim();
};

/** "2026-03-31" → "31.03", or as the language writes it. */
export const dayMonth = (isoDate: string): string => {
  const [, month = '', day = ''] = isoDate.split('-');
  return language.dayMonth(day, month);
};
