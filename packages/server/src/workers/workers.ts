import { execFile, spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { closeSync, mkdirSync, openSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { language, savedTaskStatus, serverText } from '@shared/locales';
import { byTurn, isEndedStatus, isPendingStatus, MAX_PARALLEL, MAX_PLAN_TASKS, TASK_STATUS } from '@shared/protocol';
import type {
  ExternalSession,
  QueueItem,
  QueueView,
  TaskList,
  TaskPlanRequest,
  TaskPlanResult,
  TaskStartRequest,
  TaskWait,
  WorkerTask,
} from '@shared/protocol';

import { describeTool } from '../activity/describe-tool';
import type { SentinelConfig } from '../config';
import type { StreamMessage } from '../brain/stream-json';
import type { RateLimitInfo } from '../limits/usage-report';
import { platform } from '../platform';
import { newId } from '../store/json-store';
import type { JsonStore } from '../store/json-store';
import { short } from '../util/text';
import { OutputFollower, readTail } from './output';
import { clampPriority, dependentsOf, findCycle, kept, placeBefore, planSettled, schedule } from './queue';
import { forEveryShell, READ_ONLY_TOOLS, WORKER_DISALLOWED, workerPrompt, WRITING_TOOLS } from './rules';

export interface WorkerEvents {
  change: [TaskList];
  /** An agent has started on a task, at once or when its turn came. */
  started: [WorkerTask];
  finished: [WorkerTask];
  rateLimit: [RateLimitInfo | undefined];
  /** Tasks that have just become blocked, and the task at the start of the chain that ended without success. */
  blocked: [WorkerTask[], WorkerTask];
  /** None of the plan's tasks runs or waits any more: its tasks. */
  planSettled: [WorkerTask[]];
}

/** What keeps another agent from starting besides the number of places. */
export interface ResourceCheck {
  blocker(now: number): TaskWait | null;
  refresh(): Promise<void>;
}

export interface WorkersOptions {
  /** One output file per task: the agents write there, so they outlive a restart of the server. */
  dir: string;
  /** Agents at once; the config's `maxParallel` when not given. */
  maxParallel?: () => number;
  resources?: ResourceCheck;
}

/** The core's own tasks: a folder of their own instead of a project, and only tools that read. */
export interface CoreTask {
  dir: string;
  label: string;
  readOnly: true;
  /** Started by itself: not announced when it starts or finishes, only written to the work log at the end. */
  quiet?: boolean;
}

const FILE = 'workers.json';
const KEEP_ON_DISK = 60;
const SHOWN = 20;
const LOG_LINES = 30;
const EXTERNAL_EVERY_MS = 15_000;
const TICK_MS = 2000;

const ended = (w: WorkerTask) => isEndedStatus(w.status);
const startOfDay = (now: number) => new Date(now).setHours(0, 0, 0, 0);
const keysOf = (after: unknown): string[] => (Array.isArray(after) ? after.map(String) : []);

/**
 * The team: every task is a separate `claude -p` session in the agent's repo (optionally in its own git worktree).
 * Tasks wait in a queue that lasts across restarts: for the tasks they run after, for their time and for a free place
 * (at most `maxParallel` at once, and none while the Mac or the subscription is short). Each agent writes into a file
 * of its own and runs apart from the server, so an agent that was working when the server stopped is found again by
 * its process number and followed to the end instead of being started twice.
 */
export class Workers extends EventEmitter<WorkerEvents> {
  private items: WorkerTask[];
  private readonly procs = new Map<string, ChildProcess>();
  /** Agents started before a restart of the server: their process numbers. */
  private readonly adopted = new Map<string, number>();
  private readonly followers = new Map<string, OutputFollower>();
  /** Tasks that ended while the server was off, announced once the server is up. */
  private readonly recovered: WorkerTask[] = [];
  private readonly settledPlans = new Set<string>();
  private external: ExternalSession[] = [];
  private readonly timer: NodeJS.Timeout;
  private tickTimer: NodeJS.Timeout | undefined;
  private saveTimer: NodeJS.Timeout | undefined;
  private lastSeq = 0;
  private disposed = false;

  constructor(
    private readonly config: SentinelConfig,
    private readonly store: JsonStore,
    private readonly o: WorkersOptions
  ) {
    super();
    this.items = store.load<WorkerTask[]>(FILE, []).map(w => ({ ...w, status: savedTaskStatus[w.status] ?? w.status }));
    for (const w of this.items) {
      this.lastSeq = Math.max(this.lastSeq, w.seq ?? w.queued ?? 0);
      if (w.status === TASK_STATUS.running) this.reconcile(w);
    }
    for (const plan of this.plans()) if (planSettled(this.items, plan)) this.settledPlans.add(plan);
    this.timer = setInterval(() => this.refreshExternal(), EXTERNAL_EVERY_MS);
    this.refreshExternal();
  }

  /** The name of a task's session on the command line, which also tells its process apart from others. */
  private marker = (w: WorkerTask) => `sentinel-${w.project}-${w.id}`;

  private files(id: string) {
    return { out: join(this.o.dir, `${id}.jsonl`), err: join(this.o.dir, `${id}.err`) };
  }

  private plans(): Set<string> {
    return new Set(this.items.map(w => w.plan).filter((p): p is string => !!p));
  }

  /**
   * A task that was running when the server stopped: still working (followed further), ended with its result in the
   * file (taken from there), or gone without one (interrupted). Older versions kept no process number.
   */
  private reconcile(w: WorkerTask) {
    if (w.pid && platform.isAlive(w.pid, this.marker(w))) {
      this.adopted.set(w.id, w.pid);
      this.follow(w);
      return;
    }
    if (w.pid) {
      w.log = [];
      w.tools = 0;
      new OutputFollower(this.files(w.id).out, line => this.line(w, line, true)).close();
    }
    if (w.status === TASK_STATUS.running) {
      w.status = TASK_STATUS.interrupted;
      if (w.pid) w.result ||= serverText.tasks.noResult;
    }
    w.ended ||= Date.now();
    this.recovered.push(w);
  }

  /** Starts the queue: announces what ended while the server was off and starts what may start. */
  resume(): void {
    for (const w of this.recovered.splice(0)) this.emit('finished', w);
    this.tickTimer ??= setInterval(() => this.tick(), TICK_MS);
    this.pump();
    this.persist();
  }

  private tick() {
    for (const [id, pid] of this.adopted) {
      const w = this.get(id);
      if (!w || !platform.isAlive(pid, this.marker(w))) this.finish(id, null);
    }
    const pending = this.items.some(w => isPendingStatus(w.status));
    if (this.o.resources) void this.o.resources.refresh().then(() => pending && this.pump());
    else if (pending) this.pump();
  }

  private persist() {
    clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
    const keep = kept(this.items, KEEP_ON_DISK);
    if (keep.length !== this.items.length) {
      const stay = new Set(keep);
      for (const w of this.items.filter(x => !stay.has(x))) {
        const f = this.files(w.id);
        rmSync(f.out, { force: true });
        rmSync(f.err, { force: true });
      }
      this.items = keep;
    }
    this.store.save(FILE, this.items);
    this.emit('change', this.list());
  }

  private persistSoon() {
    if (this.disposed) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.persist(), 300);
  }

  /** Agents whose process runs now, started by this server or found again after a restart. */
  get live(): number {
    return this.procs.size + this.adopted.size;
  }

  /** How many agents may work at once now. */
  limit(): number {
    const n = Math.round(this.o.maxParallel?.() ?? this.config.maxParallel ?? 5);
    return Math.max(1, Math.min(MAX_PARALLEL, Number.isFinite(n) ? n : 5));
  }

  list(): TaskList {
    const recent = new Set(this.items.filter(ended).slice(-SHOWN));
    const own = this.items
      .filter(w => !ended(w) || recent.has(w))
      .reverse()
      .map(({ log, ...w }) => ({ ...w, last: log?.at(-1) || null }));
    return { own, external: this.external, slots: { running: this.live, limit: this.limit() } };
  }

  get(id: string): WorkerTask | undefined {
    return this.items.find(w => w.id === id);
  }

  /** Checks a request and fills the defaults; throws with a message for the brain when something is wrong. */
  private create(req: TaskStartRequest, core?: CoreTask, plan?: { id: string; title: string }): WorkerTask {
    const { config } = this;
    const text = serverText.tasks;
    const { agent, prompt, title, model } = req;
    if (typeof prompt !== 'string' || !prompt.trim()) throw new Error(text.noPrompt);
    const spec = agent ? config.agents[agent] : null;
    if (agent && !spec) throw new Error(text.unknownAgent(agent, Object.keys(config.agents).join(', ')));
    const project = core ? core.label : req.project || spec?.project;
    const worktree = core ? false : (req.worktree ?? spec?.worktree);
    if (!project || (!core && !config.projects[project]))
      throw new Error(text.unknownProject(project, Object.keys(config.projects).join(', ')));
    let notBefore: number | null = null;
    if (req.notBefore !== undefined && req.notBefore !== null && req.notBefore !== '') {
      notBefore = typeof req.notBefore === 'number' ? req.notBefore : Date.parse(String(req.notBefore));
      if (!Number.isFinite(notBefore)) throw new Error(text.badTime);
    }
    const after = [...new Set(keysOf(req.after))];
    if (after.length > MAX_PLAN_TASKS) throw new Error(text.tooMany(MAX_PLAN_TASKS));
    const now = Date.now();
    this.lastSeq = Math.max(this.lastSeq + 1, now);
    return {
      id: newId(),
      agent: agent || null,
      project,
      title: (typeof title === 'string' && title.trim()) || short(prompt, 60),
      prompt,
      model: model || config.worker.model,
      worktree: !!worktree,
      status: TASK_STATUS.queued,
      queued: now,
      started: null,
      ended: null,
      sessionId: null,
      result: null,
      tools: 0,
      log: [],
      after,
      priority: clampPriority(req.priority ?? 0),
      seq: this.lastSeq,
      notBefore,
      onFailure: req.onFailure === 'continue' ? 'continue' : 'block',
      attempt: 1,
      ...(plan && { plan: plan.id, planTitle: plan.title }),
      ...(core && { dir: core.dir, readOnly: true }),
      ...(core?.quiet && { quiet: true }),
    };
  }

  /**
   * Puts a task into the queue; it starts at once when nothing holds it back. `core` is for the core's own tasks,
   * e.g. a review of a pull request. Requests over HTTP never get here with it.
   */
  start(req: TaskStartRequest, core?: CoreTask): WorkerTask {
    const w = this.create(req, core);
    for (const id of w.after!) if (!this.get(id)) throw new Error(serverText.tasks.unknownTask(id));
    this.items.push(w);
    this.pump();
    this.persist();
    return w;
  }

  /**
   * A whole plan at once: keys name its tasks, `after` names keys of the plan or ids of tasks that exist. Nothing is
   * created unless all of it is valid and has no cycle.
   */
  plan(req: TaskPlanRequest): TaskPlanResult {
    const text = serverText.tasks;
    const list = Array.isArray(req?.tasks) ? req.tasks : [];
    if (!list.length) throw new Error(text.emptyPlan);
    if (list.length > MAX_PLAN_TASKS) throw new Error(text.tooMany(MAX_PLAN_TASKS));
    const keys = list.map(t => String(t?.key ?? '').trim());
    keys.forEach((key, i) => {
      if (!key) throw new Error(text.noKey(i + 1));
      if (keys.indexOf(key) !== i) throw new Error(text.duplicateKey(key));
    });
    const graph: Record<string, string[]> = {};
    list.forEach((t, i) => {
      const after = keysOf(t.after);
      for (const a of after) if (!keys.includes(a) && !this.get(a)) throw new Error(text.unknownAfter(keys[i]!, a));
      graph[keys[i]!] = after.filter(a => keys.includes(a));
    });
    const cycle = findCycle(graph);
    if (cycle) throw new Error(text.cycle(cycle.join(' → ')));
    const plan = { id: newId(), title: (typeof req.title === 'string' && req.title.trim()) || text.planTitle };
    const made = list.map(t => this.create({ ...t, after: [] }, undefined, plan));
    const ids = Object.fromEntries(keys.map((k, i) => [k, made[i]!.id]));
    list.forEach((t, i) => (made[i]!.after = [...new Set(keysOf(t.after).map(a => ids[a] ?? a))]));
    this.items.push(...made);
    this.pump();
    this.persist();
    return { plan: plan.id, ids };
  }

  /** Sets every waiting task's state and starts the ready ones while there is room. */
  pump(): void {
    if (this.disposed) return;
    const now = Date.now();
    const s = schedule(this.items, {
      live: this.live,
      limit: this.limit(),
      now,
      resources: () => this.o.resources?.blocker(now) ?? null,
    });
    for (const w of s.launch) this.launch(w);
    const byCause = new Map<WorkerTask, WorkerTask[]>();
    for (const { task } of s.blocked) {
      const cause = this.rootCause(task);
      byCause.set(cause, [...(byCause.get(cause) ?? []), task]);
    }
    for (const [cause, tasks] of byCause) this.emit('blocked', tasks, cause);
    this.checkPlans();
    if (s.changed || s.launch.length) this.persistSoon();
  }

  /** The task that ended without success at the start of a chain of blocked ones. */
  private rootCause(w: WorkerTask): WorkerTask {
    let cur = w;
    for (let i = 0; i <= this.items.length && cur.wait?.kind === 'blocked'; i++) {
      const by = this.get(cur.wait.by);
      if (!by) break;
      cur = by;
    }
    return cur;
  }

  private checkPlans() {
    for (const plan of this.plans()) {
      const settled = planSettled(this.items, plan);
      if (settled && !this.settledPlans.has(plan)) {
        this.settledPlans.add(plan);
        this.emit(
          'planSettled',
          this.items.filter(w => w.plan === plan)
        );
      } else if (!settled) this.settledPlans.delete(plan);
    }
  }

  private launch(w: WorkerTask) {
    const { config } = this;
    const spec = w.agent ? config.agents[w.agent] : null;
    const { id, prompt, project, worktree, readOnly } = w;
    const cwd = w.dir ?? config.projects[project]!.path;
    w.status = TASK_STATUS.running;
    w.started = Date.now();
    w.wait = null;
    const args = [
      ...(platform.shortCommandLine ? ['-p'] : ['-p', prompt]),
      ...['--output-format', 'stream-json'],
      '--verbose',
      ...['--model', w.model],
      ...['--effort', config.worker.effort],
      ...['--permission-mode', readOnly ? 'default' : 'auto'],
      ...['--permission-prompts', 'none'],
      ...['--append-system-prompt', workerPrompt(spec ?? null, config.user)],
      ...(readOnly ? ['--restricted', '--strict-mcp-config', '--tools', READ_ONLY_TOOLS.join(',')] : []),
      ...['--disallowedTools', ...forEveryShell(WORKER_DISALLOWED), ...(readOnly ? WRITING_TOOLS : [])],
      ...['-n', this.marker(w)],
    ];
    if (worktree) args.push('--worktree', (w.attempt ?? 1) > 1 ? `sentinel-${id}-${w.attempt}` : `sentinel-${id}`);
    const claude = platform.claude();
    const files = this.files(id);
    mkdirSync(this.o.dir, { recursive: true });
    const out = openSync(files.out, 'w');
    const err = openSync(files.err, 'w');
    let proc: ChildProcess;
    try {
      proc = spawn(claude.file, [...claude.args, ...args], {
        cwd,
        detached: true,
        stdio: [platform.shortCommandLine ? 'pipe' : 'ignore', out, err],
        env: { ...process.env, SENTINEL_WORKER: id },
        windowsHide: true,
      });
    } finally {
      closeSync(out);
      closeSync(err);
    }
    proc.unref();
    proc.stdin?.on('error', () => {});
    proc.stdin?.end(prompt);
    w.pid = proc.pid;
    this.procs.set(id, proc);
    this.follow(w);
    proc.on('error', e => {
      w.result ||= e.message;
      this.finish(id, -1);
    });
    proc.on('exit', code => this.finish(id, code));
    this.emit('started', w);
  }

  /**
   * Reads the agent's output file from the start, so a task found again after a restart has its whole log. Rate limit
   * events already in the file are old news and are not passed on.
   */
  private follow(w: WorkerTask) {
    w.log = [];
    w.tools = 0;
    this.followers.get(w.id)?.close();
    let quiet = true;
    const follower = new OutputFollower(this.files(w.id).out, line => this.line(w, line, quiet));
    follower.read();
    quiet = false;
    this.followers.set(w.id, follower);
  }

  private line(w: WorkerTask, line: string, quiet = false) {
    try {
      this.handle(w, JSON.parse(line) as StreamMessage, quiet);
    } catch {}
  }

  /**
   * The agent's process has ended. `code` is `null` for an agent found again after a restart, whose exit code nobody
   * saw: without a result in its file it counts as interrupted.
   */
  private finish(id: string, code: number | null) {
    if (this.disposed) return;
    const known = this.procs.has(id);
    if (!known && !this.adopted.has(id)) return;
    this.procs.delete(id);
    this.adopted.delete(id);
    this.followers.get(id)?.close();
    this.followers.delete(id);
    const w = this.get(id);
    if (!w) return;
    if (w.status === TASK_STATUS.running) {
      if (code === 0) w.status = TASK_STATUS.done;
      else if (!known) {
        w.status = TASK_STATUS.interrupted;
        w.result ||= serverText.tasks.noResult;
      } else {
        w.status = TASK_STATUS.failed;
        w.result ||=
          readTail(this.files(id).err, 1500).trim().split('\n').slice(-4).join('\n') ||
          serverText.tasks.exitCode(code ?? -1);
      }
    }
    w.ended = Date.now();
    this.persist();
    this.emit('finished', w);
    this.pump();
  }

  private handle(w: WorkerTask, m: StreamMessage, quiet: boolean) {
    if (m.type === 'system' && m.subtype === 'init') {
      w.sessionId = m.session_id ?? null;
      w.cwd = m.cwd;
    } else if (m.type === 'assistant' && !m.parent_tool_use_id) {
      for (const c of m.message?.content || []) {
        if (c.type === 'tool_use') {
          w.tools++;
          w.log.push(describeTool(c.name ?? '', c.input));
        } else if (c.type === 'text' && c.text?.trim()) w.log.push(short(c.text.trim().replace(/\s+/g, ' ')));
      }
      w.log = w.log.slice(-LOG_LINES);
    } else if (m.type === 'result') {
      if (w.status === TASK_STATUS.running) w.status = m.subtype === 'success' ? TASK_STATUS.done : TASK_STATUS.failed;
      w.result = m.result || m.subtype || null;
      w.turns = m.num_turns;
    } else {
      if (m.type === 'rate_limit_event' && !quiet) this.emit('rateLimit', m.rate_limit_info);
      return;
    }

    if (!quiet) this.persistSoon();
  }

  private kill(w: WorkerTask) {
    const proc = this.procs.get(w.id);
    if (proc) platform.stop(proc);
    else if (this.adopted.has(w.id)) platform.stopPid(this.adopted.get(w.id)!);
  }

  /** Cancels a task (and, when asked, the tasks waiting for it): one that has not started will not, a running one stops. */
  cancel(id: string, withDependents = false): WorkerTask | null {
    const w = this.get(id);
    if (!w) return null;
    for (const t of [w, ...(withDependents ? dependentsOf(this.items, id) : [])]) {
      if (isPendingStatus(t.status)) {
        t.status = TASK_STATUS.stopped;
        t.ended = Date.now();
        t.wait = null;
      } else if (t.status === TASK_STATUS.running) {
        t.status = TASK_STATUS.stopped;
        this.kill(t);
      }
    }
    this.pump();
    this.persist();
    return w;
  }

  /** Tasks that wait for this one, directly or not, and have not started. */
  dependents(id: string): WorkerTask[] {
    return dependentsOf(this.items, id);
  }

  stop(id: string): WorkerTask | null {
    return this.cancel(id);
  }

  /** Sets the priority of a task (-9 to 9); it counts while the task has not started. */
  reprioritize(id: string, priority: number): WorkerTask | null {
    const w = this.get(id);
    if (!w) return null;
    w.priority = clampPriority(priority);
    this.pump();
    this.persist();
    return w;
  }

  bump(id: string): WorkerTask | null {
    const w = this.get(id);
    return w ? this.reprioritize(id, (w.priority ?? 0) + 1) : null;
  }

  /** Moves a task that has not started just before another one, or to the end of the queue (`null`). */
  move(id: string, before: string | null): WorkerTask | null {
    const w = this.get(id);
    if (!w || !isPendingStatus(w.status) || before === id) return null;
    placeBefore(this.items, w, before);
    this.pump();
    this.persist();
    return w;
  }

  /** Runs a failed, stopped or interrupted task again under the same id, so the tasks after it wait for it again. */
  retry(id: string): WorkerTask | null {
    const w = this.get(id);
    if (!w) return null;
    if (!ended(w) || w.status === TASK_STATUS.done) throw new Error(serverText.tasks.cannotRetry(w.title));
    Object.assign(w, {
      status: TASK_STATUS.queued,
      queued: Date.now(),
      started: null,
      ended: null,
      sessionId: null,
      result: null,
      tools: 0,
      turns: undefined,
      log: [],
      wait: null,
      pid: undefined,
      notBefore: null,
      attempt: (w.attempt ?? 1) + 1,
    });
    this.pump();
    this.persist();
    return w;
  }

  /** Lets a blocked task run although a task before it did not succeed. */
  force(id: string): WorkerTask | null {
    const w = this.get(id);
    if (!w || w.status !== TASK_STATUS.blocked) return null;
    w.onFailure = 'continue';
    this.pump();
    this.persist();
    return w;
  }

  /** The queue in lanes and in words, for the brain (GET /api/queue). */
  queue(now = Date.now()): QueueView {
    const text = serverText.queue;
    const title = (id: string) => this.get(id)?.title ?? id;
    const time = (ms: number) => new Date(ms).toLocaleString(language.tag, { hour: '2-digit', minute: '2-digit' });
    const item = (w: WorkerTask, note: string): QueueItem => ({
      id: w.id,
      title: w.title,
      agent: w.agent,
      status: w.status,
      priority: w.priority ?? 0,
      plan: w.planTitle ?? null,
      after: (w.after ?? []).map(title),
      note,
    });
    const why = (w: WorkerTask) => (w.wait ? text.why(w.wait, title, time) : '');
    const pending = this.items.filter(w => isPendingStatus(w.status)).sort(byTurn);
    const lane = (status: string) => pending.filter(w => w.status === status).map(w => item(w, why(w)));
    const today = startOfDay(now);
    return {
      running: this.live,
      limit: this.limit(),
      lanes: {
        running: this.items
          .filter(w => w.status === TASK_STATUS.running)
          .map(w => item(w, text.runningSince(time(w.started ?? now)))),
        queued: lane(TASK_STATUS.queued),
        waiting: lane(TASK_STATUS.waiting),
        blocked: lane(TASK_STATUS.blocked),
        doneToday: this.items
          .filter(w => ended(w) && (w.ended ?? 0) >= today)
          .reverse()
          .map(w => item(w, text.endedAt(time(w.ended!)))),
      },
    };
  }

  /** Other Claude Code sessions on this Mac, from `claude agents --json`. */
  private refreshExternal() {
    const claude = platform.claude();
    const args = [...claude.args, 'agents', '--json'];
    execFile(claude.file, args, { timeout: 10_000, windowsHide: true }, (err, out) => {
      if (err) return;
      try {
        const rows = JSON.parse(out) as (ExternalSession & { name?: string })[];
        this.external = rows
          .filter(r => !(r.name || '').startsWith('sentinel'))
          .map(r => ({ name: r.name, cwd: r.cwd, status: r.status, kind: r.kind, startedAt: r.startedAt }));
        this.emit('change', this.list());
      } catch {}
    });
  }

  /** Stops the timers and saves. Agents keep working: the next server finds them again. */
  dispose(): void {
    if (this.saveTimer) this.persist();
    this.disposed = true;
    clearInterval(this.timer);
    clearInterval(this.tickTimer);
    for (const f of this.followers.values()) f.stop();
  }
}
