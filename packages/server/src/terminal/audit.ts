import { appendFileSync } from 'node:fs';

import type { TerminalCaller } from './access';

/** Events that also go to the system log, which the user's own programs cannot erase. The rest could flood it. */
const SYSTEM_EVENTS: AuditEvent[] = ['enrolled', 'removed', 'unlocked', 'opened', 'locked', 'ended'];
const OWNER_ONLY = 0o600;

export type AuditEvent =
  | 'refused'
  | 'enrol-asked'
  | 'enrol-refused'
  | 'enrolled'
  | 'removed'
  | 'handoff-asked'
  | 'unlock-failed'
  | 'unlocked'
  | 'opened'
  | 'locked'
  | 'ended';

export type Audit<Event extends string = AuditEvent> = (
  event: Event,
  caller: Partial<TerminalCaller>,
  details?: Record<string, unknown>
) => void;

/** One JSON line per event: who and when, never what was typed or shown. */
export function createAudit(file: string, systemLog: (line: string) => void): Audit;
export function createAudit<Event extends string>(
  file: string,
  systemLog: (line: string) => void,
  systemEvents: Event[]
): Audit<Event>;
export function createAudit(
  file: string,
  systemLog: (line: string) => void,
  systemEvents: string[] = SYSTEM_EVENTS
): Audit<string> {
  return (event, { origin, login, ip, agent }, details) => {
    const line = JSON.stringify({ at: new Date().toISOString(), event, origin, login, ip, agent, ...details });
    try {
      appendFileSync(file, line + '\n', { mode: OWNER_ONLY });
    } catch (e) {
      console.error(`[audit] cannot write ${file}: ${(e as Error).message}`);
    }
    if (systemEvents.includes(event)) systemLog(line);
  };
}
