import { serverText } from '@shared/locales';

/** Set by scripts/keep-running.mjs on a server it started again after the previous one crashed or hung. */
export const RESTARTED_ENV = 'SENTINEL_RESTARTED';

interface Restart {
  attempt: number;
  /** The exit code of the previous server; `null` after a signal. */
  code?: number | null;
  /** The previous server stopped answering and was ended. */
  hung?: boolean;
}

function parse(value: string | undefined): Restart | null {
  if (!value) return null;
  try {
    const r = JSON.parse(value) as Restart;
    return Number.isInteger(r.attempt) && r.attempt > 0 ? r : null;
  } catch {
    return null;
  }
}

/** A server started after a failure says so in the work log and with one notification. */
export function reportServerRestart(
  env: NodeJS.ProcessEnv,
  log: (text: string) => void,
  notify: (title: string, text: string) => void
): void {
  const r = parse(env[RESTARTED_ENV]);
  if (!r) return;
  const reason = r.hung ? serverText.health.notAnswering : serverText.health.exited(r.code ?? null);
  const text = serverText.health.serverRecovered(reason, r.attempt);
  log(text);
  notify(serverText.health.notification, text);
}
