import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { serverText } from '@shared/locales';
import { PULL_REQUEST_REFRESH_GAP_MS, REVIEW_KINDS } from '@shared/protocol';
import type {
  Approval,
  PullRequestActRequest,
  PullRequestDetail,
  PullRequestItem,
  PullRequestProblem,
  PullRequestReviews,
  PullRequestsState,
  ReviewKind,
  WorkerTask,
} from '@shared/protocol';

import type { Action } from '../approvals/actions';
import { digestOf } from '../approvals/actions';
import type { AgentConfig, PullRequestsConfig } from '../config';
import type { JsonStore } from '../store/json-store';
import { AROUND_REPOS, isCommit, isNumber, isRef, isRepo, publish, read, RULE_FILES, write } from './gh';
import type { GhRunner, RuleFile } from './gh';
import { detailOf, itemOf, oneLine, searchOf } from './parse';
import type { RawPullRequest, RawSearch } from './parse';
import { keyOf, ReviewBoard } from './reviews';
import type { Candidate, Fetched, ReviewTaskSpec } from './reviews';

export { findReviewer, keyOf } from './reviews';

const FILE = 'pull-requests.json';
const OWNER_ONLY_DIR = 0o700;
const OWNER_ONLY = 0o600;
const MAX_TEXT = 20_000;
/** Readings come at least this many minutes apart, and at most this many. */
const POLL_MINUTES = { min: 2, max: 60, default: 5 };
/** How often a missing or signed-out `gh` is looked for again. */
const RECHECK_MS = 10 * 60_000;
/** Below this many points left of GitHub's hourly limit, readings wait until it resets. */
const LOW_LIMIT = 100;
/** Control and invisible characters, which could hide part of a text from the owner who approves it. */
const HIDDEN = /[^\P{C}\n\t]|[\u2028\u2029]/u;
/** What `gh` says when nobody is signed in or the token is no longer good. */
const SIGNED_OUT =
  /auth login|not logged in|authentication required|bad credentials|HTTP 401|token .*(invalid|expired)/i;
/** What GitHub says when it wants fewer requests. */
const RATE_LIMITED = /rate limit|HTTP 429|abuse detection/i;

type GhError = Error & { missing?: boolean };

/** Why the panel cannot show at all, or `null` when the error is a passing one (the network, GitHub). */
export function unavailable(e: GhError): string | null {
  if (e.missing) return 'gh is not installed';
  if (SIGNED_OUT.test(e.message)) return `gh is not signed in (${oneLine(e.message)})`;
  return null;
}

/** What is remembered between starts, so a restart does not announce everything again. */
interface Seen {
  /** Repositories read at least once: only their news is announced. */
  known: string[];
  /** The search has run at least once: from then on all its news is announced. */
  searched?: boolean;
  requested: string[];
  failing: string[];
}

export interface PullRequestHooks {
  /** New lists, or `null` when the panel hides because `gh` is missing or signed out. */
  changed(state: PullRequestsState | null): void;
  /** Somebody asked the owner for a review, or the checks of the owner's pull request failed. */
  notify(kind: 'review' | 'ci', item: PullRequestItem): void;
  /** One line for the server log when the panel shows or hides. */
  log?(line: string): void;
}

export interface PullRequestOptions {
  config: PullRequestsConfig;
  agents: Record<string, AgentConfig>;
  /** The brain's model, for a review when no agent reviews. */
  brainModel: string;
  store: JsonStore;
  dataDir: string;
  gh: GhRunner;
  startTask(spec: ReviewTaskSpec): WorkerTask;
  /** `null` without approvals: then nothing can be written. */
  offer: ((action: Action) => Approval) | null;
  hooks: PullRequestHooks;
}

const byUpdate = (a: PullRequestItem, b: PullRequestItem) => b.updated - a.updated;

/** What one reading found; `failed` names what could not be read: repositories, or `'*'` for the whole search. */
interface Reading {
  mine: PullRequestItem[];
  toReview: PullRequestItem[];
  others: PullRequestItem[];
  problems: PullRequestProblem[];
  failed: Set<string>;
  more: boolean;
}

