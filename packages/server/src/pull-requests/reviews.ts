import { randomBytes } from 'node:crypto';
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { reviewText, serverText } from '@shared/locales';
import { LARGE_CHANGE_LINES, REVIEW_KINDS, TASK_STATUS } from '@shared/protocol';
import type {
  PublishedStamp,
  PullRequestDetail,
  PullRequestItem,
  PullRequestReviews,
  PullRequestStamps,
  ReviewKind,
  ReviewRun,
  WorkerTask,
} from '@shared/protocol';

import type { AgentConfig, AutoReviewConfig, PullRequestsConfig } from '../config';
import { changedLines, diffFiles, isDependencyUpdate } from './changes';
import type { RuleFile } from './gh';
import { oneLine } from './parse';
import { commentOf } from './review-comment';
import { capScope, InvalidReview, readResult, stampOf } from './review-result';

const FILE = 'pull-request-reviews.json';
const OWNER_ONLY_DIR = 0o700;
const OWNER_ONLY = 0o600;
/** Review folders kept on disk, besides those of reviews still running. */
const KEEP_FOLDERS = 40;
/** Pull requests whose reviews are remembered. */
const KEEP_ENTRIES = 100;
const MAX_DIFF = 2 * 1024 * 1024;
const MAX_RULES = 40_000;
const DAY_MS = 86_400_000;

/** Used where the configuration leaves something out. */
export const AUTO_REVIEW_DEFAULTS: AutoReviewConfig = {
  enabled: true,
  maxParallel: 2,
  maxPerDay: 24,
  maxAgeDays: 14,
  drafts: false,
  lightModel: 'sonnet',
};

export const keyOf = (repo: string, number: number): string => `${repo}#${number}`;

const QUALITY = /quality|jako(?:s|\u015b)c|temida|themis/i;
const SECURITY = /secur|bezpiecz|cerber/i;
const REVIEWER = /review|recenz|cerber|przegl/i;

/**
 * The agent of a review: the one in `reviewers` (for security also the older `reviewer`), else one whose key, name
 * or role says it does that kind of review; for security also any reviewer that is not the quality one. `null`: a
 * task on the brain's model.
 */
export function findReviewer(
  config: Partial<PullRequestsConfig>,
  agents: Record<string, AgentConfig>,
  kind: ReviewKind = 'security'
): string | null {
  const set = config.reviewers?.[kind] ?? (kind === 'security' ? config.reviewer : null);
  if (set && agents[set]) return set;
  const says =
    (pattern: RegExp) =>
    ([key, a]: [string, AgentConfig]) =>
      [key, a.name, a.role, a.short ?? ''].some(t => pattern.test(t));
  const all = Object.entries(agents);
  if (kind === 'quality') return all.find(says(QUALITY))?.[0] ?? null;
  const quality = findReviewer(config, agents, 'quality');
  const rest = all.filter(([key]) => key !== quality);
  return (rest.find(says(SECURITY)) ?? rest.find(says(REVIEWER)))?.[0] ?? null;
}

/** What a review needs from GitHub. */
export interface Fetched {
  detail: PullRequestDetail;
  comments: { author: string; body: string }[];
  diff: string;
  /** Rule files of the repository from its base branch. */
  rules: { file: RuleFile; text: string }[];
}

export interface ReviewTaskSpec {
  prompt: string;
  title: string;
  agent: string | null;
  model: string | undefined;
  dir: string;
  label: string;
  /** Started by itself: finishing it is not spoken or announced. */
  quiet: boolean;
}

export interface ReviewBoardOptions {
  config: PullRequestsConfig;
  agents: Record<string, AgentConfig>;
  brainModel: string;
  store: { load<T>(name: string, fallback: T): T; save(name: string, value: unknown, mode?: number): void };
  /** The `pull-requests` folder of the data. */
  folder: string;
  fetch(repo: string, number: number): Promise<Fetched>;
  startTask(spec: ReviewTaskSpec): WorkerTask;
  /** The only write without an approval: see `publish` in gh.ts. */
  comment(repo: string, number: number, file: string): Promise<void>;
  changed(): void;
  log(line: string): void;
  /** The pull requests on the lists now, in the order the automatic reviews take them. */
  candidates(): Candidate[];
}

interface Entry {
  quality?: ReviewRun;
  security?: ReviewRun;
  published?: PublishedStamp;
}

interface Saved {
  runs: Record<string, Entry>;
  /** When the reviews started by themselves began, for the daily limit. */
  auto: number[];
}

