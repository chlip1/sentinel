import { execFile } from 'node:child_process';
import { isAbsolute } from 'node:path';

import { PULL_REQUEST_SEARCH_LIMIT } from '@shared/protocol';
import type { PullRequestMergeMethod } from '@shared/protocol';

/** `owner/name` or `host/owner/name`: letters, digits, `.`, `-` and `_`, never starting with `-` or `.`. */
const REPO = /^(?:[a-z0-9][\w.-]*\/)?[a-z0-9_][\w.-]*\/[a-z0-9_][\w.-]*$/i;
const COMMIT = /^[0-9a-f]{40}$/;
/** A GitHub login: letters, digits and single hyphens, at most 39 characters. */
const LOGIN = /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}$/i;
const OUTPUT_BYTES = 32 * 1024 * 1024;
const TIMEOUT_MS = 60_000;

export const isRepo = (v: unknown): v is string => typeof v === 'string' && REPO.test(v) && !v.includes('..');
export const isNumber = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;
export const isCommit = (v: unknown): v is string => typeof v === 'string' && COMMIT.test(v);
export const isLogin = (v: unknown): v is string => typeof v === 'string' && LOGIN.test(v);
/** A branch name for `?ref=`: no option, no `..`, no characters a URL would have to escape beyond `/`. */
export const isRef = (v: unknown): v is string =>
  typeof v === 'string' && /^[\w][\w./-]{0,199}$/.test(v) && !v.includes('..');

/**
 * The files that tell a reviewer the rules of a repository, in order: its own rules for Sentinel's reviews, else what
 * it tells contributors and AI assistants.
 */
export const RULE_FILES = ['.sentinel/review.md', 'AGENTS.md', 'CONTRIBUTING.md', '.github/CONTRIBUTING.md'] as const;
export type RuleFile = (typeof RULE_FILES)[number];

/**
 * Every list in one GraphQL request: open pull requests by the owner, those waiting for their review and the others
 * around them (in the owner's own repositories and, when asked for, in a few more), in every repository they can
 * reach, with what the panel shows and what is left of the hourly limit.
 */
const SEARCH = `query($mine: String!, $review: String!, $owned: String!, $around: String!, $withAround: Boolean!, $first: Int!) {
  mine: search(query: $mine, type: ISSUE, first: $first) { issueCount nodes { ...pr } }
  review: search(query: $review, type: ISSUE, first: $first) { issueCount nodes { ...pr } }
  owned: search(query: $owned, type: ISSUE, first: $first) { issueCount nodes { ...pr } }
  around: search(query: $around, type: ISSUE, first: $first) @include(if: $withAround) { issueCount nodes { ...pr } }
  rateLimit { remaining resetAt }
}
fragment pr on PullRequest {
  number title url createdAt updatedAt isDraft reviewDecision additions deletions changedFiles headRefOid
  author { login __typename }
  repository { nameWithOwner }
  commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
}`;

/** GitHub does not take a search longer than this. */
const SEARCH_LENGTH = 256;
/** At most this many repositories beyond the owner's own are searched for the other pull requests. */
export const AROUND_REPOS = 5;

const searchFor = (filter: string) => `is:pr is:open archived:false ${filter} sort:updated-desc`;

/**
 * The repositories, `owner/name` only, that fit into one search with `filter`: at most `AROUND_REPOS`, in the order
 * given.
 */
export function aroundOf(filter: string, repos: readonly string[]): string[] {
  const fit: string[] = [];
  let length = searchFor(filter).length;
  for (const repo of new Set(repos)) {
    if (fit.length >= AROUND_REPOS || !isRepo(repo) || repo.split('/').length !== 2) continue;
    if (length + ` repo:${repo}`.length > SEARCH_LENGTH) continue;
    fit.push(repo);
    length += ` repo:${repo}`.length;
  }
  return fit;
}

/** The arguments of one of the templates below; nothing else can be passed to `gh`. */
export type GhCall = readonly string[] & { readonly template: true };

const call = (...args: string[]): GhCall => Object.assign(args, { template: true as const });

function checked(repo: string, number?: number): void {
  if (!isRepo(repo)) throw new Error(`not a repository: ${repo}`);
  if (number !== undefined && !isNumber(number)) throw new Error(`not a pull request number: ${number}`);
}

const LIST_FIELDS = [
  ...['number', 'title', 'author', 'url', 'createdAt', 'updatedAt', 'isDraft', 'reviewDecision'],
  ...['statusCheckRollup', 'additions', 'deletions', 'changedFiles', 'headRefOid'],
].join(',');

const DETAIL_FIELDS = [LIST_FIELDS, 'body', 'baseRefName', 'headRefName', 'mergeable', 'files', 'reviews'].join(',');

