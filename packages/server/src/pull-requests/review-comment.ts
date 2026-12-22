import { reviewText } from '@shared/locales';
import type { CommentFacts } from '@shared/locales';
import { QUALITY_SEVERITIES, SECURITY_SEVERITIES } from '@shared/protocol';
import type { PullRequestReviews, QualityResult, ReviewRun, SecurityResult } from '@shared/protocol';

/** A path that prints as it is inside a code span and cannot become a link, markup or a mention. */
const SAFE_PATH = /^[\w./+-]{1,200}$/;
const MAX_PLACES = 10;

const doneAt = (run: ReviewRun | null, head: string): ReviewRun | null =>
  run?.status === 'done' && run.head === head && run.stamp && run.result ? run : null;

const counted = <K extends string>(keys: readonly K[], found: { severity: K }[]) =>
  Object.fromEntries(keys.map(k => [k, found.filter(f => f.severity === k).length])) as Record<K, number>;

/**
 * The facts of the comment on GitHub for `head`, or `null` when no review of that commit is finished. Only stamps,
 * scores, counts and paths of the change that pass `SAFE_PATH`: no text written by the agent or the pull request.
 */
export function commentFacts(reviews: PullRequestReviews, head: string): CommentFacts | null {
  const quality = doneAt(reviews.quality, head);
  const security = doneAt(reviews.security, head);
  if (!quality && !security) return null;
  const q = quality?.result as QualityResult | undefined;
  const s = security?.result as SecurityResult | undefined;
  const places = [
    ...(q?.findings ?? []).filter(f => f.severity === 'blocker' || f.severity === 'major'),
    ...(s?.findings ?? []).filter(f => f.severity === 'high' || f.severity === 'medium'),
  ]
    .flatMap(f =>
      f.file && f.line && SAFE_PATH.test(f.file) ? [{ file: f.file, line: f.line, severity: f.severity }] : []
    )
    .slice(0, MAX_PLACES);
  return {
    head,
    quality:
      quality && q
        ? {
            stamp: quality.stamp!,
            scores: q.ratings.map(r => ({ scale: r.scale, score: r.score })),
            counts: counted(QUALITY_SEVERITIES, q.findings),
          }
        : null,
    security:
      security && s
        ? { stamp: security.stamp!, counts: counted(SECURITY_SEVERITIES, s.findings), injection: s.injection }
        : null,
    places,
  };
}

/** The comment in the language of the server, or `null` with nothing to publish. */
export function commentOf(reviews: PullRequestReviews, head: string): string | null {
  const facts = commentFacts(reviews, head);
  return facts && reviewText.comment(facts);
}
