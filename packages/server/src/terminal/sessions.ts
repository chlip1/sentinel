import type { WebSocket } from 'ws';

import type { TerminalClientMessage, TerminalLock, TerminalServerMessage } from '@shared/protocol';

import { isOpen } from '../hub/client';
import type { TerminalCaller } from './access';
import type { Audit } from './audit';
import type { TerminalTimes } from './limits';
import type { Shell, Size, StartShell } from './shell';

const OPEN_WITHIN_MS = 5_000;
/** Above this much unsent output the shell waits. */
const HIGH_WATER = 1_000_000;
const DRAIN_CHECK_MS = 50;
/** The end is checked by the clock: timers stand still while the Mac sleeps. */
const END_CHECK_MS = 10_000;
const ESC = String.fromCharCode(27);
const BELL = String.fromCharCode(7);
/** What the terminal answers to programs by itself: positions, colours, device reports, focus. Nobody typed it. */
const AUTOMATIC = new RegExp(
  `^(?:${ESC}\\[[?>]?[\\d;]*[cnRy]|${ESC}\\[\\?[\\d;]*\\$y|${ESC}\\[[IO]|${ESC}[\\]P][^${BELL}${ESC}]*(?:${BELL}|${ESC}\\\\))+$`
);

export interface Ticket {
  origin: string;
  login: string | null;
  passkey: string;
  /** The end of an unlock at the Mac's own address; `null` elsewhere, where the short times apply. */
  until: number | null;
  /** Opened again without the passkey, within an unlock from before. */
  reopened: boolean;
}

export interface SessionOptions {
  times: TerminalTimes;
  start: StartShell;
  /** The ticket, once. */
  redeem(ticket: unknown): Ticket | null;
  audit: Audit;
  opened(caller: TerminalCaller): void;
  /** The owner locked the terminal at the Mac. */
  lockedLocally(): void;
}

interface Connection {
  ws: WebSocket;
  caller: TerminalCaller;
  ticket: Ticket;
  until: number;
  idle: NodeJS.Timeout | undefined;
  end: NodeJS.Timeout;
}

const parse = (data: unknown): TerminalClientMessage | null => {
  try {
    const msg = JSON.parse(String(data)) as TerminalClientMessage | null;
    return msg && typeof msg === 'object' ? msg : null;
  } catch {
    return null;
  }
};

const side = (n: unknown, fallback: number) =>
  Number.isInteger(n) && (n as number) >= 2 && (n as number) <= 1000 ? (n as number) : fallback;

const sizeOf = (m: { cols: unknown; rows: unknown }): Size => ({ cols: side(m.cols, 80), rows: side(m.rows, 24) });

/**
 * One shell and at most one window connected to it. Every connection starts with a ticket. At the Mac's own address it
 * ends with the unlock; elsewhere after a time without typing or after the longest session; and everywhere when another
 * window opens the terminal. The shell itself keeps running for a while, so a dropped phone finds it again.
 */
export class TerminalSessions {
  private shell: Promise<Shell> | null = null;
  private active: Connection | null = null;
  private keep: NodeJS.Timeout | undefined;
  private draining = false;

  constructor(private readonly o: SessionOptions) {}

  accept(ws: WebSocket, caller: TerminalCaller): void {
    const late = setTimeout(() => ws.close(), OPEN_WITHIN_MS);
    ws.on('close', () => clearTimeout(late));
    ws.on('error', () => {});
    ws.once('message', data => {
      clearTimeout(late);
      const msg = parse(data);
      const ticket = msg?.type === 'open' ? this.o.redeem(msg.ticket) : null;
      if (msg?.type !== 'open' || !ticket || ticket.origin !== caller.origin || ticket.login !== caller.login) {
        this.o.audit('refused', caller, { why: 'no valid ticket' });
        return ws.close();
      }
      void this.connect(ws, caller, ticket, sizeOf(msg));
    });
  }

