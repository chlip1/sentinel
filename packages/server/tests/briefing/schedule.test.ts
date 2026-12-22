import { describe, expect, it } from 'vitest';

import { cleanDays, dueBriefing, isTimeZone, localClock, parseTime } from '../../src/briefing/schedule';
import type { BriefingPlan } from '../../src/briefing/schedule';

const WARSAW = 'Europe/Warsaw';
const plan = (patch: Partial<BriefingPlan> = {}): BriefingPlan => ({
  enabled: true,
  time: '07:30',
  days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
  timeZone: WARSAW,
  catchUpHours: 5,
  ...patch,
});
const at = (iso: string) => Date.parse(iso);

describe('briefing time', () => {
  it('reads HH:MM and nothing else', () => {
    expect([parseTime('07:30'), parseTime('00:00'), parseTime('23:59')]).toEqual([450, 0, 1439]);
    for (const wrong of ['7:30', '24:00', '07:60', '0730', '', null, 730]) expect(parseTime(wrong)).toBeNull();
  });

  it('keeps known days in the week order, each once', () => {
    expect(cleanDays(['sun', 'mon', 'mon', 'xyz', 3])).toEqual(['mon', 'sun']);
    expect(cleanDays('mon')).toEqual([]);
  });

  it('knows real time zones', () => {
    expect([isTimeZone(WARSAW), isTimeZone('Mars/Olympus'), isTimeZone(''), isTimeZone(null)]).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });
});

describe('the clock in Europe/Warsaw', () => {
  it('is one hour ahead of UTC in winter and two in summer', () => {
    expect(localClock(at('2026-12-22T06:30:00Z'), WARSAW)).toEqual({
      date: '2026-12-22',
      weekday: 'tue',
      minutes: 450,
    });
    expect(localClock(at('2026-07-01T05:30:00Z'), WARSAW)).toEqual({
      date: '2026-07-01',
      weekday: 'wed',
      minutes: 450,
    });
  });

  it('starts the next day at local midnight, not at UTC midnight', () => {
    expect(localClock(at('2026-12-22T23:30:00Z'), WARSAW)).toEqual({ date: '2026-12-23', weekday: 'wed', minutes: 30 });
  });
});

describe('when the briefing is due', () => {
  it('comes at the set time and not a minute before', () => {
    expect(dueBriefing(at('2026-12-22T06:29:00Z'), plan(), null)).toBeNull();
    expect(dueBriefing(at('2026-12-22T06:30:00Z'), plan(), null)).toEqual({ date: '2026-12-22', late: false });
  });

  it('follows the clock over the change to summer and back', () => {
    expect(dueBriefing(at('2026-03-29T05:29:00Z'), plan(), null)).toBeNull();
    expect(dueBriefing(at('2026-03-29T05:30:00Z'), plan(), null)).toEqual({ date: '2026-03-29', late: false });
    expect(dueBriefing(at('2026-10-25T06:29:00Z'), plan(), null)).toBeNull();
    expect(dueBriefing(at('2026-10-25T06:30:00Z'), plan(), null)).toEqual({ date: '2026-10-25', late: false });
  });

  it('comes late once when the Mac slept through the time, within the catch-up', () => {
    expect(dueBriefing(at('2026-12-22T08:15:00Z'), plan(), '2026-12-21')).toEqual({ date: '2026-12-22', late: true });
    expect(dueBriefing(at('2026-12-22T11:29:00Z'), plan(), '2026-12-21')).toEqual({ date: '2026-12-22', late: true });
    expect(dueBriefing(at('2026-12-22T11:30:00Z'), plan(), '2026-12-21')).toBeNull();
    expect(dueBriefing(at('2026-12-22T08:15:00Z'), plan({ catchUpHours: 0 }), null)).toBeNull();
  });

  it('comes once a day', () => {
    expect(dueBriefing(at('2026-12-22T07:00:00Z'), plan(), '2026-12-22')).toBeNull();
    expect(dueBriefing(at('2026-12-23T06:30:00Z'), plan(), '2026-12-22')).toEqual({ date: '2026-12-23', late: false });
  });

  it('comes only on the chosen days and only when on', () => {
    const weekdays = plan({ days: ['mon', 'tue', 'wed', 'thu', 'fri'] });
    expect(dueBriefing(at('2026-12-26T06:30:00Z'), weekdays, null)).toBeNull();
    expect(dueBriefing(at('2026-12-28T06:30:00Z'), weekdays, null)).not.toBeNull();
    expect(dueBriefing(at('2026-12-22T06:30:00Z'), plan({ days: [] }), null)).toBeNull();
    expect(dueBriefing(at('2026-12-22T06:30:00Z'), plan({ enabled: false }), null)).toBeNull();
    expect(dueBriefing(at('2026-12-22T06:30:00Z'), plan({ time: 'soon' }), null)).toBeNull();
  });

  it('never carries a missed late briefing past midnight', () => {
    const late = plan({ time: '23:50' });
    expect(dueBriefing(at('2026-12-22T22:55:00Z'), late, null)).toEqual({ date: '2026-12-22', late: false });
    expect(dueBriefing(at('2026-12-22T23:10:00Z'), late, null)).toBeNull();
  });
});
