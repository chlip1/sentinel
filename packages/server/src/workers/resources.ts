import { availableParallelism, loadavg } from 'node:os';

import type { TaskWait, UsageLimits } from '@shared/protocol';

import type { QueueConfig } from '../config';
import type { MemoryState } from '../platform';

/** How often memory is read while tasks wait in the queue. */
const SAMPLE_EVERY_MS = 5000;

export interface ResourceOptions {
  config: () => QueueConfig;
  /** The subscription limits as the limits module knows them. */
  usage: () => UsageLimits | null;
  memory: () => Promise<MemoryState | null>;
  /** The 1-minute load average per core; 0 where the system does not give one (Windows). */
  load?: () => number;
}

const loadPerCore = () => loadavg()[0]! / Math.max(1, availableParallelism());

/**
 * Keeps another agent from starting while the Mac is short of memory, its processors are busy or the Claude
 * subscription is close to its limit. Memory is read in the background; `blocker` only looks at the last reading.
 */
export class ResourceMonitor {
  private memory: MemoryState | null = null;
  private readAt = -Infinity;
  private reading = false;

  constructor(private readonly o: ResourceOptions) {}

  /** Reads memory again when the last reading is old enough; the queue calls it while tasks wait. */
  async refresh(now = Date.now()): Promise<void> {
    if (this.reading || now - this.readAt < SAMPLE_EVERY_MS) return;
    this.reading = true;
    try {
      this.memory = await this.o.memory();
      this.readAt = now;
    } finally {
      this.reading = false;
    }
  }

  /** Why no new agent may start now, or `null`. A limit that has renewed since its reading does not count. */
  blocker(now = Date.now()): TaskWait | null {
    const c = this.o.config();
    const m = this.memory;
    if (
      c.minFreeMemory > 0 &&
      m &&
      (m.pressure === 'critical' || (m.freePercent !== null && m.freePercent < c.minFreeMemory))
    )
      return { kind: 'memory', freePercent: m.freePercent };
    const load = (this.o.load ?? loadPerCore)();
    if (c.maxLoadPerCore > 0 && load > c.maxLoadPerCore) return { kind: 'cpu', load: Math.round(load * 100) / 100 };
    if (c.maxLimitPercent > 0) {
      const near = (this.o.usage()?.limits ?? [])
        .filter(l => (l.resetsAt === null || l.resetsAt > now) && l.percent >= c.maxLimitPercent)
        .sort((a, b) => b.percent - a.percent)[0];
      if (near) return { kind: 'limit', limit: near.kind, percent: near.percent, resetsAt: near.resetsAt };
    }
    return null;
  }
}
