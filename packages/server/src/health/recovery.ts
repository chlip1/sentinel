import { serverText } from '@shared/locales';

export interface RecoveryOptions {
  /** What failed, as the work log names it, read when needed so a change of language applies. */
  part: () => string;
  /** A line in the work log (“Praca”). */
  log: (text: string) => void;
  /** A system notification; at most one per failure. */
  notify: (title: string, text: string) => void;
  /** The pause before the first retry; every next one is twice as long. */
  firstDelayMs?: number;
  maxDelayMs?: number;
  /** Retries in a row; after the last one the part stays down until it comes back by other means. */
  maxAttempts?: number;
  /** How long a started part has to keep running to count as working again. */
  stableMs?: number;
}

export const RECOVERY_DEFAULTS = { firstDelayMs: 1000, maxDelayMs: 120_000, maxAttempts: 8, stableMs: 30_000 };

const capitalised = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Brings a part of Sentinel back after a failure: retries with exponentially growing pauses, gives up after a limit,
 * logs every step and sends one notification per failure, when it ends: “works again” or “does not come back”.
 */
export class Recovery {
  /** Retries since the part last worked. */
  attempts = 0;
  gaveUp = false;
  private notified = false;
  private retryTimer: NodeJS.Timeout | undefined;
  private stableTimer: NodeJS.Timeout | undefined;
  private readonly o: Required<RecoveryOptions>;

  constructor(options: RecoveryOptions) {
    this.o = { ...RECOVERY_DEFAULTS, ...options };
  }

  /** The pause before retry number `attempt` (from 1). */
  delay(attempt: number): number {
    return Math.min(this.o.firstDelayMs * 2 ** (attempt - 1), this.o.maxDelayMs);
  }

  get retrying(): boolean {
    return this.retryTimer !== undefined;
  }

  /** The part failed: `retry` runs after the next pause, unless one is already planned or the limit is reached. */
  failed(reason: string, retry: () => void): void {
    clearTimeout(this.stableTimer);
    this.stableTimer = undefined;
    if (this.gaveUp || this.retrying) return;
    if (this.attempts >= this.o.maxAttempts) {
      this.gaveUp = true;
      const text = serverText.health.gaveUp(this.o.part(), this.attempts);
      this.o.log(text);
      this.notifyOnce(text);
      return;
    }
    this.attempts++;
    const ms = this.delay(this.attempts);
    this.o.log(serverText.health.restarting(this.o.part(), reason, this.attempts, this.o.maxAttempts, ms / 1000));
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined;
      retry();
    }, ms);
    this.retryTimer.unref?.();
  }

  /** The part was started again; when it keeps running for a while it counts as working. */
  started(): void {
    clearTimeout(this.stableTimer);
    if (!this.attempts && !this.gaveUp) return;
    this.stableTimer = setTimeout(() => this.ok(), this.o.stableMs);
    this.stableTimer.unref?.();
  }

  /** The part works: ends the failure, if there was one. */
  ok(): void {
    clearTimeout(this.stableTimer);
    this.stableTimer = undefined;
    if (!this.attempts && !this.gaveUp) return;
    const text = serverText.health.recovered(this.o.part(), this.attempts);
    this.o.log(text);
    this.notifyOnce(text);
    this.attempts = 0;
    this.gaveUp = false;
    this.notified = false;
  }

  dispose(): void {
    clearTimeout(this.retryTimer);
    clearTimeout(this.stableTimer);
    this.retryTimer = this.stableTimer = undefined;
  }

  private notifyOnce(text: string): void {
    if (this.notified) return;
    this.notified = true;
    this.o.notify(serverText.health.notification, capitalised(text));
  }
}
