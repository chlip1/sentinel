import type { TerminalConfig } from '../config';

/** The number from the configuration within bounds, `fallback` for anything else. */
export const between = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

export interface TerminalTimes {
  idle: number;
  max: number;
  keep: number;
  /** How long an unlock at the Mac's own address holds, instead of `idle` and `max`. */
  local: number;
}

/** The times from the configuration in milliseconds, within bounds: a file any program can edit must not lift them. */
export function terminalTimes(config: Partial<TerminalConfig>): TerminalTimes {
  const minute = 60_000;
  return {
    idle: between(config.idleMinutes, 1, 30, 5) * minute,
    max: between(config.maxMinutes, 1, 240, 60) * minute,
    keep: between(config.keepMinutes, 0, 720, 30) * minute,
    local: between(config.localHours, 1, 24, 12) * 60 * minute,
  };
}
