import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { serverText } from '@shared/locales';

import { Recovery } from '../../src/health/recovery';

let log: string[];
let notify: ReturnType<typeof vi.fn<(title: string, text: string) => void>>;
const make = (o: Partial<ConstructorParameters<typeof Recovery>[0]> = {}) =>
  new Recovery({ part: () => 'part', log: t => log.push(t), notify, maxAttempts: 3, stableMs: 1000, ...o });

beforeEach(() => {
  vi.useFakeTimers();
  log = [];
  notify = vi.fn<(title: string, text: string) => void>();
});
afterEach(() => vi.useRealTimers());

describe('Recovery', () => {
  it('waits twice as long before every next try, up to the longest pause', () => {
    const r = make({ firstDelayMs: 1000, maxDelayMs: 5000 });
    expect([1, 2, 3, 4, 5].map(n => r.delay(n))).toEqual([1000, 2000, 4000, 5000, 5000]);
  });

  it('retries after the pause and logs every try', () => {
    const r = make();
    const retry = vi.fn();
    r.failed('boom', retry);
    expect(log).toEqual([serverText.health.restarting('part', 'boom', 1, 3, 1)]);
    vi.advanceTimersByTime(999);
    expect(retry).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(retry).toHaveBeenCalledOnce();
    r.failed('boom', retry);
    vi.advanceTimersByTime(2000);
    expect(retry).toHaveBeenCalledTimes(2);
    expect(notify).not.toHaveBeenCalled();
  });

  it('plans one retry at a time', () => {
    const r = make();
    const retry = vi.fn();
    r.failed('a', retry);
    r.failed('b', retry);
    expect(r.attempts).toBe(1);
    vi.runAllTimers();
    expect(retry).toHaveBeenCalledOnce();
  });

  it('gives up after the limit with one notification, and stays quiet after that', () => {
    const r = make();
    const retry = vi.fn();
    for (let i = 0; i < 6; i++) {
      r.failed('boom', retry);
      vi.runAllTimers();
    }
    expect(retry).toHaveBeenCalledTimes(3);
    expect(r.gaveUp).toBe(true);
    expect(log.at(-1)).toBe(serverText.health.gaveUp('part', 3));
    expect(notify).toHaveBeenCalledOnce();
    expect(notify.mock.calls[0]![0]).toBe(serverText.health.notification);
    r.ok();
    expect(notify).toHaveBeenCalledOnce();
    expect(log.at(-1)).toBe(serverText.health.recovered('part', 3));
  });

  it('counts a part that keeps running after a start as working again, with one notification', () => {
    const r = make();
    r.failed('boom', () => r.started());
    vi.advanceTimersByTime(1000);
    expect(r.attempts).toBe(1);
    vi.advanceTimersByTime(999);
    expect(notify).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(r.attempts).toBe(0);
    expect(notify).toHaveBeenCalledOnce();
    expect(notify.mock.calls[0]![1]).toBe('Part' + serverText.health.recovered('part', 1).slice(4));
  });

  it('keeps counting when the part fails again before it is stable', () => {
    const r = make();
    const retry = vi.fn(() => r.started());
    r.failed('boom', retry);
    vi.advanceTimersByTime(1000);
    vi.advanceTimersByTime(500);
    r.failed('boom', retry);
    expect(r.attempts).toBe(2);
    vi.advanceTimersByTime(10_000);
    expect(notify).toHaveBeenCalledOnce();
  });

  it('does nothing for a start or an answer without a failure', () => {
    const r = make();
    r.started();
    r.ok();
    vi.runAllTimers();
    expect(log).toEqual([]);
    expect(notify).not.toHaveBeenCalled();
  });

  it('plans nothing after dispose', () => {
    const r = make();
    const retry = vi.fn();
    r.failed('boom', retry);
    r.dispose();
    vi.runAllTimers();
    expect(retry).not.toHaveBeenCalled();
  });
});
