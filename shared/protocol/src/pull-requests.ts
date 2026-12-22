import type { PullRequestStamps } from './review';

/** How many pull requests the search gives back for each of its lists. */
export const PULL_REQUEST_SEARCH_LIMIT = 50;

/** A refresh asked for by hand, or by opening the panel, comes at most this often. */
export const PULL_REQUEST_REFRESH_GAP_MS = 30_000;

/** The combined state of the checks: any failure wins, then anything still running. */
export type PullRequestCi = 'passing' | 'failing' | 'pending' | 'none';

/** GitHub's review decision. */
export type PullRequestReviewState = 'approved' | 'changes' | 'required' | 'none';

/** One open pull request in a list. Titles and names come from GitHub and are shown as plain text. */
export interface PullRequestItem {
  /** `owner/name` (or `host/owner/name`) as in the configuration, or as the search found it. */
  repo: string;
  number: number;
  title: string;
  /** The login; for an app such as Dependabot without GitHub's `app/` and `[bot]`. */
  author: string;
  /** Written by an app (Dependabot, Renovate…), not a person. */
  bot: boolean;
  url: string;
  /** Milliseconds since the epoch. */
  created: number;
  updated: number;
  draft: boolean;
  ci: PullRequestCi;
  review: PullRequestReviewState;
  additions: number;
  deletions: number;
  changedFiles: number;
  /** The commit at the head of the branch. */
  head: string;
}

export interface PullRequestProblem {
  /** `null` when it concerns every repository, e.g. `gh` is missing or not signed in. */
  repo: string | null;
  message: string;
}

/**
 * What the panel shows. Present in the hello only while `gh` is there and signed in, and `pullRequests.enabled` is not
 * `false`; the message `pullRequests` with `null` hides the panel again.
 */
export interface PullRequestsState {
  /** The GitHub login `gh` is signed in with; `null` until known. */
  login: string | null;
  /** The configured repositories; empty when the lists come from a search of everything the owner can reach. */
  repos: string[];
  mine: PullRequestItem[];
  /** Somebody asked the owner (or a team of theirs) for a review. */
  toReview: PullRequestItem[];
  /**
   * The other open pull requests of the repositories around the owner, by anybody (people or bots): every one in the
   * configured repositories, or, for a search, in the owner's own repositories and those where they have an open pull
   * request. Never one of the two lists above.
   */
  others: PullRequestItem[];
  /** When the lists were last read; `null` before the first time. */
  checked: number | null;
  problems: PullRequestProblem[];
  /** A search found more than it gives back: the lists hold the most recently updated. */
  more: boolean;
  /** Comments, reviews and merges are possible: they need approvals, which need the terminal. */
  canAct: boolean;
  /** The stamps of the reviews, by `owner/name#number`. */
  stamps: Record<string, PullRequestStamps>;
  /** New commits are reviewed by themselves (`pullRequests.autoReview.enabled`). */
  autoReview: boolean;
}

export interface PullRequestCheck {
  name: string;
  state: 'passing' | 'failing' | 'pending' | 'skipped';
  url: string | null;
}

export interface PullRequestFile {
  path: string;
  additions: number;
  deletions: number;
}

export interface PullRequestReviewEntry {
  author: string;
  /** GitHub's state, e.g. `APPROVED`, `CHANGES_REQUESTED`, `COMMENTED`. */
  state: string;
  at: number;
}

/** GET /api/pull-requests/detail. Everything in it is written by other people: untrusted, shown as plain text. */
export interface PullRequestDetail extends PullRequestItem {
  body: string;
  base: string;
  branch: string;
  /** GitHub's `mergeable`: `MERGEABLE`, `CONFLICTING` or `UNKNOWN`. */
  mergeable: string;
  files: PullRequestFile[];
  checks: PullRequestCheck[];
  reviews: PullRequestReviewEntry[];
}

/** `publishReview`: the stamps of the reviews of `head` as a comment in a fixed format, built by the server. */
export type PullRequestAction = 'comment' | 'approve' | 'requestChanges' | 'merge' | 'publishReview';

export type PullRequestMergeMethod = 'merge' | 'squash' | 'rebase';

/**
 * POST /api/pull-requests/act, only from a Sentinel window. It does not send anything: it asks for an approval that
 * shows the exact text, and the owner's key does the rest.
 */
export interface PullRequestActRequest {
  repo: string;
  number: number;
  action: PullRequestAction;
  /** The text of a comment or a review; empty for an approval without a comment and for a merge. */
  body?: string;
  method?: PullRequestMergeMethod;
  /** The commit the owner looked at; the request is refused when the branch has moved since. */
  head: string;
}
