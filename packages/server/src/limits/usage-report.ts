import { execFile } from 'node:child_process';

import type { UsageLimit, UsageSeverity } from '@shared/protocol';

import { platform } from '../platform';

/** The part of Claude Code's `usage_report` that Sentinel reads (Agent SDK: `SDKUsageReport`, marked experimental). */
export interface UsageReport {
  rate_limits?: {
    limits?:
      | {
          kind: string;
          percent: number;
          resets_at: string | null;
          scope?: { model?: { display_name: string } | null; surface?: { display_name: string } | null } | null;
          severity?: string | null;
        }[]
      | null;
  } | null;
}

/** `rate_limit_info` of a `rate_limit_event`; `unifiedWindows` has the state of both windows after the request. */
export interface RateLimitInfo {
  unifiedWindows?: Record<string, { utilization?: number; resetsAt?: number; status?: string } | undefined>;
}

const READ_TIMEOUT_MS = 60_000;
const WINDOWS: Record<string, string> = { five_hour: 'session', seven_day: 'weekly_all' };
const EVENT_SEVERITY: Record<string, UsageSeverity> = { allowed_warning: 'warning', rejected: 'critical' };

const severityOf = (s: unknown): UsageSeverity => (s === 'warning' || s === 'critical' ? s : 'normal');

/** The limits in a report, in the server's order; `null` when it has none (no subscription, or the read failed). */
export function limitsFromReport(report: UsageReport | undefined): UsageLimit[] | null {
  const rows = report?.rate_limits?.limits;
  if (!Array.isArray(rows)) return null;
  const limits = rows
    .filter(r => typeof r?.kind === 'string' && Number.isFinite(r.percent))
    .map(r => ({
      kind: r.kind,
      scope: r.scope?.model?.display_name ?? r.scope?.surface?.display_name ?? null,
      percent: r.percent,
      resetsAt: (r.resets_at && Date.parse(r.resets_at)) || null,
      severity: severityOf(r.severity),
    }));
  return limits.length ? limits : null;
}

/** Updates the 5-hour and weekly rows from a rate limit event; `null` when the event does not carry them. */
export function limitsFromEvent(info: RateLimitInfo | undefined, previous: UsageLimit[]): UsageLimit[] | null {
  const fresh = Object.entries(WINDOWS).flatMap(([window, kind]): UsageLimit[] => {
    const w = info?.unifiedWindows?.[window];
    if (typeof w?.utilization !== 'number' || typeof w.resetsAt !== 'number') return [];
    const severity = EVENT_SEVERITY[w.status ?? ''] ?? previous.find(l => l.kind === kind)?.severity ?? 'normal';
    return [{ kind, scope: null, percent: Math.round(w.utilization * 100), resetsAt: w.resetsAt * 1000, severity }];
  });
  if (!fresh.length) return null;
  return [
    ...previous.map(l => fresh.find(f => f.kind === l.kind) ?? l),
    ...fresh.filter(f => !previous.some(l => l.kind === f.kind)),
  ];
}

/**
 * Asks Claude Code for its own `/usage` report. The command runs locally, so it uses no tokens and leaves no
 * session behind; Claude Code signs in by itself and Sentinel never sees the credentials.
 */
export const readUsageReport = (cwd: string): Promise<UsageLimit[] | null> =>
  new Promise(resolve => {
    const claude = platform.claude();
    const args = [
      ...claude.args,
      ...['-p', '/usage'],
      ...['--output-format', 'stream-json'],
      '--verbose',
      '--strict-mcp-config',
      '--no-session-persistence',
      ...['--tools', ''],
      ...['-n', 'sentinel-usage'],
    ];
    const env = { ...process.env, SENTINEL: '1' };
    const child = execFile(
      claude.file,
      args,
      { cwd, env, timeout: READ_TIMEOUT_MS, windowsHide: true },
      (_err, out) => {
        for (const line of out.split('\n')) {
          if (!line.includes('"usage_report"')) continue;
          try {
            return resolve(limitsFromReport((JSON.parse(line) as { usage_report?: UsageReport }).usage_report));
          } catch {}
        }
        resolve(null);
      }
    );
    child.stdin?.end();
  });