/** Reading. Every argument that comes from outside is checked first, and none can start an option. */
export const read = {
  login: () => call('api', 'user', '--jq', '.login'),
  open: (repo: string) => {
    checked(repo);
    return call('pr', 'list', '--repo', repo, '--state', 'open', '--limit', '100', '--json', LIST_FIELDS);
  },
  /**
   * The owner's open pull requests, those waiting for their review and the others by anybody in the owner's own
   * repositories and in `around` (as many as fit into one search, at most `AROUND_REPOS`). The login and the
   * repositories go into GraphQL variables, never into the query or an option.
   */
  search: (login: string, around: readonly string[] = []) => {
    if (!isLogin(login)) throw new Error(`not a login: ${login}`);
    const others = `-author:${login}`;
    const repos = aroundOf(others, around);
    const vars = [
      `mine=${searchFor(`author:${login}`)}`,
      `review=${searchFor(`review-requested:${login}`)}`,
      `owned=${searchFor(`user:${login} ${others}`)}`,
      `around=${searchFor(repos.length ? [others, ...repos.map(r => `repo:${r}`)].join(' ') : others)}`,
    ];
    return call(
      'api',
      'graphql',
      '-f',
      `query=${SEARCH}`,
      ...vars.flatMap(v => ['-f', v]),
      '-F',
      `withAround=${repos.length > 0}`,
      '-F',
      `first=${PULL_REQUEST_SEARCH_LIMIT}`
    );
  },
  /** Includes requests sent to a team of the owner, which the list does not tell. */
  requested: (repo: string) => {
    checked(repo);
    const args = ['--state', 'open', '--limit', '100', '--search', 'review-requested:@me', '--json', 'number'];
    return call('pr', 'list', '--repo', repo, ...args);
  },
  detail: (repo: string, number: number) => {
    checked(repo, number);
    return call('pr', 'view', String(number), '--repo', repo, '--json', DETAIL_FIELDS);
  },
  /** Conversation comments, for the reviewing agent. */
  comments: (repo: string, number: number) => {
    checked(repo, number);
    return call('pr', 'view', String(number), '--repo', repo, '--json', 'comments');
  },
  diff: (repo: string, number: number) => {
    checked(repo, number);
    return call('pr', 'diff', String(number), '--repo', repo, '--color', 'never');
  },
  /** One of `RULE_FILES` as it is on `ref` (the base branch, never the pull request's own). */
  rules: (repo: string, file: RuleFile, ref: string) => {
    checked(repo);
    if (!RULE_FILES.includes(file)) throw new Error(`not a rule file: ${file}`);
    if (!isRef(ref)) throw new Error(`not a branch: ${ref}`);
    const parts = repo.split('/');
    const host = parts.length === 3 ? ['--hostname', parts[0]!] : [];
    const path = `repos/${parts.slice(-2).join('/')}/contents/${file}?ref=${encodeURIComponent(ref)}`;
    return call('api', ...host, path, '-H', 'Accept: application/vnd.github.raw+json');
  },
};

/**
 * The only write without an approval: the stamps of the reviews as a comment, in the fixed format of the server, for
 * an own pull request in a repository of `pullRequests.publish.repos` with `publish.auto` on. `file` is the comment the
 * server wrote.
 */
export const publish = {
  comment: (repo: string, number: number, file: string) => {
    checked(repo, number);
    if (!isAbsolute(file)) throw new Error(`not a full path: ${file}`);
    return call('pr', 'comment', String(number), '--repo', repo, '--body-file', file);
  },
};

/**
 * Writing, only ever through an approval: these become its commands, `{plan}` is the file with the exact text the owner
 * sees. Started without a shell.
 */
export const write = {
  comment: (repo: string, number: number) => {
    checked(repo, number);
    return call('gh', 'pr', 'comment', String(number), '--repo', repo, '--body-file', '{plan}');
  },
  approve: (repo: string, number: number, withText: boolean) => {
    checked(repo, number);
    const text = withText ? ['--body-file', '{plan}'] : [];
    return call('gh', 'pr', 'review', String(number), '--repo', repo, '--approve', ...text);
  },
  requestChanges: (repo: string, number: number) => {
    checked(repo, number);
    return call('gh', 'pr', 'review', String(number), '--repo', repo, '--request-changes', '--body-file', '{plan}');
  },
  /** Only the commit the owner saw: GitHub refuses when the branch has moved. */
  merge: (repo: string, number: number, method: PullRequestMergeMethod, head: string) => {
    checked(repo, number);
    if (!['merge', 'squash', 'rebase'].includes(method)) throw new Error(`not a merge method: ${method}`);
    if (!isCommit(head)) throw new Error(`not a commit: ${head}`);
    return call('gh', 'pr', 'merge', String(number), '--repo', repo, `--${method}`, '--match-head-commit', head);
  },
};

/**
 * Runs `gh` with arguments from `read`; the output, or an error with the first line `gh` wrote (`missing` when there
 * is no `gh` at all).
 */
export type GhRunner = (args: GhCall) => Promise<string>;

export const runGh: GhRunner = args =>
  new Promise((resolve, reject) =>
    execFile(
      'gh',
      [...args],
      {
        timeout: TIMEOUT_MS,
        maxBuffer: OUTPUT_BYTES,
        windowsHide: true,
        env: { ...process.env, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', NO_COLOR: '1', GH_PAGER: '' },
      },
      (error, out, err) => {
        if (!error) return resolve(out);
        const missing = (error as NodeJS.ErrnoException).code === 'ENOENT';
        const line = String(err).trim().split('\n')[0] || error.message;
        reject(Object.assign(new Error(line), { missing }));
      }
    )
  );
