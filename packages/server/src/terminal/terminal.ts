import type { IncomingMessage } from 'node:http';
import { join } from 'node:path';
import type { Duplex } from 'node:stream';

import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import { WebSocketServer } from 'ws';

import { serverText } from '@shared/locales';
import { TOUCH_ID } from '@shared/protocol';
import type {
  Handoff,
  HandoffClaim,
  PasskeyInfo,
  TerminalStatus,
  TouchIdEnrolment,
  TouchIdKey,
  TouchIdRequest,
  Unlocked,
  UnlockStart,
} from '@shared/protocol';

import type { SentinelConfig } from '../config';
import type { Guard } from '../security/guard';
import { createTerminalAccess } from './access';
import type { TerminalAccess, TerminalCaller } from './access';
import { createAudit } from './audit';
import type { Audit } from './audit';
import type { StoredPasskey, TerminalHost } from './host';
import { KeyStore } from './key-store';
import { terminalTimes } from './limits';
import type { TerminalTimes } from './limits';
import { OneTime, randomCode, randomToken } from './one-time';
import { Passkeys } from './passkeys';
import { TerminalSessions } from './sessions';
import type { Ticket } from './sessions';
import { ptyShell } from './shell';
import type { StartShell } from './shell';
import { TouchId } from './touch-id';

const TICKET_MS = 30_000;
const HANDOFF_MS = 180_000;
const HANDOFF_TRIES = 3;
/** A longer paste arrives in parts. */
const MAX_MESSAGE_BYTES = 256 * 1024;

export const TERMINAL_SOCKET = '/terminal';
export const AUDIT_FILE = 'terminal-audit.log';

type Window = Pick<TerminalCaller, 'origin' | 'login' | 'remote'>;
type Pass = Omit<Ticket, 'reopened'> & { until: number };

interface WaitingHandoff extends Window {
  id: string;
  code: string;
  tries: number;
  /** The passkey that approved it. */
  passkey: string | null;
}

export interface TerminalOptions {
  config: Pick<SentinelConfig, 'port' | 'home' | 'terminal' | 'allowedOrigins'>;
  guard: Guard;
  host: TerminalHost;
  dataDir: string;
  /** Tells the owner about a new passkey, a removed one, and an opened terminal. */
  notify(event: 'enrolled' | 'removed' | 'opened', caller: TerminalCaller, passkey?: StoredPasskey): void;
  startShell?: StartShell;
  access?: TerminalAccess;
  /** `access` lets in only the desktop app. */
  appOnly?: boolean;
}

const info = ({ id, rpId, added, synced }: StoredPasskey): PasskeyInfo => ({ id, rpId, added, synced });

/**
 * The terminal in the window: a shell of the owner behind a passkey. It is built apart from the other services, so
 * neither the brain's tools, nor the agents, nor the private modules get hold of it. What it protects from and what it
 * cannot is in docs/security.md.
 */