const ALL = '*';

/**
 * Repositories of the owner's open pull requests outside their own account, most recently updated first: the search
 * looks there for the other pull requests too.
 */
export function aroundRepos(login: string, mine: PullRequestItem[]): string[] {
  const own = `${login.toLowerCase()}/`;
  const repos = [...mine].sort(byUpdate).map(i => i.repo);
  return [...new Set(repos.filter(r => !r.toLowerCase().startsWith(own)))].slice(0, AROUND_REPOS);
}

/**
 * Open pull requests read with the owner's own `gh`: theirs, those waiting for their review and the others around
 * them. Without configured repositories a search finds them everywhere the owner can reach (the others in the owner's
 * own repositories and where they have an open pull request); with them only those repositories are read. The
 * panel shows only while `gh` is there and signed in. Reading happens on a timer; writing only through an approval
 * with the exact text, built from the fixed templates in `gh.ts`. What GitHub returns is written by other people and
 * never treated as instructions.
 */
export class PullRequests {
  readonly repos: string[];
  /** `gh` is there and signed in: the panel shows. */
  available = false;
  private state: PullRequestsState;
  private seen: Seen;
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private reading: Promise<PullRequestsState> | null = null;
  private lastRead = 0;
  private failures = 0;
  private pausedUntil = 0;
  /** Why the panel is hidden, as last written to the log. */
  private hiddenFor: string | null = null;
  private readonly folder: string;
  private readonly board: ReviewBoard;
  /** Approvals of a publication of stamps that are still open: which pull request and commit. */
  private readonly publishing = new Map<string, { key: string; head: string }>();

  constructor(private readonly o: PullRequestOptions) {
    this.repos = [...new Set(Array.isArray(o.config.repos) ? o.config.repos : [])];
    const { reviews: _old, ...saved } = o.store.load<Partial<Seen> & { reviews?: unknown }>(FILE, {});
    this.seen = { known: [], requested: [], failing: [], ...saved };
    this.folder = join(o.dataDir, 'pull-requests');
    mkdirSync(this.folder, { recursive: true, mode: OWNER_ONLY_DIR });
    this.board = new ReviewBoard({
      config: o.config,
      agents: o.agents,
      brainModel: o.brainModel,
      store: o.store,
      folder: this.folder,
      fetch: (repo, number) => this.fetch(repo, number),
      startTask: spec => o.startTask(spec),
      comment: async (repo, number, file) => void (await o.gh(publish.comment(repo, number, file))),
      changed: () => {
        this.state.stamps = this.board.stamps();
        if (this.available) o.hooks.changed(this.current());
      },
      log: line => o.hooks.log?.(line),
      candidates: () => this.candidates(),
    });
    this.state = {
      login: null,
      repos: this.repos,
      mine: [],
      toReview: [],
      others: [],
      checked: null,
      problems: [],
      more: false,
      canAct: !!o.offer,
      stamps: this.board.stamps(),
      autoReview: this.board.autoConfig.enabled,
    };
  }

  /** Lists come from a search rather than from configured repositories. */
  get searching(): boolean {
    return !this.repos.length;
  }

  current(): PullRequestsState {
    return structuredClone(this.state);
  }

  /** What the window gets: the lists, or `null` while the panel is hidden. */
  visible(): PullRequestsState | null {
    return this.available ? this.current() : null;
  }

  /** Reads at once, then again after every `poll` minutes, later after failures or near GitHub's limit. */
  start(): void {
    this.running = true;
    void this.tick();
  }

  stop(): void {
    this.running = false;
    clearTimeout(this.timer);
  }

  private async tick() {
    await this.refresh().catch((e: Error) => this.o.hooks.log?.(`[pull-requests] reading failed: ${e.message}`));
    if (this.running) this.timer = setTimeout(() => void this.tick(), this.nextDelay());
  }