/** A review whose task runs: what its result is checked against. */
interface Pending {
  key: string;
  kind: ReviewKind;
  files: string[];
  large: boolean;
  partial: boolean;
  dir: string;
}

/** A pull request the automatic reviews may pick, and whether the owner wrote it. */
export interface Candidate {
  item: PullRequestItem;
  own: boolean;
}

/** A review that was running when the server stopped is forgotten, so the commit gets reviewed again. */
function settled(entry: Entry): Entry {
  const out: Entry = { ...entry };
  for (const kind of REVIEW_KINDS) if (out[kind]?.status === 'running') delete out[kind];
  return out;
}

/**
 * The security and quality reviews of the pull requests: one of each kind per commit at the head, started by the
 * owner or by themselves for every new commit (within `autoReview`), each by a read-only agent in a folder of its
 * own. The server checks the agent's JSON and works out the stamp; nothing is published without an approval, unless
 * the owner turned on `publish.auto` for a listed repository of theirs.
 */
export class ReviewBoard {
  private saved: Saved;
  private readonly pending = new Map<string, Pending>();
  private readonly preparing = new Set<string>();
  private pumping = false;
  /** Asked for again while busy: one more round once this one ends. */
  private again = false;
  private limitLogged = false;

  constructor(private readonly o: ReviewBoardOptions) {
    const raw = o.store.load<Partial<Saved>>(FILE, {});
    const runs = Object.entries(raw.runs ?? {}).map(([k, e]) => [k, settled(e)] as const);
    this.saved = {
      runs: Object.fromEntries(runs),
      auto: (Array.isArray(raw.auto) ? raw.auto : []).filter(t => Number.isFinite(t)),
    };
    mkdirSync(join(o.folder, 'reviews'), { recursive: true, mode: OWNER_ONLY_DIR });
  }

  get autoConfig(): AutoReviewConfig {
    return { ...AUTO_REVIEW_DEFAULTS, ...this.o.config.autoReview };
  }

  /** What the lists show: the stamps without the results. */
  stamps(): Record<string, PullRequestStamps> {
    return Object.fromEntries(
      Object.entries(this.saved.runs).map(([key, e]) => {
        const badge = (r: ReviewRun | undefined) =>
          r && { kind: r.kind, head: r.head, status: r.status, stamp: r.stamp, auto: r.auto, light: r.light };
        const stamps: PullRequestStamps = {};
        if (e.quality) stamps.quality = badge(e.quality)!;
        if (e.security) stamps.security = badge(e.security)!;
        if (e.published) stamps.published = e.published;
        return [key, stamps];
      })
    );
  }

  reviews(key: string): PullRequestReviews {
    const e = this.saved.runs[key] ?? {};
    return structuredClone({
      quality: e.quality ?? null,
      security: e.security ?? null,
      published: e.published ?? null,
    });
  }

  /** The comment for `head` in the fixed format, or `null` with no finished review of it. */
  comment(key: string, head: string): string | null {
    return commentOf(this.reviews(key), key.slice(0, key.lastIndexOf('#')), head);
  }

  markPublished(key: string, head: string, auto: boolean): void {
    const entry = this.saved.runs[key];
    if (!entry) return;
    entry.published = { head, at: Date.now(), auto };
    this.save();
    this.o.changed();
  }

  private busy(key: string): boolean {
    const e = this.saved.runs[key];
    return this.preparing.has(key) || REVIEW_KINDS.some(k => e?.[k]?.status === 'running');
  }

  /** Reviews running or being prepared, each kind counted. */
  private active(): number {
    const running = Object.values(this.saved.runs).flatMap(e => REVIEW_KINDS.filter(k => e[k]?.status === 'running'));
    return running.length + this.preparing.size * REVIEW_KINDS.length;
  }

  private save() {
    const keys = Object.keys(this.saved.runs);
    for (const key of keys.slice(0, Math.max(0, keys.length - KEEP_ENTRIES))) delete this.saved.runs[key];
    this.o.store.save(FILE, this.saved, OWNER_ONLY);
  }

  /** Puts the entry last, so the pull requests reviewed most recently are the ones kept. */
  private entry(key: string): Entry {
    const entry = this.saved.runs[key] ?? {};
    delete this.saved.runs[key];
    this.saved.runs[key] = entry;
    return entry;
  }