  private send(msg: TerminalServerMessage, ws = this.active?.ws) {
    if (ws && isOpen(ws)) ws.send(JSON.stringify(msg));
  }

  private async connect(ws: WebSocket, caller: TerminalCaller, ticket: Ticket, size: Size) {
    this.lock('taken');
    clearTimeout(this.keep);
    const { times } = this.o;
    const connection: Connection = {
      ws,
      caller,
      ticket,
      until: ticket.until ?? Date.now() + times.max,
      idle: ticket.until === null ? setTimeout(() => this.lock('idle'), times.idle) : undefined,
      end: setInterval(() => this.isOver(connection) && this.lock('expired'), END_CHECK_MS),
    };
    this.active = connection;
    ws.on('close', () => this.active === connection && this.leave('disconnected'));
    const resumed = !!this.shell;
    try {
      this.shell ??= this.o.start(size, { output: data => this.output(data), exit: code => this.exited(code) });
      const shell = await this.shell;
      if (this.active !== connection) return;
      this.send({ type: 'ready', replay: resumed ? shell.replay() : null });
      if (resumed) shell.resize(size);
      ws.on('message', data => this.active === connection && this.receive(connection, shell, parse(data)));
    } catch (e) {
      console.error(`[terminal] the shell did not start: ${(e as Error).message}`);
      return this.exited(-1);
    }
    this.o.audit('opened', caller, { passkey: ticket.passkey, resumed, reopened: ticket.reopened });
    if (!ticket.reopened) this.o.opened(caller);
  }

  private isOver(connection: Connection) {
    return Date.now() >= connection.until;
  }

  private receive(connection: Connection, shell: Shell, msg: TerminalClientMessage | null) {
    if (this.isOver(connection)) return this.lock('expired');
    if (msg?.type === 'input' && typeof msg.data === 'string') {
      if (!AUTOMATIC.test(msg.data)) connection.idle?.refresh();
      shell.write(msg.data);
    } else if (msg?.type === 'resize') shell.resize(sizeOf(msg));
    else if (msg?.type === 'lock') {
      this.lock('user');
      if (connection.ticket.until !== null) this.o.lockedLocally();
    }
  }

  /** Holds the shell back while the window cannot keep up, e.g. a phone on a slow network and `yes`. */
  private output(data: string) {
    this.send({ type: 'output', data });
    const ws = this.active?.ws;
    if (!ws || this.draining || ws.bufferedAmount < HIGH_WATER) return;
    this.draining = true;
    void this.shell?.then(shell => {
      shell.pause();
      const check = setInterval(() => {
        if (isOpen(ws) && ws.bufferedAmount > HIGH_WATER / 2) return;
        clearInterval(check);
        this.draining = false;
        shell.resume();
      }, DRAIN_CHECK_MS);
    });
  }

  private exited(code: number) {
    this.shell = null;
    clearTimeout(this.keep);
    this.o.audit('ended', this.active?.caller ?? {}, { code });
    this.send({ type: 'exit', code });
    this.disconnect();
  }

  private disconnect() {
    const connection = this.active;
    if (!connection) return;
    this.active = null;
    clearTimeout(connection.idle);
    clearInterval(connection.end);
    connection.ws.close();
  }

  private leave(reason: TerminalLock | 'disconnected') {
    if (!this.active) return;
    this.o.audit('locked', this.active.caller, { reason });
    this.disconnect();
    clearTimeout(this.keep);
    if (this.shell) this.keep = setTimeout(() => this.endShell(), this.o.times.keep);
  }

  private endShell() {
    void this.shell?.then(
      shell => shell.kill(),
      () => {}
    );
  }

  lock(reason: TerminalLock): void {
    this.send({ type: 'locked', reason });
    this.leave(reason);
  }

  /** Ends the session opened with a passkey that has just been removed. */
  revoke(passkey: string): void {
    if (this.active?.ticket.passkey === passkey) this.lock('revoked');
  }

  dispose(): void {
    this.disconnect();
    clearTimeout(this.keep);
    this.endShell();
  }
}