  /** How long until the next reading. */
  nextDelay(now = Date.now()): number {
    if (!this.available) return RECHECK_MS;
    const minutes = Number(this.o.config.poll) || POLL_MINUTES.default;
    const poll = Math.min(POLL_MINUTES.max, Math.max(POLL_MINUTES.min, minutes)) * 60_000;
    const backedOff = Math.min(POLL_MINUTES.max * 60_000, poll * 2 ** Math.min(this.failures, 5));
    return Math.max(backedOff, this.pausedUntil - now);
  }

  /** A refresh asked for by hand; one that has just happened, or one GitHub's limit holds back, is given back as it is. */
  refreshSoon(): Promise<PullRequestsState> {
    const now = Date.now();
    if (now - this.lastRead < PULL_REQUEST_REFRESH_GAP_MS || now < this.pausedUntil)
      return Promise.resolve(this.current());
    return this.refresh();
  }

  refresh(): Promise<PullRequestsState> {
    this.reading ??= this.readAll().finally(() => (this.reading = null));
    return this.reading;
  }

  private async login(): Promise<string> {
    if (this.state.login) return this.state.login;
    const login = oneLine(await this.o.gh(read.login()));
    if (!login) throw new Error(serverText.pullRequests.errors.noLogin);
    return login;
  }

  /** The panel shows from now on; one line in the log when it was hidden. */
  private show(login: string) {
    if (this.available) return;
    this.available = true;
    this.hiddenFor = null;
    const where = this.searching ? 'every repository the account can reach' : this.repos.join(', ');
    this.o.hooks.log?.(`[pull-requests] on: gh signed in as ${login}, reading ${where}`);
  }

  /** The panel hides until `gh` is back; the log hears of it once. */
  private hide(reason: string): PullRequestsState {
    const was = this.available;
    this.available = false;
    this.state.login = null;
    if (this.hiddenFor === null || was) this.o.hooks.log?.(`[pull-requests] hidden: ${reason}`);
    this.hiddenFor = reason;
    if (was) this.o.hooks.changed(null);
    return this.current();
  }

  private async readRepo(repo: string, login: string) {
    const [open, requested] = await Promise.all([
      this.o.gh(read.open(repo)).then(out => JSON.parse(out) as RawPullRequest[]),
      this.o.gh(read.requested(repo)).then(out => JSON.parse(out) as RawPullRequest[]),
    ]);
    const asked = new Set(requested.map(r => r.number));
    const items = open.flatMap(raw => itemOf(repo, raw) ?? []);
    const own = (i: PullRequestItem) => i.author.toLowerCase() === login.toLowerCase();
    return {
      mine: items.filter(own),
      toReview: items.filter(i => asked.has(i.number) && !own(i)),
      others: items.filter(i => !asked.has(i.number) && !own(i)),
    };
  }

  private async readRepos(login: string, found: Reading): Promise<GhError[]> {
    const errors: GhError[] = [];
    await Promise.all(
      this.repos.map(repo =>
        this.readRepo(repo, login).then(
          got => {
            found.mine.push(...got.mine);
            found.toReview.push(...got.toReview);
            found.others.push(...got.others);
          },
          (e: GhError) => {
            errors.push(e);
            found.failed.add(repo);
            found.problems.push({ repo, message: oneLine(e.message) });
          }
        )
      )
    );
    return errors;
  }

  /**
   * One request for every list. The other pull requests are looked for also where the owner's open pull requests were
   * at the last reading; when that has changed the request is made once more, so a new place shows at once. Should
   * that second one fail, the first one's lists stand.
   */
  private async readSearch(login: string, found: Reading): Promise<GhError[]> {
    const own = (i: PullRequestItem) => i.author.toLowerCase() === login.toLowerCase();
    const ask = async (around: string[]) => {
      const got = searchOf(JSON.parse(await this.o.gh(read.search(login, around))) as RawSearch, isRepo);
      const mine = got.mine.filter(own);
      Object.assign(found, {
        mine,
        toReview: got.toReview.filter(i => !own(i)),
        others: got.others.filter(i => !own(i)),
        more: got.cut,
      });
      if (got.remaining !== null && got.remaining < LOW_LIMIT && got.resetAt) this.pausedUntil = got.resetAt;
      return mine;
    };
    try {
      const around = aroundRepos(login, this.state.mine);
      const next = aroundRepos(login, await ask(around));
      if (Date.now() >= this.pausedUntil && next.join() !== around.join()) await ask(next).catch(() => {});
      return [];
    } catch (e) {
      found.failed.add(ALL);
      found.problems.push({ repo: null, message: serverText.pullRequests.errors.gh(oneLine((e as Error).message)) });
      return [e as GhError];
    }
  }

