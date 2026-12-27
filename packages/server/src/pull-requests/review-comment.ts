import { reviewText } from '@shared/locales';
import type { CommentFacts, CommentPlace } from '@shared/locales';
import { QUALITY_SCALES, QUALITY_SEVERITIES, REVIEW_STAMPS, SECURITY_SEVERITIES } from '@shared/protocol';
import type { PullRequestReviews, QualityResult, ReviewRun, SecurityResult } from '@shared/protocol';

import { isCommit, isRepo } from './gh';

/** A path that prints as it is inside a code span and a link and cannot become other markup, a mention or another page. */
const SAFE_PATH = /^(?!\/)(?!.*(^|\/)\.{1,2}(\/|$))[\w./+-]{1,200}$/;
const MAX_PLACES = 10;
/** The findings that block or need work, the worst first. */
const SERIOUS = ['blocker', 'high', 'major', 'medium'] as const;
type Serious = (typeof SERIOUS)[number];

const isSerious = (severity: string): severity is Serious => (SERIOUS as readonly string[]).includes(severity);

const doneAt = (run: ReviewRun | null, head: string): ReviewRun | null =>
  run?.status === 'done' && run.head === head && run.stamp && run.result ? run : null;

const counted = <K extends string>(keys: readonly K[], found: { severity: K }[]) =>
  Object.fromEntries(keys.map(k => [k, found.filter(f => f.severity === k).length])) as Record<K, number>;

/** The file at the reviewed commit. `repo` may name a GitHub Enterprise host first. */
function linkTo(repo: string, head: string, file: string, line: number): string {
  const [name, owner, host = 'github.com'] = repo.split('/').reverse();
  return `https://${host}/${owner}/${name}/blob/${head}/${file}#L${line}`;
}

/**
 * The facts of the comment on GitHub for `head`, or `null` when no review of that commit is finished. Only stamps and their
 * reasons, scores, counts and paths of the change that pass `SAFE_PATH`: no text written by the agent or the pull request.
 * Links are built here, from the repository, the commit and such a path.
 */
export function commentFacts(reviews: PullRequestReviews, repo: string, head: string): CommentFacts | null {
  if (!isRepo(repo) || !isCommit(head)) return null;
  const quality = doneAt(reviews.quality, head);
  const security = doneAt(reviews.security, head);
  if (!quality && !security) return null;
  const q = quality?.result as QualityResult | undefined;
  const s = security?.result as SecurityResult | undefined;
  const serious = [...(q?.findings ?? []), ...(s?.findings ?? []).map(f => ({ ...f, scale: null }))].flatMap(f =>
    isSerious(f.severity) ? [{ ...f, severity: f.severity }] : []
  );
  const places = serious
    .sort((a, b) => SERIOUS.indexOf(a.severity) - SERIOUS.indexOf(b.severity))
    .flatMap(({ file, line, severity, scale }): CommentPlace[] =>
      file && Number.isSafeInteger(line) && line! > 0 && SAFE_PATH.test(file)
        ? [{ severity, scale, file, line: line!, url: linkTo(repo, head, file, line!) }]
        : []
    )
    .slice(0, MAX_PLACES);
  const stamps = [quality?.stamp, security?.stamp].flatMap(stamp => (stamp ? [REVIEW_STAMPS.indexOf(stamp)] : []));
  const worst = REVIEW_STAMPS[Math.max(...stamps)]!;
  const passes = worst === 'approved' || worst === 'approvedWithComments';
  return {
    head,
    overall: passes && !(quality && security) ? null : worst,
    quality:
      quality && q
        ? {
            stamp: quality.stamp!,
            reasons: quality.reasons,
            scores: QUALITY_SCALES.flatMap(scale =>
              q.ratings.filter(r => r.scale === scale).map(({ score }) => ({ scale, score }))
            ),
            counts: counted(QUALITY_SEVERITIES, q.findings),
          }
        : null,
    security:
      security && s
        ? {
            stamp: security.stamp!,
            reasons: security.reasons,
            counts: counted(SECURITY_SEVERITIES, s.findings),
            injection: s.injection,
          }
        : null,
    places,
    more: serious.length - places.length,
  };
}

/** The comment in the language of the server, or `null` with nothing to publish. */
export function commentOf(reviews: PullRequestReviews, repo: string, head: string): string | null {
  const facts = commentFacts(reviews, repo, head);
  return facts && reviewText.comment(facts);
}