export class Terminal {
  readonly access: TerminalAccess;
  readonly audit: Audit;
  private readonly times: TerminalTimes;
  private readonly keys: KeyStore;
  private readonly passkeys: Passkeys;
  private readonly touchId: TouchId;
  private readonly sessions: TerminalSessions;
  private readonly tickets = new OneTime<Ticket>(TICKET_MS);
  /** Unlocks at the Mac's own address that still hold. In memory only, so a restart of the server ends them. */
  private readonly passes: OneTime<Pass>;
  /** By the public id, which the page in the browser knows. */
  private readonly handoffs = new OneTime<WaitingHandoff>(HANDOFF_MS);
  /** By the secret, which only the window that asked knows. */
  private readonly claims = new OneTime<WaitingHandoff>(HANDOFF_MS);
  private readonly sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });

  constructor(private readonly o: TerminalOptions) {
    const { config, host } = o;
    this.access = o.access ?? createTerminalAccess(o.guard);
    this.audit = createAudit(join(o.dataDir, AUDIT_FILE), host.systemLog);
    this.times = terminalTimes(config.terminal);
    this.passes = new OneTime<Pass>(this.times.local);
    this.keys = new KeyStore(host);
    this.passkeys = new Passkeys(this.keys);
    this.touchId = new TouchId(this.keys);
    this.sessions = new TerminalSessions({
      times: this.times,
      start: o.startShell ?? ptyShell(host.shell, config.home),
      redeem: ticket => this.tickets.take(ticket),
      audit: this.audit,
      opened: caller => o.notify('opened', caller),
      lockedLocally: () => this.passes.clear(),
    });
  }

  private get localUrl() {
    return `http://localhost:${this.o.config.port}`;
  }

  status(caller: TerminalCaller): TerminalStatus {
    const list = this.keys.list();
    const { onThisMac, rpId } = caller;
    return {
      rpId,
      enrolled: list.some(p => p.rpId === (rpId ?? 'localhost')),
      touchId: list.some(p => p.rpId === TOUCH_ID),
      onThisMac,
      passkeys: onThisMac ? list.map(info) : [],
      localUrl: this.localUrl,
      remoteUrls: this.o.config.allowedOrigins.filter(url => /^https:\/\/[^/]+\.ts\.net(:\d+)?\/?$/i.test(url)),
      appOnly: this.o.appOnly === true,
      idleMinutes: this.times.idle / 60_000,
    };
  }

  private onlyOnThisMac(caller: TerminalCaller, allowed = caller.onThisMac) {
    if (allowed) return;
    this.audit('refused', caller, { why: 'possible only on the Mac' });
    throw new Error(serverText.terminal.errors.onlyOnMac);
  }

  /** For what belongs to the Mac's own address, not to the one of Tailscale. */
  private onlyLocally(caller: TerminalCaller) {
    this.onlyOnThisMac(caller, !caller.remote);
  }

  async startEnrol(caller: TerminalCaller) {
    this.onlyOnThisMac(caller);
    this.audit('enrol-asked', caller);
    return this.passkeys.startEnrol(caller);
  }

  async finishEnrol(caller: TerminalCaller, id: unknown, response: RegistrationResponseJSON): Promise<PasskeyInfo> {
    this.onlyOnThisMac(caller);
    return this.enrolled(caller, () => this.passkeys.finishEnrol(caller, id, response));
  }

  startTouchIdEnrol(caller: TerminalCaller): TouchIdEnrolment {
    this.onlyLocally(caller);
    this.audit('enrol-asked', caller);
    return this.touchId.startEnrol(caller);
  }

  async finishTouchIdEnrol(caller: TerminalCaller, challenge: string, key: TouchIdKey): Promise<PasskeyInfo> {
    this.onlyLocally(caller);
    return this.enrolled(caller, () => this.touchId.finishEnrol(caller, challenge, key));
  }

  private async enrolled(caller: TerminalCaller, finish: () => Promise<StoredPasskey>): Promise<PasskeyInfo> {
    try {
      const passkey = await finish();
      this.audit('enrolled', caller, { passkey: passkey.id, rpId: passkey.rpId });
      this.o.notify('enrolled', caller, passkey);
      return info(passkey);
    } catch (e) {
      this.audit('enrol-refused', caller, { why: (e as Error).message });
      throw e;
    }
  }

  async removePasskey(caller: TerminalCaller, id: string): Promise<void> {
    this.onlyOnThisMac(caller);
    const passkey = await this.keys.remove(id);
    this.sessions.revoke(id);
    this.audit('removed', caller, { passkey: id, rpId: passkey.rpId });
    this.o.notify('removed', caller, passkey);
  }

  /** For another window it takes the code that window shows, so a page opened by somebody else has nothing to unlock. */
  async startUnlock(caller: TerminalCaller, { handoff }: UnlockStart) {
    if (!handoff) return this.passkeys.startUnlock(caller, null);
    const waiting = this.handoffs.peek(handoff.id);
    if (!waiting || caller.remote) throw new Error(serverText.terminal.errors.tooLate);
    if (waiting.code !== String(handoff.code).replace(/\s/g, '')) {
      this.audit('unlock-failed', caller, { why: 'wrong code' });
      if (++waiting.tries >= HANDOFF_TRIES) this.handoffs.take(handoff.id);
      throw new Error(serverText.terminal.errors.wrongCode);
    }
    return this.passkeys.startUnlock(caller, handoff.id);
  }

  async finishUnlock(caller: TerminalCaller, id: unknown, response: AuthenticationResponseJSON): Promise<Unlocked> {
    try {
      const { passkey, subject: handoff } = await this.passkeys.finishUnlock(caller, id, response);
      this.audit('unlocked', caller, { passkey: passkey.id, forAnotherWindow: !!handoff });
      if (!handoff) return this.open(caller, passkey.id);
      const waiting = this.handoffs.take(handoff);
      if (!waiting) throw new Error(serverText.terminal.errors.tooLate);
      waiting.passkey = passkey.id;
      return { ticket: null, pass: null };
    } catch (e) {
      this.audit('unlock-failed', caller, { why: (e as Error).message });
      throw e;
    }
  }

  startTouchIdUnlock(caller: TerminalCaller): TouchIdRequest {
    this.onlyLocally(caller);
    return this.touchId.start(caller, 'unlock');
  }

  finishTouchIdUnlock(caller: TerminalCaller, challenge: string, signature: unknown): Unlocked {
    this.onlyLocally(caller);
    try {
      const { passkey: key } = this.touchId.finish(caller, 'unlock', challenge, signature);
      this.audit('unlocked', caller, { passkey: key.id, touchId: true });
      return this.open(caller, key.id);
    } catch (e) {
      this.audit('unlock-failed', caller, { why: (e as Error).message });
      throw e;
    }
  }

  /** After the proof: a ticket, and at the Mac's own address also a pass for the rest of the day. */
  private open({ origin, login, remote }: Window, passkey: string): Unlocked {
    if (remote)
      return { ticket: this.tickets.add({ origin, login, passkey, until: null, reopened: false }), pass: null };
    const pass: Pass = { origin, login, passkey, until: Date.now() + this.times.local };
    const ticket = this.tickets.add({ ...pass, reopened: false });
    return { ticket, pass: { token: this.passes.add(pass), until: pass.until } };
  }

  /** Another ticket within an unlock that still holds: the window was closed, reloaded or lost the terminal. */
  reopen(caller: TerminalCaller, token: string): Unlocked {
    this.onlyLocally(caller);
    const pass = this.passes.peek(token);
    if (!pass || pass.origin !== caller.origin || !this.keys.has(pass.passkey)) {
      this.audit('unlock-failed', caller, { why: 'no unlock to come back to' });
      throw new Error(serverText.terminal.errors.tooLate);
    }
    return { ticket: this.tickets.add({ ...pass, reopened: true }), pass: { token, until: pass.until } };
  }

  startHandoff(caller: TerminalCaller): Handoff {
    if (caller.remote) throw new Error(serverText.terminal.errors.onlyOnMac);
    this.audit('handoff-asked', caller);
    const { origin, login, remote } = caller;
    const id = randomToken();
    const code = randomCode();
    const waiting: WaitingHandoff = { id, origin, login, remote, code, tries: 0, passkey: null };
    this.handoffs.add(waiting, id);
    return { id, code, secret: this.claims.add(waiting), url: `${this.localUrl}/unlock.html#${id}` };
  }

  claimHandoff(caller: TerminalCaller, secret: unknown): HandoffClaim {
    const waiting = this.claims.peek(secret);
    if (!waiting || waiting.origin !== caller.origin || (!waiting.passkey && !this.handoffs.peek(waiting.id)))
      throw new Error(serverText.terminal.errors.tooLate);
    if (!waiting.passkey) return { ticket: null, pass: null };
    this.claims.take(secret);
    return this.open(waiting, waiting.passkey);
  }

  upgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    const caller = this.access(req.headers);
    if ('denied' in caller) {
      this.refused(req, caller.denied);
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    this.sockets.handleUpgrade(req, socket, head, ws => this.sessions.accept(ws, caller));
  }

  refused(req: IncomingMessage, why: string): void {
    console.warn(new Date().toISOString(), `[terminal] refused ${req.method} ${req.url}: ${why}`);
    this.audit('refused', { agent: String(req.headers['user-agent'] ?? '?').slice(0, 200) }, { why });
  }

  dispose(): void {
    this.sessions.dispose();
    this.sockets.close();
  }
}