  private async readAll(): Promise<PullRequestsState> {
    this.lastRead = Date.now();
    let login: string;
    try {
      login = await this.login();
    } catch (e) {
      return this.hide(unavailable(e as GhError) ?? `gh did not answer (${oneLine((e as Error).message)})`);
    }
    const found: Reading = { mine: [], toReview: [], others: [], problems: [], failed: new Set(), more: false };
    const errors = await (this.searching ? this.readSearch(login, found) : this.readRepos(login, found));
    const gone = errors.map(unavailable).find(Boolean);
    if (gone) return this.hide(gone);
    this.show(login);
    this.failures = found.problems.length ? this.failures + 1 : 0;
    if (errors.some(e => RATE_LIMITED.test(e.message))) this.failures = Math.max(this.failures, 3);
    const failedHere = (i: PullRequestItem) => found.failed.has(ALL) || found.failed.has(i.repo);
    const mine = [...found.mine, ...this.state.mine.filter(failedHere)];
    const toReview = [...found.toReview, ...this.state.toReview.filter(failedHere)];
    const listed = new Set([...mine, ...toReview].map(i => keyOf(i.repo, i.number)));
    const others = [
      ...new Map(
        [...found.others, ...this.state.others.filter(failedHere)]
          .filter(i => !listed.has(keyOf(i.repo, i.number)))
          .map(i => [keyOf(i.repo, i.number), i])
      ).values(),
    ];
    this.announce(found.mine, found.toReview, found.failed);
    Object.assign(this.state, {
      login,
      mine: mine.sort(byUpdate),
      toReview: toReview.sort(byUpdate),
      others: others.sort(byUpdate),
      checked: Date.now(),
      problems: found.problems,
      more: found.more,
      stamps: this.board.stamps(),
    });
    this.o.hooks.changed(this.current());
    void this.board.autoReview();
    return this.current();
  }

