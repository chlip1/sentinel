import { describe, expect, it } from 'vitest';

import type { Reminder } from '@shared/protocol';

import { dueTime, Reminders } from '../../src/reminders/reminders';
import { memoryStore } from '../helpers';

describe('dueTime', () => {
  const now = Date.parse('2026-12-20T10:00:00');

  it('takes minutes from now or a local time', () => {
    expect(dueTime({ in_minutes: 20 }, now)).toBe(now + 20 * 60_000);
    expect(dueTime({ at: '2026-12-21T09:00' }, now)).toBe(Date.parse('2026-12-21T09:00'));
  });

  it('refuses invalid and past times, allowing a minute of slack', () => {
    expect(dueTime({ at: 'tomorrow' }, now)).toBeNull();
    expect(dueTime({ at: '2026-12-20T09:00' }, now)).toBeNull();
    expect(dueTime({ at: '2026-12-20T09:59:30' }, now)).not.toBeNull();
  });
});

describe('Reminders', () => {
  it('fires what is due once and reports the pending list', () => {
    const store = memoryStore();
    const fired: string[] = [];
    const lists: Reminder[][] = [];
    const reminders = new Reminders(store, { fire: r => fired.push(r.text), changed: l => lists.push(l) });
    const now = Date.now();
    reminders.add('now', now - 1000);
    reminders.add('later', now + 3_600_000);
    reminders.tick(now);
    reminders.tick(now);
    expect(fired).toEqual(['now']);
    expect(reminders.pending().map(r => r.text)).toEqual(['later']);
    expect(lists.at(-1)!.map(r => r.text)).toEqual(['later']);
  });

  it('removes by id and says whether it existed', () => {
    const reminders = new Reminders(memoryStore(), { fire: () => {}, changed: () => {} });
    const r = reminders.add('x', Date.now() + 60_000);
    expect(reminders.remove(r.id)).toBe(true);
    expect(reminders.remove(r.id)).toBe(false);
  });
});
