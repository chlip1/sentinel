import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { join } from 'node:path';

import type { AuthenticationResponseJSON, PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/server';

import { serverText } from '@shared/locales';
import type { Approval, ApprovalState, ApprovalStep, Ceremony, TouchIdRequest } from '@shared/protocol';

import type { ApprovalsConfig } from '../config';
import type { Guard } from '../security/guard';
import type { JsonStore } from '../store/json-store';
import { createTerminalAccess } from '../terminal/access';
import type { TerminalAccess, TerminalCaller } from '../terminal/access';
import { createAudit } from '../terminal/audit';
import type { Audit } from '../terminal/audit';
import type { TerminalHost } from '../terminal/host';
import { KeyStore } from '../terminal/key-store';
import { between } from '../terminal/limits';
import { Passkeys } from '../terminal/passkeys';
import { TouchId } from '../terminal/touch-id';
import { digestOf, readActions, shown, usesPlan, withPlan } from './actions';
import type { Action } from './actions';
import { LogTail, startCommand } from './command';
import type { RunningCommand } from './command';
import { readCode, readSeal } from './seal';
import type { Seal } from './seal';

export const APPROVALS_AUDIT_FILE = 'approvals-audit.log';
const HISTORY_FILE = 'approvals.json';
const OWNER_ONLY_DIR = 0o700;
const OWNER_ONLY = 0o600;
const KEEP = 20;
const PREPARE_MS = 15 * 60_000;
/** How long an interrupted preparation may take to end by itself. */
const KILL_AFTER_MS = 10_000;
/** After the owner said no, so nobody is worn down with requests. */
const PAUSE_MS = 60_000;

export type ApprovalAuditEvent =
  | 'refused'
  | 'requested'
  | 'ready'
  | 'approve-failed'
  | 'approved'
  | 'step'
  | 'stop-asked'
  | 'done'
  | 'failed'
  | 'declined'
  | 'expired'
  | 'stopped'
  | 'interrupted';

/** Also in the system log, which the user's own programs cannot erase. */
const SYSTEM_EVENTS: ApprovalAuditEvent[] = ['approved', 'step', 'done', 'failed', 'stopped', 'interrupted'];

/** What stays in data/approvals.json. It is only for display: nothing is ever started from it. */
interface Past {
  id: string;
  name: string;
  /** Hash of the commands, to tell the owner when they are new. */
  definition: string;
  state: ApprovalState;
  requested: number;
}

interface Job {
  action: Action;
  view: Omit<Approval, 'output' | 'cut'>;
  /** The same order as `view.steps`. */
  commands: string[][];
  definition: string;
  sealed: string[];
  seal: Seal | null;
  folder: string;
  log: LogTail;
  current: RunningCommand | null;
  stopping: boolean;
  timer: NodeJS.Timeout | undefined;
}

export interface ApprovalHooks {
  changed(approval: Approval): void;
  output(id: string, text: string): void;
  /** The request got to another state, which also `changed` tells. */
  moved(approval: Approval): void;
  /** Found at the start: the server ended while this action was running. */
  interrupted(name: string): void;
}

export interface ApprovalOptions {
  config: Partial<ApprovalsConfig>;
  guard: Guard;
  host: Pick<TerminalHost, 'loadPasskeys' | 'savePasskeys' | 'systemLog'>;
  store: JsonStore;
  dataDir: string;
  hooks: ApprovalHooks;
  access?: TerminalAccess;
}

const ACTIVE: ApprovalState[] = ['preparing', 'waiting', 'running'];

/**
 * Actions the brain may only ask for. The commands come from the owner's configuration, read once at the start; a request
 * names one and cannot change it. The preparation (a plan) runs at once, the rest only after a fresh signature of the
 * owner's passkey or Touch ID key for exactly what the window shows. Like the terminal it is built apart from the
 * services. What it protects from and what it cannot is in docs/security.md.
 */
export class Approvals {
  readonly access: TerminalAccess;
  readonly actions: ReadonlyMap<string, Action>;
  private readonly audit: Audit<ApprovalAuditEvent>;
  private readonly passkeys: Passkeys;
  private readonly touchId: TouchId;
  private readonly waitMs: number;
  private readonly root: string;
  private past: Past[];
  private job: Job | null = null;
  private pausedUntil = 0;

  constructor(private readonly o: ApprovalOptions) {
    this.access = o.access ?? createTerminalAccess(o.guard);
    this.actions = readActions(o.config, problem => console.warn(`[approvals] left out ${problem}`));
    this.audit = createAudit(join(o.dataDir, APPROVALS_AUDIT_FILE), o.host.systemLog, SYSTEM_EVENTS);
    const keys = new KeyStore(o.host);
    this.passkeys = new Passkeys(keys);
    this.touchId = new TouchId(keys);
    this.waitMs = between(o.config.waitMinutes, 1, 60, 15) * 60_000;
    this.root = join(o.dataDir, 'approvals');
    mkdirSync(this.root, { recursive: true, mode: OWNER_ONLY_DIR });
    this.past = o.store.load<Past[]>(HISTORY_FILE, []);
    this.afterRestart();
  }

  private afterRestart() {
    for (const p of this.past.filter(p => p.state === 'running')) {
      p.state = 'interrupted';
      this.audit('interrupted', {}, { id: p.id, name: p.name });
      this.o.hooks.interrupted(p.name);
    }
    this.save();
    const folders = readdirSync(this.root)
      .map(name => join(this.root, name))
      .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
    folders.forEach((f, i) => rmSync(i < KEEP ? join(f, 'plan') : f, { recursive: true, force: true }));
  }

  private save() {
    this.past = this.past.slice(-KEEP);
    this.o.store.save(HISTORY_FILE, this.past, OWNER_ONLY);
  }

  private remember({ view, definition }: Job) {
    const { id, name, state, requested } = view;
    this.past = [...this.past.filter(p => p.id !== id), { id, name, definition, state, requested }];
    this.save();
  }

  current(): Approval | null {
    return this.job && this.show(this.job);
  }

  private show({ view, log }: Job): Approval {
    return { ...structuredClone(view), output: log.text, cut: log.cut };
  }

  private changed(job: Job) {
    this.o.hooks.changed(this.show(job));
  }

  private moved(job: Job) {
    this.changed(job);
    this.o.hooks.moved(this.show(job));
  }

  /** Starts the preparation. The caller chooses only the action. */
  request(key: unknown): Approval {
    const text = serverText.approvals.errors;
    const action = typeof key === 'string' ? this.actions.get(key) : undefined;
    if (!action) throw new Error(text.unknown([...this.actions.keys()].join(', ')));
    return this.begin(action);
  }

  /**
   * An action built by the core from a fixed template, never from the configuration or a request of the brain: the
   * pull requests module puts the owner's text in `content`. It waits for the same signature as any other.
   */
  offer(action: Action): Approval {
    if (this.actions.has(action.key)) throw new Error(serverText.approvals.errors.unknown(action.key));
    return this.begin(structuredClone(action));
  }

  private begin(action: Action): Approval {
    const text = serverText.approvals.errors;
    if (this.job && ACTIVE.includes(this.job.view.state)) throw new Error(text.busy(this.job.view.name));
    if (Date.now() < this.pausedUntil) throw new Error(text.paused);
    const job = this.create(action);
    this.job = job;
    const { id, name, dir } = job.view;
    this.audit(
      'requested',
      {},
      {
        ...{ id, action: action.key, name, dir, commands: job.view.steps.map(s => s.command) },
        ...(action.content && { target: action.content.target, sends: digestOf(action.content.text) }),
      }
    );
    this.moved(job);
    job.timer = setTimeout(() => this.interrupt(job), PREPARE_MS);
    void this.prepare(job).catch((e: Error) => this.end(job, 'failed', e.message));
    return this.show(job);
  }

  private create(action: Action): Job {
    const id = randomUUID().slice(0, 8);
    const folder = join(this.root, id);
    mkdirSync(folder, { mode: OWNER_ONLY_DIR });
    const [plan, logFile] = [join(folder, 'plan'), join(folder, 'output.log')];
    const { key, name, dir, prepare, run, pinned, content } = action;
    if (content) writeFileSync(plan, content.text, { mode: OWNER_ONLY });
    const commands = [...prepare, ...run].map(c => withPlan(c, plan));
    const steps = commands.map((c, i): ApprovalStep => ({
      phase: i < prepare.length ? 'prepare' : 'run',
      command: shown(c),
      state: 'pending',
    }));
    const definition = action.definition ?? digestOf([key, name, dir, action.branch, prepare, run, pinned]);
    return {
      action,
      commands,
      definition,
      sealed: [...(usesPlan([...prepare, ...run]) ? [plan] : []), ...pinned],
      seal: null,
      folder,
      log: new LogTail(logFile, text => this.o.hooks.output(id, text)),
      current: null,
      stopping: false,
      timer: undefined,
      view: {
        ...{ id, action: key, name, dir, content, code: null, steps, state: 'preparing', error: null, digest: null },
        firstTime: !this.past.some(p => p.definition === definition),
        ...{ requested: Date.now(), expires: null, ended: null, logFile },
      },
    };
  }

  /** The code is read before the plan and once more after it, so a change made in between spoils the plan as well. */
  private async prepare(job: Job) {
    const { action, view } = job;
    const text = serverText.approvals.errors;
    const before = action.inRepo ? await readCode(action.dir) : null;
    view.code = before?.code ?? null;
    if (action.branch !== null) {
      if (view.code?.branch !== action.branch) throw new Error(text.branch(action.branch, view.code?.branch ?? ''));
      if (view.code.changed) throw new Error(text.uncommitted(view.code.changed));
    }
    if (!(await this.runSteps(job, 'prepare'))) return;
    job.seal = await readSeal(action.dir, job.sealed, action.inRepo);
    if (view.state !== 'preparing') return;
    if (job.seal.code !== (before?.fingerprint ?? null)) throw new Error(text.changed);
    clearTimeout(job.timer);
    job.log.read();
    view.digest = digestOf([view.id, action, job.commands, job.seal]);
    view.state = 'waiting';
    view.expires = Date.now() + this.waitMs;
    job.timer = setTimeout(() => this.end(job, 'expired'), this.waitMs);
    this.audit('ready', {}, { id: view.id, digest: view.digest, commit: view.code?.commit, ...job.seal });
    this.moved(job);
  }

  /** One command after another; the first failed one ends the job. */
  private async runSteps(job: Job, phase: ApprovalStep['phase']): Promise<boolean> {
    const { view } = job;
    for (const [i, step] of view.steps.entries()) {
      if (step.phase !== phase) continue;
      if (!ACTIVE.includes(view.state)) return false;
      if (job.stopping) return this.end(job, 'stopped', serverText.approvals.errors.stopped(step.command));
      step.state = 'running';
      this.changed(job);
      appendFileSync(view.logFile, `$ ${step.command}\n`, { mode: OWNER_ONLY });
      job.current = startCommand(job.commands[i]!, job.action.dir, view.logFile);
      const code = await job.current.done;
      job.current = null;
      step.state = code === 0 ? 'done' : 'failed';
      this.audit('step', {}, { id: view.id, step: i + 1, code });
      if (!ACTIVE.includes(view.state)) return false;
      if (code !== 0) {
        const { stopped, step: failed } = serverText.approvals.errors;
        return job.stopping
          ? this.end(job, 'stopped', stopped(step.command))
          : this.end(job, 'failed', failed(step.command, code));
      }
    }
    return true;
  }

  private end(job: Job, state: ApprovalState, error: string | null = null): false {
    const { view } = job;
    if (!ACTIVE.includes(view.state)) return false;
    const approved = view.state === 'running';
    clearTimeout(job.timer);
    Object.assign(view, { state, error, ended: Date.now(), expires: null });
    job.log.close();
    rmSync(join(job.folder, 'plan'), { force: true });
    if (approved) this.remember(job);
    this.audit(state as ApprovalAuditEvent, {}, { id: view.id, name: view.name, error });
    this.moved(job);
    return false;
  }

  /** The clock counts too: timers stand still while the Mac sleeps. */
  private waitingFor(digest: unknown): Job {
    const { job } = this;
    if (!job || job.view.state !== 'waiting' || job.view.digest !== digest || Date.now() >= job.view.expires!)
      throw new Error(serverText.approvals.errors.gone);
    return job;
  }

  startPasskey(caller: TerminalCaller, digest: unknown): Promise<Ceremony<PublicKeyCredentialRequestOptionsJSON>> {
    return this.passkeys.startUnlock(caller, this.waitingFor(digest).view.digest);
  }

  async finishPasskey(caller: TerminalCaller, id: unknown, response: AuthenticationResponseJSON): Promise<void> {
    await this.approve(caller, () => this.passkeys.finishUnlock(caller, id, response));
  }

  startTouchId(caller: TerminalCaller, digest: unknown): TouchIdRequest {
    this.onlyLocally(caller);
    return this.touchId.start(caller, 'approve', this.waitingFor(digest).view.digest!);
  }

  async finishTouchId(caller: TerminalCaller, challenge: string, signature: unknown): Promise<void> {
    this.onlyLocally(caller);
    await this.approve(caller, () => this.touchId.finish(caller, 'approve', challenge, signature));
  }

  private onlyLocally(caller: TerminalCaller) {
    if (caller.remote) throw new Error(serverText.terminal.errors.onlyOnMac);
  }

  /** The proof belongs to one digest. From `running` on nobody can approve the same request again. */
  private async approve(caller: TerminalCaller, prove: () => Proof | Promise<Proof>): Promise<void> {
    let job: Job;
    try {
      const { passkey, subject } = await prove();
      job = this.waitingFor(subject);
      clearTimeout(job.timer);
      Object.assign(job.view, { state: 'running', expires: null });
      const { id, action, digest, code } = job.view;
      this.audit('approved', caller, { id, action, digest, commit: code?.commit, passkey: passkey.id });
    } catch (e) {
      this.audit('approve-failed', caller, { why: (e as Error).message });
      throw e;
    }
    this.remember(job);
    this.moved(job);
    void this.run(job).catch((e: Error) => this.end(job, 'failed', e.message));
  }

  private async run(job: Job) {
    const seal = await readSeal(job.action.dir, job.sealed, job.action.inRepo);
    if (digestOf(seal) !== digestOf(job.seal)) throw new Error(serverText.approvals.errors.changed);
    if (await this.runSteps(job, 'run')) this.end(job, 'done');
  }

  /** Saying no takes no key: it only makes things safer. */
  decline(caller: TerminalCaller, id: unknown): void {
    const { job } = this;
    if (!job || job.view.id !== id || !['preparing', 'waiting'].includes(job.view.state)) return;
    this.pausedUntil = Date.now() + PAUSE_MS;
    this.audit('stop-asked', caller, { id });
    if (job.view.state === 'preparing') this.interrupt(job);
    this.end(job, 'declined');
  }

  /** Asks the running command to end, once, as `^C` would: `tofu` then saves its state. */
  stop(caller: TerminalCaller, id: unknown): void {
    const { job } = this;
    if (!job || job.view.id !== id || job.view.state !== 'running' || job.stopping) return;
    job.stopping = true;
    this.audit('stop-asked', caller, { id });
    job.current?.signal('SIGINT');
  }

  /** Ends a preparation, by force when it does not listen: nothing in it changes anything. */
  private interrupt({ current }: Job) {
    if (!current) return;
    current.signal('SIGINT');
    const kill = setTimeout(() => current.signal('SIGKILL'), KILL_AFTER_MS);
    void current.done.then(() => clearTimeout(kill));
  }

  refused(req: IncomingMessage, why: string): void {
    console.warn(new Date().toISOString(), `[approvals] refused ${req.method} ${req.url}: ${why}`);
    this.audit('refused', { agent: String(req.headers['user-agent'] ?? '?').slice(0, 200) }, { why, path: req.url });
  }

  /** A running command goes on without the server; the ones after it do not start, which the next start reports. */
  dispose(): void {
    const { job } = this;
    if (!job || !ACTIVE.includes(job.view.state)) return;
    clearTimeout(job.timer);
    if (job.view.state === 'preparing') job.current?.signal('SIGKILL');
    if (job.view.state !== 'running')
      this.audit('expired', {}, { id: job.view.id, name: job.view.name, why: 'the server ended' });
    job.view.state = 'interrupted';
    job.log.close();
    rmSync(join(job.folder, 'plan'), { force: true });
  }
}

interface Proof {
  passkey: { id: string };
  subject: string | null;
}
