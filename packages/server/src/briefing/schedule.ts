import { WEEKDAYS } from '@shared/protocol';
import type { Weekday } from '@shared/protocol';

/** When the briefing comes: the window's settings over the config's defaults. */
export interface BriefingPlan {
  enabled: boolean;
  /** `HH:MM` */
  time: string;
  days: Weekday[];
  /** An IANA zone; `null` is the system's own. */
  timeZone: string | null;
  catchUpHours: number;
}

/** A moment as the clock on the wall shows it in one time zone. */
export interface LocalClock {
  /** `YYYY-MM-DD` */
  date: string;
  weekday: Weekday;
  /** Minutes since local midnight. */
  minutes: number;
}

export interface DueBriefing {
  date: string;
  /** It comes later than planned, e.g. because the Mac slept through the time. */
  late: boolean;
}

const DAY_MINUTES = 24 * 60;
/** The shortest stretch in which a missed briefing still comes. */
const MIN_CATCH_UP_MINUTES = 15;
/** A briefing this many minutes after its time counts as late. */
const LATE_AFTER_MINUTES = 10;

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Minutes since midnight of an `HH:MM` time, or `null` when it is not one. */
export function parseTime(time: unknown): number | null {
  const m = typeof time === 'string' ? TIME.exec(time) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export const isWeekday = (v: unknown): v is Weekday => typeof v === 'string' && WEEKDAYS.includes(v as Weekday);

/** Known days in the week's order, each once; anything else is dropped. */
export const cleanDays = (days: unknown): Weekday[] =>
  Array.isArray(days) ? WEEKDAYS.filter(d => days.includes(d)) : [];

export function isTimeZone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || !zone) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

const SHORT_DAYS: Record<string, Weekday> = {
  Mon: 'mon',
  Tue: 'tue',
  Wed: 'wed',
  Thu: 'thu',
  Fri: 'fri',
  Sat: 'sat',
  Sun: 'sun',
};

export function localClock(now: number, timeZone: string | null): LocalClock {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone ?? undefined,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(now))
      .map(p => [p.type, p.value])
  ) as Record<string, string>;
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: SHORT_DAYS[parts.weekday!]!,
    minutes: (Number(parts.hour) % 24) * 60 + Number(parts.minute),
  };
}

/**
 * The briefing due at `now`, or `null`: not on, not one of the days, before the time, already given that day
 * (`last` is the local date of the last one), or missed for longer than the catch-up allows. A missed briefing never
 * comes past midnight, so the next day starts clean.
 */
export function dueBriefing(now: number, plan: BriefingPlan, last: string | null): DueBriefing | null {
  const at = parseTime(plan.time);
  if (!plan.enabled || at === null) return null;
  const clock = localClock(now, plan.timeZone);
  if (last && last >= clock.date) return null;
  if (!plan.days.includes(clock.weekday) || clock.minutes < at) return null;
  const window = Math.max(plan.catchUpHours * 60, MIN_CATCH_UP_MINUTES);
  if (clock.minutes >= Math.min(at + window, DAY_MINUTES)) return null;
  return { date: clock.date, late: clock.minutes - at >= LATE_AFTER_MINUTES };
}
