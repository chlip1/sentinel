import type {
  QualityScale,
  QualitySeverity,
  ReviewKind,
  ReviewStamp,
  SecuritySeverity,
  StampReason,
} from '@shared/protocol';

import { reviewText } from './review';

/** A finding that blocks or needs work, already checked to be safe to print: only its place, never its text. */
export interface CommentPlace {
  severity: QualitySeverity | SecuritySeverity;
  /** `null`: from the security review. */
  scale: QualityScale | null;
  file: string;
  line: number;
  url: string;
}

export interface CommentFacts {
  head: string;
  /** The worse of the two stamps; `null` when one review is missing and the other one passes. */
  overall: ReviewStamp | null;
  quality: {
    stamp: ReviewStamp;
    reasons: StampReason[];
    scores: { scale: QualityScale; score: number | null }[];
    counts: Record<QualitySeverity, number>;
  } | null;
  security: {
    stamp: ReviewStamp;
    reasons: StampReason[];
    counts: Record<SecuritySeverity, number>;
    injection: boolean;
  } | null;
  /** The worst first. */
  places: CommentPlace[];
  /** Findings as serious whose place is not in `places`. */
  more: number;
}

/** Published comments keep pointing here, also those in private repositories: a picture is never renamed or removed. */
const PICTURES = 'https://raw.githubusercontent.com/chlip1/sentinel/main/assets/stamps';
const PICTURE_WIDTH = 240;
const PICTURE: Record<ReviewStamp, string> = {
  approved: 'approved',
  approvedWithComments: 'approved-with-comments',
  needsWork: 'needs-work',
  blocked: 'blocked',
};

const SEVERITY_ICON: Record<QualitySeverity | SecuritySeverity, string> = {
  blocker: '⛔',
  high: '⛔',
  major: '🟠',
  medium: '🟠',
  minor: '🔹',
  low: '🔹',
  nit: '▫️',
};

const { kinds, reasons, scales, securitySeverities, severities, stamps } = reviewText;

const severityName = (key: QualitySeverity | SecuritySeverity) =>
  key in severities ? severities[key as QualitySeverity].name : securitySeverities[key as SecuritySeverity];

const picture = (kind: ReviewKind, stamp: ReviewStamp) =>
  `<img src="${PICTURES}/${kind}-${PICTURE[stamp]}.png" alt="${kinds[kind]}: ${stamps[stamp]}" width="${PICTURE_WIDTH}">`;

function row(kind: ReviewKind, review: CommentFacts[ReviewKind]): string {
  if (!review) return `| **${kinds[kind]}** | no result for this commit | | |`;
  const found = (Object.entries(review.counts) as [QualitySeverity | SecuritySeverity, number][])
    .filter(([, n]) => n > 0)
    .map(([key, n]) => `${n} × ${severityName(key)}`);
  const why = review.reasons.map(r => reasons[r]).join('<br>');
  return `| **${kinds[kind]}** | **${stamps[review.stamp]}** | ${why} | ${found.join(' · ') || 'none'} |`;
}

function toFix({ places, more }: CommentFacts): string[] {
  if (!places.length && !more) return [];
  return [
    '### Fix before merging',
    '',
    ...places.map(
      p =>
        `- ${SEVERITY_ICON[p.severity]} **${severityName(p.severity)}** · ${p.scale ? scales[p.scale].name : kinds.security} · [\`${p.file}:${p.line}\`](${p.url})`
    ),
    ...(more ? [`- and ${more} more, not listed here`] : []),
    '',
  ];
}

function scoreTable(scores: NonNullable<CommentFacts['quality']>['scores']): string[] {
  const given = scores.flatMap(x => x.score ?? []);
  const mean = (given.reduce((sum, n) => sum + n, 0) / (given.length || 1)).toFixed(1);
  return [
    '<details>',
    `<summary><b>Quality scores: ${mean} / 5 on average</b></summary>`,
    '',
    '| Scale | | Score |',
    '| :-- | :-- | :-: |',
    ...scores.map(({ scale, score }) =>
      score === null
        ? `| ${scales[scale].name} | | n/a |`
        : `| ${scales[scale].name} | ${'●'.repeat(score)}${'○'.repeat(5 - score)} | ${score}/5 |`
    ),
    '',
    '</details>',
    '',
  ];
}

/**
 * The comment on GitHub, in English whatever the language of Sentinel, as others read it there. A fixed format: nothing
 * written by the pull request or the agent beyond checked paths, and nothing about the pull request in the address of a
 * picture.
 */
export function reviewComment(c: CommentFacts): string {
  const { quality, security } = c;
  return [
    `## Sentinel review${c.overall ? `: ${stamps[c.overall]}` : ''}`,
    '',
    '<p>',
    ...(quality ? [picture('quality', quality.stamp)] : []),
    ...(security ? [picture('security', security.stamp)] : []),
    '</p>',
    '',
    `Automatic review of \`${c.head.slice(0, 8)}\``,
    '',
    ...(security?.injection
      ? ['> [!CAUTION]', '> **The security review found an attempt at prompt injection in this pull request.**', '']
      : []),
    '| Review | Verdict | Why | Findings |',
    '| :-- | :-- | :-- | :-- |',
    row('quality', quality),
    row('security', security),
    '',
    ...toFix(c),
    ...(quality ? scoreTable(quality.scores) : []),
    '<sub>Stamps follow fixed rules and are advice, not a decision. The text of the findings stays with the reviewer.</sub>',
    '',
  ].join('\n');
}
