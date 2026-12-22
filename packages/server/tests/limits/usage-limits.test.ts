import { describe, expect, it, vi } from 'vitest';

import type { UsageLimit } from '@shared/protocol';

import { UsageLimitsWatch } from '../../src/limits/usage-limits';
import { limitsFromEvent, limitsFromReport } from '../../src/limits/usage-report';

const MINUTE = 60_000;
const RESET = Date.parse('2026-12-21T16:50:00Z');

const session = (patch: Partial<UsageLimit> = {}): UsageLimit => ({
  kind: 'session',
  scope: null,
  percent: 40,
  resetsAt: RESET,
  severity: 'normal',
  ...patch,
});

describe('limitsFromReport', () => {
  it('reads the rows of a usage report as they are', () => {
    const scope = { model: { display_name: 'Fable' }, surface: null };
    const limits = [
      { kind: 'session', percent: 40, resets_at: '2026-12-21T16:50:00+00:00', scope: null, severity: 'normal' },
      { kind: 'weekly_scoped', percent: 92, resets_at: null, scope, severity: 'critical' },
    ];
    expect(limitsFromReport({ rate_limits: { limits } })).toEqual([
      session(),
      { kind: 'weekly_scoped', scope: 'Fable', percent: 92, resetsAt: null, severity: 'critical' },
    ]);
  });

  it('has nothing to show without a subscription or a report', () => {
    expect(limitsFromReport(undefined)).toBeNull();
    expect(limitsFromReport({ rate_limits: null })).toBeNull();
    expect(limitsFromReport({ rate_limits: { limits: [] } })).toBeNull();
  });
});

describe('limitsFromEvent', () => {
  const event = { unifiedWindows: { five_hour: { utilization: 0.57, resetsAt: RESET / 1000, status: 'allowed' } } };

  it('updates the matching window and keeps the rest', () => {
    const weekly = session({ kind: 'weekly_all', percent: 20 });
    expect(limitsFromEvent(event, [session(), weekly])).toEqual([session({ percent: 57 }), weekly]);
    expect(limitsFromEvent(event, [])).toEqual([session({ percent: 57 })]);
  });

  it('ignores an event without the windows', () => {
    expect(limitsFromEvent({}, [session()])).toBeNull();
    expect(limitsFromEvent(undefined, [])).toBeNull();
  });
});

describe('UsageLimitsWatch', () => {
  const start = RESET - 60 * MINUTE;
  const setup = (read: () => Promise<UsageLimit[] | null>) => {
    const spies = { read: vi.fn(read), changed: vi.fn() };
    const state = { watched: true };
    return { ...spies, state, watch: new UsageLimitsWatch({ ...spies, watched: () => state.watched }) };
  };

  it('reads at most every ten minutes, and only for an open window', async () => {
    const { watch, read, state } = setup(async () => [session()]);
    state.watched = false;
    await watch.tick(start);
    expect(read).not.toHaveBeenCalled();
    state.watched = true;
    for (const minutes of [0, 1, 9, 10]) await watch.tick(start + minutes * MINUTE);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('reads again soon after a window has renewed', async () => {
    const { watch, read } = setup(async () => [session()]);
    await watch.tick(RESET - MINUTE);
    await watch.tick(RESET + 1000);
    expect(read).toHaveBeenCalledTimes(2);
    await watch.tick(RESET + 31_000);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('keeps the last real numbers when a read fails and never invents any', async () => {
    const answers = [null, [session()], null];
    const { watch, changed } = setup(async () => answers.shift()!);
    await watch.tick(start);
    expect(watch.current).toBeNull();
    await watch.tick(start + 10 * MINUTE);
    await watch.tick(start + 20 * MINUTE);
    expect(watch.current!.limits).toEqual([session()]);
    expect(changed).toHaveBeenCalledTimes(1);
  });
});