  /**
   * Starts the reviews of `kinds` for the commit at the head of the pull request now. `auto`: started by itself, so
   * quiet, counted towards the daily limit, and a bot's update of dependencies gets only the lighter security review.
   */
  async start(item: PullRequestItem, kinds: readonly ReviewKind[], auto: boolean): Promise<WorkerTask[]> {
    const key = keyOf(item.repo, item.number);
    if (this.busy(key)) throw new Error(serverText.pullRequests.errors.reviewing);
    this.preparing.add(key);
    try {
      const got = await this.o.fetch(item.repo, item.number);
      return this.launch(item, got, kinds, auto);
    } catch (e) {
      if (auto) this.failAll(key, item.head, kinds, oneLine((e as Error).message));
      throw e;
    } finally {
      this.preparing.delete(key);
    }
  }

  private failAll(key: string, head: string, kinds: readonly ReviewKind[], error: string) {
    const entry = this.entry(key);
    const now = Date.now();
    for (const kind of kinds)
      entry[kind] = { ...this.blank(kind, head, true, null), status: 'failed', error, ended: now };
    this.save();
    this.o.changed();
  }

  private blank(kind: ReviewKind, head: string, auto: boolean, agent: string | null): ReviewRun {
    return {
      kind,
      head,
      task: null,
      agent,
      status: 'running',
      stamp: null,
      reasons: [],
      result: null,
      error: null,
      started: Date.now(),
      ended: null,
      auto,
      light: false,
      partial: false,
    };
  }

  private launch(item: PullRequestItem, got: Fetched, kinds: readonly ReviewKind[], auto: boolean): WorkerTask[] {
    const { detail, diff } = got;
    const key = keyOf(item.repo, item.number);
    const head = detail.head || item.head;
    const marker = randomBytes(8).toString('hex');
    const dir = join(
      this.o.folder,
      'reviews',
      `${item.repo.replace(/[^\w.-]+/g, '_')}-${item.number}-${head.slice(0, 8)}-${Date.now()}-${marker.slice(0, 6)}`
    );
    mkdirSync(dir, { mode: OWNER_ONLY_DIR });
    const cut = diff.length > MAX_DIFF;
    const write = (name: string, text: string) => writeFileSync(join(dir, name), text, { mode: OWNER_ONLY });
    write('pull-request.md', reviewText.file(marker, detail, got.comments));
    write('diff.patch', cut ? diff.slice(0, MAX_DIFF) : diff);
    write('rubric.md', reviewText.rubricFile());
    const rules = got.rules.map(r => ({ file: r.file, text: r.text.slice(0, MAX_RULES) }));
    if (rules.length) write('repo-rules.md', reviewText.rulesFile(marker, rules));
    const files = [...new Set([...detail.files.map(f => f.path), ...diffFiles(diff)])];
    const light = auto && isDependencyUpdate(item.bot || detail.bot, files);
    const large = changedLines(detail.files) > LARGE_CHANGE_LINES;
    const facts = { repo: item.repo, number: item.number, marker, cut, rules: rules.map(r => r.file) };
    const entry = this.entry(key);
    const tasks: WorkerTask[] = [];
    for (const kind of kinds) {
      if (light && kind === 'quality') {
        entry.quality = { ...this.blank(kind, head, auto, null), status: 'skipped', light, ended: Date.now() };
        continue;
      }
      const agent = findReviewer(this.o.config, this.o.agents, kind);
      const prompt = light ? reviewText.prompts.dependencies(facts) : reviewText.prompts[kind](facts);
      const model = light ? this.autoConfig.lightModel : agent ? undefined : this.o.brainModel;
      const title = serverText.pullRequests.reviewKindTitle(reviewText.kinds[kind], item.repo, item.number);
      const task = this.o.startTask({ prompt, title, agent, model, dir, label: item.repo, quiet: auto });
      entry[kind] = { ...this.blank(kind, head, auto, agent), task: task.id, light, partial: cut };
      this.pending.set(task.id, { key, kind, files, large, partial: cut, dir });
      tasks.push(task);
      if (auto) this.saved.auto.push(Date.now());
    }
    this.save();
    this.o.changed();
    this.prune();
    return tasks;
  }

  /** Keeps the newest folders, and always those of reviews still running. */
  private prune() {
    const root = join(this.o.folder, 'reviews');
    const live = new Set([...this.pending.values()].map(p => p.dir));
    readdirSync(root)
      .map(name => join(root, name))
      .filter(path => !live.has(path))
      .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
      .slice(KEEP_FOLDERS)
      .forEach(path => rmSync(path, { recursive: true, force: true }));
  }

