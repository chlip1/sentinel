import { describe, expect, it } from 'vitest';

import type { UsageLimits } from '@shared/protocol';

import type { QueueConfig } from '../../src/config';
import type { MemoryState } from '../../src/platform';
import { ResourceMonitor } from '../../src/workers/resources';

const NOW = 1_000_000;

function monitor(state: {
  memory?: MemoryState | null;
  load?: number;
  usage?: UsageLimits | null;
  config?: Partial<QueueConfig>;
}) {
  let reads = 0;
  const m = new ResourceMonitor({
    config: () => ({ minFreeMemory: 10, maxLoadPerCore: 1.5, maxLimitPercent: 90, ...state.config }),
    usage: () => state.usage ?? null,
    memory: async () => {
      reads++;
      return state.memory ?? null;
    },
    load: () => state.load ?? 0.2,
  });
  return { m, reads: () => reads };
}

const limit = (kind: string, percent: number, resetsAt: number | null) => ({
  kind,
  scope: null,
  percent,
  resetsAt,
  severity: 'normal' as const,
});

describe('ResourceMonitor', () => {
  it('lets agents start when nothing is short', async () => {
    const { m } = monitor({ memory: { pressure: 'warn', freePercent: 30 } });
    await m.refresh(NOW);
    expect(m.blocker(NOW)).toBeNull();
  });

  it('holds them on low free memory or critical pressure', async () => {
    const low = monitor({ memory: { pressure: 'normal', freePercent: 6 } });
    await low.m.refresh(NOW);
    expect(low.m.blocker(NOW)).toEqual({ kind: 'memory', freePercent: 6 });
    const critical = monitor({ memory: { pressure: 'critical', freePercent: 40 } });
    await critical.m.refresh(NOW);
    expect(critical.m.blocker(NOW)).toEqual({ kind: 'memory', freePercent: 40 });
    const off = monitor({ memory: { pressure: 'critical', freePercent: 1 }, config: { minFreeMemory: 0 } });
    await off.m.refresh(NOW);
    expect(off.m.blocker(NOW)).toBeNull();
  });

  it('reads memory at most every few seconds', async () => {
    const { m, reads } = monitor({});
    await m.refresh(NOW);
    await m.refresh(NOW + 1000);
    await m.refresh(NOW + 6000);
    expect(reads()).toBe(2);
  });

  it('holds them on a busy processor', () => {
    expect(monitor({ load: 2.345 }).m.blocker(NOW)).toEqual({ kind: 'cpu', load: 2.35 });
    expect(monitor({ load: 9, config: { maxLoadPerCore: 0 } }).m.blocker(NOW)).toBeNull();
  });

  it('holds them close to a subscription limit that has not renewed yet', () => {
    const usage = (limits: ReturnType<typeof limit>[]) => ({ at: NOW, limits });
    expect(
      monitor({
        usage: usage([
          limit('session', 40, NOW + 1),
          limit('weekly_all', 95, NOW + 9),
          limit('weekly_scoped', 91, null),
        ]),
      }).m.blocker(NOW)
    ).toEqual({ kind: 'limit', limit: 'weekly_all', percent: 95, resetsAt: NOW + 9 });
    expect(monitor({ usage: usage([limit('session', 99, NOW - 1)]) }).m.blocker(NOW)).toBeNull();
    expect(
      monitor({ usage: usage([limit('session', 99, NOW + 1)]), config: { maxLimitPercent: 0 } }).m.blocker(NOW)
    ).toBeNull();
  });
});
