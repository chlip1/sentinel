import type { UsageLimit, UsageLimits } from '@shared/protocol';

import { limitsFromEvent } from './usage-report';
import type { RateLimitInfo } from './usage-report';

const READ_EVERY_MS = 10 * 60_000;
/** The soonest a read may follow another one, e.g. after a window has renewed. */
const RETRY_MS = 60_000;

export interface UsageLimitsOptions {
  read: () => Promise<UsageLimit[] | null>;
  /** Whether anybody is looking; without a window nothing is read. */
  watched: () => boolean;
  changed: (limits: UsageLimits) => void;
}

/**
 * How much of the Claude subscription is used: read from Claude Code every ten minutes while a window is open, and
 * kept current in between by the rate limit events of the brain and the agents. `current` stays `null` until there
 * is a real reading.
 */
export class UsageLimitsWatch {
  current: UsageLimits | null = null;
  private triedAt = -Infinity;
  private reading = false;

  constructor(private readonly o: UsageLimitsOptions) {}

  /** Called often; reads only when the data is due or a window has renewed since the last reading. */
  async tick(now = Date.now()): Promise<void> {
    if (this.reading || !this.o.watched()) return;
    const renewed = this.current?.limits.some(l => l.resetsAt !== null && l.resetsAt <= now) ?? false;
    if (now - this.triedAt < (renewed ? RETRY_MS : READ_EVERY_MS)) return;
    this.triedAt = now;
    this.reading = true;
    try {
      const limits = await this.o.read();
      if (limits) this.set(limits);
    } finally {
      this.reading = false;
    }
  }

  onEvent(info: RateLimitInfo | undefined): void {
    const limits = limitsFromEvent(info, this.current?.limits ?? []);
    if (limits) this.set(limits);
  }

  private set(limits: UsageLimit[]) {
    this.current = { at: Date.now(), limits };
    this.o.changed(this.current);
  }
}
