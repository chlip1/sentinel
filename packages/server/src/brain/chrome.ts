import type { SentinelConfig } from '../config';

const hostOf = (origin: string) => {
  try {
    return new URL(origin).host;
  } catch {
    return '';
  }
};

/** Only a plain `true` counts: the browser is signed in to the owner's accounts. */
export const chromeEnabled = (config: SentinelConfig): boolean => config.chrome?.enabled === true;

/**
 * Keeps the browser of the brain off Sentinel's own window, where an unlocked terminal could be. Claude Code applies
 * the rules to a navigation inside `browser_batch` as well, but not to a clicked link or a script.
 */
export function chromeDisallowed(config: SentinelConfig): string[] {
  const own = [`:${config.port}`, ...(config.allowedOrigins ?? []).map(hostOf).filter(Boolean)];
  return own.map(address => `mcp__claude-in-chrome__navigate(url:*${address}*)`);
}