  /** The pull requests on the lists, those waiting for the owner first, then theirs, then the others. */
  private candidates(): Candidate[] {
    const login = this.state.login?.toLowerCase();
    const seen = new Set<string>();
    return [...this.state.toReview, ...this.state.mine, ...this.state.others].flatMap(item => {
      const key = keyOf(item.repo, item.number);
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ item, own: item.author.toLowerCase() === login }];
    });
  }

  /**
   * New requests for a review and newly failed checks of the owner's pull requests. The first reading of a repository
   * (or the first search) only takes note; what could not be read keeps what was known about it.
   */
  private announce(mine: PullRequestItem[], toReview: PullRequestItem[], failed: Set<string>) {
    const repoOf = (k: string) => k.slice(0, k.lastIndexOf('#'));
    const kept = (keys: string[]) => keys.filter(k => failed.has(ALL) || failed.has(repoOf(k)));
    const known = (i: PullRequestItem) => (this.searching ? !!this.seen.searched : this.seen.known.includes(i.repo));
    const requested = [...new Set([...toReview.map(i => keyOf(i.repo, i.number)), ...kept(this.seen.requested)])];
    const failing = [
      ...new Set([
        ...mine.filter(i => i.ci === 'failing').map(i => keyOf(i.repo, i.number)),
        ...kept(this.seen.failing),
      ]),
    ];
    for (const i of toReview.filter(known))
      if (!this.seen.requested.includes(keyOf(i.repo, i.number))) this.o.hooks.notify('review', i);
    for (const i of mine.filter(known))
      if (i.ci === 'failing' && !this.seen.failing.includes(keyOf(i.repo, i.number))) this.o.hooks.notify('ci', i);
    const read = this.repos.filter(r => !failed.has(r));
    const searched = !!this.seen.searched || (this.searching && !failed.has(ALL));
    this.seen = { ...this.seen, known: [...new Set([...this.seen.known, ...read])], searched, requested, failing };
    this.save();
  }

  private save() {
    this.o.store.save(FILE, this.seen, OWNER_ONLY);
  }

  /**
   * A pull request the panel may touch: in a configured repository, or, for a search, one of those on the lists
   * (the other pull requests included).
   */
  private allowed(repo: unknown, number: unknown): { repo: string; number: number } {
    const text = serverText.pullRequests.errors;
    if (!this.available) throw new Error(text.unavailable);
    if (this.searching) {
      const listed = [...this.state.mine, ...this.state.toReview, ...this.state.others].find(
        i => i.repo === repo && i.number === number
      );
      if (!listed) throw new Error(text.notListed);
      return { repo: listed.repo, number: listed.number };
    }
    if (typeof repo !== 'string' || !this.repos.includes(repo)) throw new Error(text.repo(this.repos.join(', ')));
    if (!isNumber(number)) throw new Error(text.number);
    return { repo, number };
  }

  async detail(repoIn: unknown, numberIn: unknown): Promise<PullRequestDetail> {
    const { repo, number } = this.allowed(repoIn, numberIn);
    const found = detailOf(repo, JSON.parse(await this.o.gh(read.detail(repo, number))) as RawPullRequest);
    if (!found) throw new Error(serverText.pullRequests.errors.notFound);
    return found;
  }

  /** What a review needs: the detail, the comments, the diff and the rules of the repository from its base branch. */
  private async fetch(repo: string, number: number): Promise<Fetched> {
    const [raw, comments, diff] = await Promise.all([
      this.o.gh(read.detail(repo, number)).then(out => JSON.parse(out) as RawPullRequest),
      this.o.gh(read.comments(repo, number)).then(
        out => (JSON.parse(out) as { comments?: { author?: { login?: string }; body?: string }[] }).comments ?? [],
        () => []
      ),
      this.o.gh(read.diff(repo, number)),
    ]);
    const detail = detailOf(repo, raw);
    if (!detail) throw new Error(serverText.pullRequests.errors.notFound);
    const notes = comments.map(c => ({ author: oneLine(c.author?.login) || '?', body: String(c.body ?? '') }));
    return { detail, comments: notes, diff, rules: await this.rules(repo, detail.base) };
  }

  /**
   * `.sentinel/review.md` of the base branch when there is one, else its AGENTS.md and CONTRIBUTING.md. Never the
   * pull request's own branch, so a change cannot rewrite the rules it is judged by.
   */
  private async rules(repo: string, base: string): Promise<{ file: RuleFile; text: string }[]> {
    if (!isRef(base)) return [];
    const got = await Promise.all(
      RULE_FILES.map(file =>
        this.o.gh(read.rules(repo, file, base)).then(
          text => ({ file, text }),
          () => null
        )
      )
    );
    const found = got.filter((r): r is { file: RuleFile; text: string } => !!r?.text.trim());
    const own = found.find(r => r.file === '.sentinel/review.md');
    if (own) return [own];
    const root = found.some(r => r.file === 'CONTRIBUTING.md');
    return found.filter(r => !(root && r.file === '.github/CONTRIBUTING.md'));
  }

  /** The pull request on the lists, or as configured; its head comes from the detail when not listed. */
  private async itemFor(repo: string, number: number): Promise<PullRequestItem> {
    const listed = [...this.state.mine, ...this.state.toReview, ...this.state.others].find(
      i => i.repo === repo && i.number === number
    );
    if (listed) return listed;
    const found = itemOf(repo, JSON.parse(await this.o.gh(read.detail(repo, number))) as RawPullRequest);
    if (!found) throw new Error(serverText.pullRequests.errors.notFound);
    return found;
  }

  /**
   * Read-only reviews by the reviewing agents, asked for by the owner: both kinds, or one. The server saves the
   * description, comments, diff, rubric and rules into a folder; the agents get only that folder and tools that read.
   */
  async review(repoIn: unknown, numberIn: unknown, kindIn?: unknown): Promise<WorkerTask[]> {
    const { repo, number } = this.allowed(repoIn, numberIn);
    if (kindIn !== undefined && !REVIEW_KINDS.includes(kindIn as ReviewKind))
      throw new Error(serverText.pullRequests.errors.kind);
    const kinds = kindIn === undefined ? REVIEW_KINDS : [kindIn as ReviewKind];
    return this.board.start(await this.itemFor(repo, number), kinds, false);
  }

  /** Both reviews of a pull request in full. */
  reviews(repoIn: unknown, numberIn: unknown): PullRequestReviews {
    const { repo, number } = this.allowed(repoIn, numberIn);
    return this.board.reviews(keyOf(repo, number));
  }

  /** A task of the team finished; a review among them gets checked and stamped, and the next automatic one may start. */
  finished(task: WorkerTask): void {
    this.board.finished(task);
    if (this.available) void this.board.autoReview();
  }

  /** An approval ended; a publication of stamps that went through is remembered. */
  approvalEnded(approval: Approval): void {
    const asked = this.publishing.get(approval.id);
    if (!asked || ['preparing', 'waiting', 'running'].includes(approval.state)) return;
    this.publishing.delete(approval.id);
    if (approval.state === 'done') this.board.markPublished(asked.key, asked.head, false);
  }

  /**
   * Asks for an approval of a comment, a review or a merge. Nothing goes to GitHub here: the approval window shows the
   * exact text and the commands, and only the owner's key starts them.
   */
  async act(req: Partial<PullRequestActRequest>): Promise<Approval> {
    const text = serverText.pullRequests.errors;
    if (!this.o.offer) throw new Error(text.noApprovals);
    const { repo, number } = this.allowed(req.repo, req.number);
    const { action, method = 'squash', head } = req;
    if (!isCommit(head)) throw new Error(text.head);
    if (req.body !== undefined && typeof req.body !== 'string') throw new Error(text.body);
    const body = (req.body ?? '').replace(/\r\n?/g, '\n');
    if (body.length > MAX_TEXT) throw new Error(text.tooLong(MAX_TEXT));
    if (HIDDEN.test(body)) throw new Error(text.hidden);
    const run =
      action === 'comment' || action === 'publishReview'
        ? write.comment(repo, number)
        : action === 'approve'
          ? write.approve(repo, number, !!body.trim())
          : action === 'requestChanges'
            ? write.requestChanges(repo, number)
            : action === 'merge'
              ? write.merge(repo, number, method, head)
              : null;
    if (!run) throw new Error(text.action);
    const stamps = action === 'publishReview' ? this.board.comment(keyOf(repo, number), head) : null;
    if (action === 'publishReview' && !stamps) throw new Error(text.nothingToPublish);
    if ((action === 'comment' || action === 'requestChanges') && !body.trim()) throw new Error(text.empty);
    const now = JSON.parse(await this.o.gh(read.detail(repo, number))) as RawPullRequest;
    if (now.headRefOid !== head) throw new Error(text.moved);
    const names = serverText.pullRequests.actions;
    const label = action === 'merge' ? names.mergeWith(method) : names[action!];
    const approval = this.o.offer({
      key: `pull-request-${action}`,
      name: names.name(label, repo, number),
      dir: this.folder,
      branch: null,
      prepare: [],
      run: [[...run]],
      pinned: [],
      content: {
        target: `${repo} #${number} · ${head.slice(0, 8)}`,
        label,
        text: stamps ?? (action === 'merge' ? '' : body),
      },
      inRepo: false,
      definition: digestOf(['pull-request', action, action === 'merge' ? method : null]),
    });
    if (stamps) this.publishing.set(approval.id, { key: keyOf(repo, number), head });
    return approval;
  }
}
