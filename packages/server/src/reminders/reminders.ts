import type { Reminder, ReminderRequest } from '@shared/protocol';

import type { JsonStore } from '../store/json-store';

const FILE = 'reminders.json';
const DAY_MS = 86_400_000;
const PAST_GRACE_MS = 60_000;

/** When a reminder request is due: `at` (ISO, local time) or `in_minutes` from now; `null` when invalid or past. */
export function dueTime(req: Partial<ReminderRequest>, now = Date.now()): number | null {
  const at = req.at ? Date.parse(req.at) : now + Number(req.in_minutes || 0) * 60_000;
  return !at || isNaN(at) || at < now - PAST_GRACE_MS ? null : at;
}

export interface ReminderEvents {
  /** The list of pending reminders changed. */
  changed(list: Reminder[]): void;
  fire(reminder: Reminder): void;
}

/** Spoken reminders with a macOS notification; fired ones are kept for a day, then dropped. */
export class Reminders {
  private readonly items: Reminder[];

  constructor(
    private readonly store: JsonStore,
    private readonly on: ReminderEvents
  ) {
    this.items = store.load<Reminder[]>(FILE, []);
  }

  pending(): Reminder[] {
    return this.items.filter(r => !r.fired);
  }

  add(text: string, at: number): Reminder {
    const r: Reminder = { id: Math.random().toString(36).slice(2, 7), text, at, fired: false };
    this.items.push(r);
    this.store.save(FILE, this.items);
    this.on.changed(this.pending());
    return r;
  }

  remove(id: string): boolean {
    const i = this.items.findIndex(r => r.id === id);
    if (i >= 0) this.items.splice(i, 1);
    this.store.save(FILE, this.items);
    this.on.changed(this.pending());
    return i >= 0;
  }

  /** Fires what is due; called every few seconds. */
  tick(now = Date.now()): void {
    let changed = false;
    for (const r of this.items) {
      if (!r.fired && r.at <= now) {
        r.fired = true;
        changed = true;
        this.on.fire(r);
      }
    }
    if (!changed) return;
    this.store.save(
      FILE,
      this.items.filter(r => !r.fired || now - r.at < DAY_MS)
    );
    this.on.changed(this.pending());
  }
}
