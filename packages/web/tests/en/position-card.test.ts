import { beforeAll, describe, expect, it, vi } from 'vitest';

import { setLanguage } from '@shared/locales';
import type { PositionCard } from '@shared/protocol';

const load = () => import('../../src/ui/position-card');
let card: Awaited<ReturnType<typeof load>>;

beforeAll(async () => {
  setLanguage('en');
  vi.stubGlobal('location', { search: '' });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  card = await load();
});

const plain = (html: string) =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

describe('the position card', () => {
  it('formats prices, amounts and dates', () => {
    expect(card.cardPrice(1234, 'EUR')).toBe('1,234.00 €');
    expect(card.cardPrice(5.1234, 'EUR')).toBe('5.1234 €');
    expect(card.cardAmount(12345, 'PLN')).toBe('12,345 PLN');
    expect(card.compactAmount(12_340_000_000, 'PLN')).toBe('12.34bn PLN');
    expect(card.cardDate('2026-11-04')).toBe('04/11/2026');
    expect(card.cardDate('2026-12-18T15:15')).toBe('18/12/2026, 15:15');
  });

  it('shows the source and date of figures, and says when there are none', () => {
    const source = { name: 'Exchange', url: 'https://example.com', at: '2026-12-18', report: '2026/Q3' };
    const data: PositionCard = {
      t: 'AAA',
      name: 'Alfa',
      metrics: {
        source: [source, { name: 'Own records' }],
        data: [
          { key: 'pe', label: 'x', value: 11.25, unit: 'ratio' },
          { key: 'other', label: 'Own <label>', value: 0.1234, unit: 'share' },
        ],
      },
      dividends: { source, data: null },
      news: { source, data: null, failed: true },
    };
    const html = card.cardSections(data);
    const text = plain(html);
    expect(text).toContain('Price / earnings (P/E) 11.25');
    expect(html).toContain('Own &lt;label&gt;');
    expect(text).toContain('12.34%');
    expect(text).toContain('source: Exchange · data from 18/12/2026 · report 2026/Q3 source: Own records');
    expect(text).toContain('Dividends per share, gross no data source: Exchange');
    expect(text).toContain('News no data · the source could not be read');
    expect(text).not.toContain('52-week range');
  });

  it('never turns a script address into a link', () => {
    const html = card.cardSections({
      t: 'AAA',
      name: 'Alfa',
      news: { data: [{ at: '2026-12-18T10:00', title: '<b>x</b>', url: 'javascript:alert(1)' }] },
    });
    expect(html).not.toContain('javascript:');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
  });
});
