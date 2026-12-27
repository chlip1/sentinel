import type { SentinelConfig } from '../config';
import { CHROME_DISALLOWED, CHROME_TOOLS } from './chrome-policy';
import type { ChromeLimits } from './chrome-policy';

const HOOK_SECONDS = 30;
const LOOPBACK = /^(localhost|127(\.\d+){3}|\[::1\])$/;

/** Only a plain `true` counts: the browser is signed in to the owner's accounts. */
export const chromeEnabled = (config: SentinelConfig): boolean => config.chrome?.enabled === true;

/** Sentinel's own addresses. An allowed origin on this computer counts by its port, so other local pages stay open. */
export function chromeLimits(config: SentinelConfig): ChromeLimits {
  const limits: ChromeLimits = { ports: [config.port, config.speechPort].filter(Number.isInteger), hosts: [] };
  for (const origin of config.allowedOrigins ?? []) {
    try {
      const { hostname, port, protocol } = new URL(origin);
      if (!hostname) throw new Error('no host');
      if (!LOOPBACK.test(hostname)) limits.hosts.push(hostname.replace(/\.$/, ''));
      else limits.ports.push(Number(port) || (protocol === 'https:' ? 443 : 80));
    } catch {
      console.warn(`[chrome] cannot read an address in allowedOrigins: ${String(origin)}`);
    }
  }
  return limits;
}

const quoted = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`;

/**
 * The arguments that give the brain the browser, for reading only. Every call goes through `guard` (chrome-guard.ts)
 * first; a guard that cannot start refuses too. The setting that turns hooks off is overruled, as the command line wins over
 * the files.
 */
export function chromeArgs(config: SentinelConfig, guard: string): { flags: string[]; disallowed: string[] } {
  const limits = Buffer.from(JSON.stringify(chromeLimits(config))).toString('base64url');
  const command = `${[process.execPath, guard, limits].map(quoted).join(' ')} || exit 2`;
  const hooks = [{ type: 'command', command, timeout: HOOK_SECONDS }];
  const settings = { disableAllHooks: false, hooks: { PreToolUse: [{ matcher: `${CHROME_TOOLS}.*`, hooks }] } };
  return { flags: ['--chrome', '--settings', JSON.stringify(settings)], disallowed: CHROME_DISALLOWED };
}
