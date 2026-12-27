import { networkInterfaces } from 'node:os';

import type { Guard, Headers } from '../security/guard';
import { isTailnetIp } from '../security/guard';

/** Who asks for the terminal, after the checks. */
export interface TerminalCaller {
  /** The exact origin of the page; passkeys, challenges and tickets are tied to it. */
  origin: string;
  /** The WebAuthn relying party: the host name, or `null` where WebAuthn does not work (127.0.0.1). */
  rpId: string | null;
  remote: boolean;
  onThisMac: boolean;
  login: string | null;
  ip: string | null;
  agent: string;
}

export interface TerminalRefusal {
  denied: string;
  /** Refused only for not being the desktop app, which the window may explain. */
  appOnly?: boolean;
}

export type TerminalAccess = (headers: Headers) => TerminalCaller | TerminalRefusal;

/** Who may use the terminal and approve: any window of the owner, or only the desktop app. */
export interface OwnerAccess {
  access: TerminalAccess;
  appOnly: boolean;
}

const single = (v: string | string[] | undefined) => (typeof v === 'string' ? v : undefined);

const ownAddresses = () =>
  Object.values(networkInterfaces()).flatMap(list => (list ?? []).map(a => a.address.toLowerCase()));

const isLoopback = (ip: string) => /^(127\.|::1$)/.test(ip);

/**
 * The guard of the terminal, on top of the usual one. A request without an `Origin` is refused even locally, which
 * keeps out the MCP tools, `curl` and anything else that is not a page; the origin has to be the page's own server, not
 * just an allowed one. A forged `Origin` gets a local program this far and no further: the passkey is next.
 */
export function createTerminalAccess(guard: Guard, addresses: () => string[] = ownAddresses): TerminalAccess {
  return headers => {
    const denied = guard(headers);
    if (denied) return { denied };
    const origin = single(headers.origin);
    if (!origin) return { denied: 'no Origin (only a Sentinel window may use the terminal)' };
    const who = guard.who(headers);
    if (origin !== `${who.remote ? 'https' : 'http'}://${who.host}`)
      return { denied: `the terminal needs the page's own origin, got: ${origin}` };
    const site = single(headers['sec-fetch-site']);
    if (site && site !== 'same-origin') return { denied: `request from another page (${site})` };
    const { remote, login } = who;
    const ip = who.ip?.replace(/^\[|\]$/g, '').toLowerCase() ?? null;
    if (remote && (!ip || !(isTailnetIp(ip) || isLoopback(ip)))) return { denied: 'no address from the tailnet' };
    const { hostname } = new URL(origin);
    return {
      origin,
      rpId: hostname === '127.0.0.1' ? null : hostname,
      remote,
      onThisMac: !remote || isLoopback(ip!) || addresses().includes(ip!),
      login,
      ip,
      agent: (single(headers['user-agent']) ?? '?').slice(0, 200),
    };
  };
}