  /** A task finished: its answer is checked and stamped, and the stamps may be published. */
  finished(task: WorkerTask): void {
    const p = this.pending.get(task.id);
    if (!p) return;
    this.pending.delete(task.id);
    const run = this.saved.runs[p.key]?.[p.kind];
    if (!run || run.task !== task.id) return;
    run.ended = Date.now();
    if (task.status !== TASK_STATUS.done)
      Object.assign(run, { status: 'failed', error: oneLine(task.result) || task.status });
    else {
      try {
        const result = readResult(p.kind, task.result, p.files);
        const capped = result.kind === 'quality' && capScope(result, p.large);
        Object.assign(run, { status: 'done', result, error: null, ...stampOf(result, p.partial, capped) });
      } catch (e) {
        if (!(e instanceof InvalidReview)) throw e;
        Object.assign(run, { status: 'invalid', error: e.path });
      }
    }
    this.save();
    this.o.changed();
    void this.publishByItself(p.key, run.head);
  }

  /**
   * Publishes without the approval window only when the owner turned on `publish.auto`, the repository is in
   * `publish.repos`, the pull request is theirs, both reviews of this commit are over and the quality one is done.
   */
  private async publishByItself(key: string, head: string) {
    const { auto = false, repos = [] } = this.o.config.publish ?? {};
    const repo = key.slice(0, key.lastIndexOf('#'));
    const number = Number(key.slice(key.lastIndexOf('#') + 1));
    const own = this.o.candidates().find(c => keyOf(c.item.repo, c.item.number) === key)?.own;
    if (!auto || !own || !repos.some(r => r.toLowerCase() === repo.toLowerCase())) return;
    const e = this.saved.runs[key];
    if (!e || e.published?.head === head || this.busy(key) || e.quality?.status !== 'done') return;
    if (e.quality.head !== head) return;
    const text = this.comment(key, head);
    if (!text) return;
    const file = join(this.o.folder, 'reviews', `comment-${randomBytes(6).toString('hex')}.md`);
    writeFileSync(file, text, { mode: OWNER_ONLY });
    try {
      await this.o.comment(repo, number, file);
      this.markPublished(key, head, true);
      this.o.log(`[pull-requests] stamps published by themselves: ${key} at ${head.slice(0, 8)}`);
    } catch (err) {
      this.o.log(`[pull-requests] publishing the stamps of ${key} failed: ${oneLine((err as Error).message)}`);
    } finally {
      rmSync(file, { force: true });
    }
  }

  /** Whether a pull request is one the automatic reviews take: not too old, a draft only when allowed. */
  private eligible(item: PullRequestItem, now: number): boolean {
    const c = this.autoConfig;
    return /^[0-9a-f]{40}$/.test(item.head) && (c.drafts || !item.draft) && now - item.updated <= c.maxAgeDays * DAY_MS;
  }

  /**
   * Starts the reviews of new commits, in the order given (those waiting for the owner first), as long as fewer than
   * `maxParallel` run and the last 24 hours leave room under `maxPerDay`. A commit is reviewed once of each kind;
   * one that failed waits for the next commit or the owner's button.
   */
  async autoReview(): Promise<void> {
    const config = this.autoConfig;
    if (!config.enabled) return;
    if (this.pumping) {
      this.again = true;
      return;
    }
    this.pumping = true;
    try {
      await this.round(config);
    } finally {
      this.pumping = false;
    }
    if (this.again) {
      this.again = false;
      await this.autoReview();
    }
  }

  private async round(config: AutoReviewConfig) {
    const candidates = this.o.candidates();
    const now = Date.now();
    this.saved.auto = this.saved.auto.filter(t => now - t < DAY_MS);
    for (const { item } of candidates) {
      const key = keyOf(item.repo, item.number);
      if (!this.eligible(item, now) || this.busy(key)) continue;
      const e = this.saved.runs[key];
      const kinds = REVIEW_KINDS.filter(k => e?.[k]?.head !== item.head);
      if (!kinds.length) continue;
      if (this.active() >= config.maxParallel) break;
      if (this.saved.auto.length + kinds.length > config.maxPerDay) {
        if (!this.limitLogged) this.o.log(`[pull-requests] automatic reviews paused: ${config.maxPerDay} a day`);
        this.limitLogged = true;
        break;
      }
      this.limitLogged = false;
      await this.start(item, kinds, true).catch((err: Error) =>
        this.o.log(`[pull-requests] automatic review of ${key} failed: ${oneLine(err.message)}`)
      );
    }
  }
}
