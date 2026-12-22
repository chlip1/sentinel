import { describe, expect, it } from 'vitest';

import { gridValues, nearestIndex } from '../src/render/price-chart';

describe('gridValues', () => {
  it('gives round values inside the range', () => {
    expect(gridValues(880, 1360)).toEqual([1000, 1200]);
    expect(gridValues(3.9, 8.4)).toEqual([4, 6, 8]);
    expect(gridValues(0, 100)).toEqual([0, 25, 50, 75, 100]);
  });

  it('always has a line, also for a flat price', () => {
    expect(gridValues(5, 5)).toEqual([5]);
    for (const [min, max] of [
      [1, 1.01],
      [99.9, 100.2],
      [21.5, 190],
      [0.0011, 0.0019],
    ] as const) {
      const values = gridValues(min, max);
      expect(values.length).toBeGreaterThanOrEqual(2);
      expect(values.length).toBeLessThanOrEqual(5);
      expect(values.every(v => v >= min - 1e-9 && v <= max + 1e-9)).toBe(true);
    }
  });
});

describe('nearestIndex', () => {
  it('finds the point under the pointer and stays on the chart', () => {
    expect(nearestIndex(50, 50, 100, 11)).toBe(0);
    expect(nearestIndex(104, 50, 100, 11)).toBe(5);
    expect(nearestIndex(0, 50, 100, 11)).toBe(0);
    expect(nearestIndex(900, 50, 100, 11)).toBe(10);
    expect(nearestIndex(80, 50, 100, 1)).toBe(0);
  });
});
