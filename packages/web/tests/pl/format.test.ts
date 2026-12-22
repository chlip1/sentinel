import { describe, expect, it } from 'vitest';

import {
  ago,
  clockOf,
  dayMonth,
  firstLine,
  formatNumber,
  pct,
  relTime,
  signed,
  timeLeft,
  tone,
} from '../../src/format';

const nbsp = (s: string) => s.replace(/\u00a0/g, ' ');

describe('format', () => {
  it('formats numbers and money', () => {
    expect(nbsp(formatNumber(214600))).toBe('214 600');
    expect(formatNumber(1.5, 2)).toBe('1,50');
    expect(formatNumber(null)).toBe('—');
    expect(pct(0.0123, 1)).toBe('+1,2%');
    expect(pct(-0.5, 0)).toBe('−50%');
    expect(nbsp(signed(-12345))).toBe('−12 345 zł');
    expect(signed(-1234)).toBe('−1234 zł');
    expect(tone(-1)).toBe('down');
  });

  it('formats durations', () => {
    expect(ago(42_000)).toBe('42 s');
    expect(ago(3_900_000)).toBe('1 h 05 min');
    expect(clockOf(249_000)).toBe('04:09');
    expect(clockOf(3_849_000)).toBe('1:04:09');
  });

  it('says how much time is left', () => {
    expect(timeLeft(20_000)).toBe('1 min');
    expect(timeLeft(107 * 60_000)).toBe('1 h 47 min');
    expect(timeLeft(64 * 3_600_000)).toBe('2 d 16 h');
  });

  it('says how long ago something was', () => {
    const secondsAgo = (s: number) => relTime(Date.now() / 1000 - s);
    expect(secondsAgo(10)).toBe('1 min temu');
    expect(secondsAgo(7200)).toBe('2 h temu');
    expect(secondsAgo(3 * 86_400)).toBe('3 dni temu');
    expect(secondsAgo(21 * 86_400)).toBe('3 tyg. temu');
  });

  it('summarises a markdown result in one line', () => {
    expect(firstLine('## Wynik\n\n- **Zrobione** wszystko')).toBe('Zrobione wszystko');
    expect(dayMonth('2026-03-31')).toBe('31.03');
  });
});
