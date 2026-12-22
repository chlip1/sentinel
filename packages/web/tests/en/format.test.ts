import { beforeAll, describe, expect, it } from 'vitest';

import { setLanguage } from '@shared/locales';

import { dayMonth, formatNumber, pct, relTime, signed } from '../../src/format';

beforeAll(() => setLanguage('en'));

describe('format in English', () => {
  it('formats numbers, money and dates', () => {
    expect(formatNumber(214600)).toBe('214,600');
    expect(pct(0.0123, 1)).toBe('+1.2%');
    expect(signed(-1234)).toBe('−1,234 PLN');
    expect(dayMonth('2026-03-31')).toBe('31/03');
    expect(relTime(Date.now() / 1000 - 86_400)).toBe('1 day ago');
  });
});
