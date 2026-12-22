import type {
  PullRequestCheck,
  PullRequestCi,
  PullRequestDetail,
  PullRequestItem,
  PullRequestReviewState,
} from '@shared/protocol';

/** What `gh pr list/view --json` returns, as far as it is read here. Everything may be missing. */
interface RawCheck {
  __typename?: string;
  name?: string;
  context?: string;
  status?: string;
  conclusion?: string;
  state?: string;
  detailsUrl?: string;
  targetUrl?: string;
}

/** `gh pr list` tells an app by `is_bot` (and names it `app/…`), GraphQL by the type `Bot`. */
interface RawAuthor {
  login?: string;
  is_bot?: boolean;
  __typename?: string;
}

export interface RawPullRequest {
  number?: number;
  title?: string;
  author?: RawAuthor | null;
  url?: string;
  createdAt?: string;
  updatedAt?: string;
  isDraft?: boolean;
  reviewDecision?: string | null;
  statusCheckRollup?: RawCheck[] | null;
  additions?: number;
  deletions?: number;
  changedFiles?: number;
  headRefOid?: string;
  body?: string;
  baseRefName?: string;
  headRefName?: string;
  mergeable?: string;
  files?: { path?: string; additions?: number; deletions?: number }[] | null;
  reviews?: { author?: { login?: string } | null; state?: string; submittedAt?: string }[] | null;
}

/** One pull request of a GraphQL search: the same fields, the repository and the rollup of the last commit. */
export interface RawFoundPullRequest extends Omit<RawPullRequest, 'statusCheckRollup'> {
  repository?: { nameWithOwner?: string } | null;
  commits?: { nodes?: ({ commit?: { statusCheckRollup?: { state?: string } | null } | null } | null)[] | null } | null;
}

/** What the search in `gh.ts` returns; `errors` comes with a partial answer. */
export interface RawSearch {
  data?: {
    mine?: { issueCount?: number; nodes?: (RawFoundPullRequest | null)[] | null } | null;
    review?: { issueCount?: number; nodes?: (RawFoundPullRequest | null)[] | null } | null;
    owned?: { issueCount?: number; nodes?: (RawFoundPullRequest | null)[] | null } | null;
    around?: { issueCount?: number; nodes?: (RawFoundPullRequest | null)[] | null } | null;
    rateLimit?: { remaining?: number; resetAt?: string } | null;
  } | null;
  errors?: { message?: string }[] | null;
}

