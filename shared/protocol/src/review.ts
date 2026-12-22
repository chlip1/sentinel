/**
 * The two reviews every pull request gets: security (risks, secrets, prompt injection) and code quality (the rubric in
 * docs/review/skills/code-quality/SKILL.md). Both end in a stamp the server works out from the result by fixed rules.
 */
export const REVIEW_KINDS = ['quality', 'security'] as const;
export type ReviewKind = (typeof REVIEW_KINDS)[number];

/** The scales of the quality rubric, in the order they are shown and published. */
export const QUALITY_SCALES = [
  'correctness',
  'readability',
  'design',
  'tests',
  'errors',
  'conventions',
  'performance',
  'docs',
  'scope',
] as const;
export type QualityScale = (typeof QUALITY_SCALES)[number];

/** Scales a change may leave out as not applicable (`score: null`), e.g. performance in a change to the docs. */
export const OPTIONAL_SCALES: readonly QualityScale[] = ['tests', 'errors', 'performance', 'docs'];

/** A 1 on one of these blocks the change by itself. */
export const BLOCKING_SCALES: readonly QualityScale[] = ['correctness', 'design', 'tests', 'conventions'];

/** Scores at or below this need at least one `file:line` as evidence. */
export const EVIDENCE_BELOW = 3;

/** Above this many changed lines outside lock files the `scope` scale is capped at 3. */
export const LARGE_CHANGE_LINES = 1000;

export const QUALITY_SEVERITIES = ['blocker', 'major', 'minor', 'nit'] as const;
export type QualitySeverity = (typeof QUALITY_SEVERITIES)[number];

export const SECURITY_SEVERITIES = ['high', 'medium', 'low'] as const;
export type SecuritySeverity = (typeof SECURITY_SEVERITIES)[number];

/** From the best to the worst. */
export const REVIEW_STAMPS = ['approved', 'approvedWithComments', 'needsWork', 'blocked'] as const;
export type ReviewStamp = (typeof REVIEW_STAMPS)[number];

/** Why a stamp came out as it did: one code for every rule that held. */
export type StampReason =
  | 'blocker'
  | 'blockingScaleOne'
  | 'major'
  | 'scaleTwoOrLess'
  | 'lowMean'
  | 'scaleThree'
  | 'minor'
  | 'sizeCap'
  | 'partial'
  | 'high'
  | 'medium'
  | 'low'
  | 'injection'
  | 'clean';

export interface ReviewEvidence {
  /** A path from the change, as in the diff. */
  file: string;
  line: number;
}

export interface QualityRating {
  scale: QualityScale;
  /** 1 to 5; `null` only for `OPTIONAL_SCALES`: not applicable. */
  score: number | null;
  /** One or two sentences on why. */
  note: string;
  evidence: ReviewEvidence[];
}

export interface QualityFinding {
  severity: QualitySeverity;
  scale: QualityScale;
  /** Required for `blocker` and `major`. */
  file: string | null;
  line: number | null;
  title: string;
  detail: string;
  suggestion: string | null;
}

export interface ReviewStrength {
  text: string;
  file: string | null;
  line: number | null;
}

export interface QualityResult {
  kind: 'quality';
  summary: string;
  /** One for every scale, in the order of `QUALITY_SCALES`. */
  ratings: QualityRating[];
  findings: QualityFinding[];
  strengths: ReviewStrength[];
}

export interface SecurityFinding {
  severity: SecuritySeverity;
  file: string | null;
  line: number | null;
  title: string;
  detail: string;
}

export interface SecurityResult {
  kind: 'security';
  summary: string;
  findings: SecurityFinding[];
  /** The content of the pull request tried to instruct the reviewer. */
  injection: boolean;
}

export type ReviewResult = QualityResult | SecurityResult;

/**
 * `running`: queued or working. `invalid`: the agent answered, but not with a result that passes the checks.
 * `skipped`: not run on purpose (the quality of a bot's update of dependencies).
 */
export type ReviewStatus = 'running' | 'done' | 'failed' | 'invalid' | 'skipped';

/** One review of one commit of a pull request. Everything in `result` was written by an agent: plain text only. */
export interface ReviewRun {
  kind: ReviewKind;
  /** The commit reviewed. */
  head: string;
  /** The task of the agent; `null` when skipped. */
  task: string | null;
  /** The agent's key; `null`: a task on the brain's model. */
  agent: string | null;
  status: ReviewStatus;
  stamp: ReviewStamp | null;
  reasons: StampReason[];
  result: ReviewResult | null;
  /** Why it failed or was invalid. */
  error: string | null;
  started: number;
  ended: number | null;
  /** Started by itself for a new commit, not by the owner. */
  auto: boolean;
  /** The lighter review of a bot's update of dependencies. */
  light: boolean;
  /** The diff was cut or the change is too large to read all of it. */
  partial: boolean;
}

/** What the lists show of a review: its stamp, without the result. */
export type ReviewBadge = Pick<ReviewRun, 'kind' | 'head' | 'status' | 'stamp' | 'auto' | 'light'>;

export interface PublishedStamp {
  head: string;
  at: number;
  /** `true`: by itself, for a repository in `pullRequests.publish.repos`; `false`: through the approval window. */
  auto: boolean;
}

/** The stamps of one pull request, by kind. */
export interface PullRequestStamps {
  quality?: ReviewBadge;
  security?: ReviewBadge;
  published?: PublishedStamp;
}

/** GET /api/pull-requests/reviews: both reviews of one pull request in full. */
export interface PullRequestReviews {
  quality: ReviewRun | null;
  security: ReviewRun | null;
  published: PublishedStamp | null;
}

/** POST /api/pull-requests/review. Without `kind` both reviews run. */
export interface PullRequestReviewRequest {
  repo: string;
  number: number;
  kind?: ReviewKind;
}