const FAILED = new Set(['FAILURE', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE', 'ERROR']);
const SKIPPED = new Set(['SKIPPED', 'NEUTRAL', 'STALE']);
const MAX_TEXT = 300;

/** Text from GitHub for one line on the screen: no control or invisible characters, not too long. */
export const oneLine = (v: unknown): string =>
  String(v ?? '')
    .replace(/[\p{C}\u2028\u2029]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TEXT);

const time = (v: unknown): number => {
  const t = Date.parse(String(v ?? ''));
  return Number.isFinite(t) ? t : 0;
};

const count = (v: unknown): number => (Number.isSafeInteger(v) && (v as number) >= 0 ? (v as number) : 0);

export function checkState(c: RawCheck): PullRequestCheck['state'] {
  const result = (c.conclusion || c.state || '').toUpperCase();
  if (FAILED.has(result)) return 'failing';
  if (SKIPPED.has(result)) return 'skipped';
  if (result === 'SUCCESS') return 'passing';
  return 'pending';
}

export function ciOf(checks: RawCheck[] | null | undefined): PullRequestCi {
  const states = (checks ?? []).map(checkState);
  if (!states.length) return 'none';
  if (states.includes('failing')) return 'failing';
  if (states.includes('pending')) return 'pending';
  return 'passing';
}

export function reviewOf(decision: string | null | undefined): PullRequestReviewState {
  if (decision === 'APPROVED') return 'approved';
  if (decision === 'CHANGES_REQUESTED') return 'changes';
  if (decision === 'REVIEW_REQUIRED') return 'required';
  return 'none';
}

const APP = /^app\/|\[bot\]$/i;

/** Who wrote it, and whether that is an app; an app's name without `app/` and `[bot]`. */
export function authorOf(raw: RawAuthor | null | undefined): { author: string; bot: boolean } {
  const login = oneLine(raw?.login);
  const bot = raw?.is_bot === true || raw?.__typename === 'Bot' || APP.test(login);
  return { author: (bot ? login.replace(/^app\//i, '').replace(/\[bot\]$/i, '') : login) || '?', bot };
}

export function itemOf(repo: string, raw: RawPullRequest): PullRequestItem | null {
  if (!Number.isSafeInteger(raw.number) || raw.number! <= 0) return null;
  return {
    repo,
    number: raw.number!,
    title: oneLine(raw.title),
    ...authorOf(raw.author),
    url: /^https:\/\//.test(raw.url ?? '') ? raw.url! : '',
    created: time(raw.createdAt),
    updated: time(raw.updatedAt),
    draft: !!raw.isDraft,
    ci: ciOf(raw.statusCheckRollup),
    review: reviewOf(raw.reviewDecision),
    additions: count(raw.additions),
    deletions: count(raw.deletions),
    changedFiles: count(raw.changedFiles),
    head: /^[0-9a-f]{40}$/.test(raw.headRefOid ?? '') ? raw.headRefOid! : '',
  };
}

const MAX_FILES = 300;
const MAX_BODY = 20_000;

export function detailOf(repo: string, raw: RawPullRequest): PullRequestDetail | null {
  const item = itemOf(repo, raw);
  if (!item) return null;
  return {
    ...item,
    body: String(raw.body ?? '').slice(0, MAX_BODY),
    base: oneLine(raw.baseRefName),
    branch: oneLine(raw.headRefName),
    mergeable: oneLine(raw.mergeable) || 'UNKNOWN',
    files: (raw.files ?? []).slice(0, MAX_FILES).map(f => ({
      path: oneLine(f.path),
      additions: count(f.additions),
      deletions: count(f.deletions),
    })),
    checks: (raw.statusCheckRollup ?? []).map(c => ({
      name: oneLine(c.name || c.context) || '?',
      state: checkState(c),
      url: /^https:\/\//.test(c.detailsUrl || c.targetUrl || '') ? (c.detailsUrl || c.targetUrl)! : null,
    })),
    reviews: (raw.reviews ?? []).map(r => ({
      author: oneLine(r.author?.login) || '?',
      state: oneLine(r.state),
      at: time(r.submittedAt),
    })),
  };
}

/** A pull request found by the search, or `null` without a valid number or repository. */
export function foundOf(raw: RawFoundPullRequest | null, isRepo: (v: unknown) => v is string): PullRequestItem | null {
  const repo = raw?.repository?.nameWithOwner;
  if (!raw || !isRepo(repo)) return null;
  const rollup = raw.commits?.nodes?.[0]?.commit?.statusCheckRollup;
  return itemOf(repo, { ...raw, statusCheckRollup: rollup?.state ? [{ state: rollup.state }] : [] });
}

type Found = { issueCount?: number; nodes?: (RawFoundPullRequest | null)[] | null } | null | undefined;

/**
 * The lists of a search, whether any had more than it gave, and what is left of the hourly limit. `others` joins the
 * owner's repositories and those around them, each pull request once.
 */
export function searchOf(raw: RawSearch, isRepo: (v: unknown) => v is string) {
  if (!raw.data?.mine || !raw.data.review) throw new Error(oneLine(raw.errors?.[0]?.message) || 'no data');
  const { mine, review, owned, around, rateLimit: limit } = raw.data;
  const list = (found: Found) => (found?.nodes ?? []).flatMap(n => foundOf(n, isRepo) ?? []);
  const cut = (found: Found) => !!found && count(found.issueCount) > (found.nodes ?? []).length;
  const others = new Map([...list(owned), ...list(around)].map(i => [`${i.repo}#${i.number}`, i]));
  return {
    mine: list(mine),
    toReview: list(review),
    others: [...others.values()],
    cut: cut(mine) || cut(review) || cut(owned) || cut(around),
    remaining: Number.isSafeInteger(limit?.remaining) ? limit!.remaining! : null,
    resetAt: time(limit?.resetAt) || null,
  };
}
