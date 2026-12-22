import {
  BLOCKING_SCALES,
  EVIDENCE_BELOW,
  OPTIONAL_SCALES,
  QUALITY_SCALES,
  QUALITY_SEVERITIES,
  REVIEW_STAMPS,
  SECURITY_SEVERITIES,
} from '@shared/protocol';
import type {
  QualityFinding,
  QualityRating,
  QualityResult,
  QualityScale,
  ReviewEvidence,
  ReviewKind,
  ReviewResult,
  ReviewStamp,
  ReviewStrength,
  SecurityFinding,
  SecurityResult,
  StampReason,
} from '@shared/protocol';

/** The answer of an agent is not read beyond this. */
const MAX_ANSWER = 256 * 1024;
const LIMITS = { summary: 1500, note: 500, title: 200, detail: 1500, suggestion: 1000, strength: 300 };
const MAX_FINDINGS = 50;
const MAX_STRENGTHS = 10;
const MAX_EVIDENCE = 5;
const MAX_LINE = 10_000_000;

/** A result that does not pass the checks; `path` says where, e.g. `ratings.tests.evidence`. */
export class InvalidReview extends Error {
  constructor(readonly path: string) {
    super(`invalid review result: ${path}`);
  }
}

const fail = (path: string): never => {
  throw new InvalidReview(path);
};

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);

/** The JSON object of an answer: the whole answer, or the one in a fenced block, or from the first `{` to the last `}`. */
export function extractJson(answer: string | null | undefined): unknown {
  const text = String(answer ?? '').slice(0, MAX_ANSWER);
  const fenced = /```(?:json)?\s*\n([\s\S]*?)\n```/.exec(text)?.[1];
  const candidates = [text.trim(), fenced?.trim(), text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)];
  for (const c of candidates) {
    if (!c?.startsWith('{')) continue;
    try {
      return JSON.parse(c) as unknown;
    } catch {}
  }
  return fail('json');
}

/** Plain text for the screen: control characters out (new lines stay), cut to `max`. */
function textOf(v: unknown, path: string, max: number, required = true): string {
  if (v === undefined || v === null) return required ? fail(path) : '';
  if (typeof v !== 'string') return fail(path);
  const clean = v
    .replace(/\r\n?/g, '\n')
    .replace(/[^\P{C}\n]|[\u2028\u2029]/gu, ' ')
    .trim();
  if (required && !clean) return fail(path);
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/** A path of the change: `a/`, `b/`, `./` and `/` at the start are dropped; with known files it has to be one. */
function fileOf(v: unknown, path: string, files: ReadonlySet<string>): string {
  if (typeof v !== 'string') return fail(path);
  const file = v.trim().replace(/^(?:[ab]\/|\.\/|\/)+/, '');
  if (!file || file.length > 500 || /[\p{C}]/u.test(file)) return fail(path);
  if (files.size && !files.has(file)) return fail(`${path}: not in the change`);
  return file;
}

function lineOf(v: unknown, path: string): number {
  return Number.isSafeInteger(v) && (v as number) >= 1 && (v as number) <= MAX_LINE ? (v as number) : fail(path);
}

/** `file` and `line` together, both or neither; `required`: both. */
function placeOf(raw: Json, path: string, files: ReadonlySet<string>, required: boolean) {
  const none = (raw.file === undefined || raw.file === null) && (raw.line === undefined || raw.line === null);
  if (none) return required ? fail(`${path}.file`) : { file: null, line: null };
  return { file: fileOf(raw.file, `${path}.file`, files), line: lineOf(raw.line, `${path}.line`) };
}

function listOf(v: unknown, path: string, max: number): unknown[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) return fail(path);
  return v.slice(0, max);
}

function oneOf<T extends string>(v: unknown, values: readonly T[], path: string): T {
  return values.includes(v as T) ? (v as T) : fail(path);
}

function ratingsOf(raw: unknown, files: ReadonlySet<string>): QualityRating[] {
  const given = Array.isArray(raw)
    ? new Map(raw.filter(isObject).map(r => [r.scale, r]))
    : isObject(raw)
      ? new Map(Object.entries(raw).map(([scale, r]) => [scale, isObject(r) ? { ...r, scale } : r]))
      : fail('ratings');
  return QUALITY_SCALES.map(scale => {
    const path = `ratings.${scale}`;
    const r = given.get(scale);
    if (!isObject(r)) return fail(path);
    const score = r.score === null || r.score === undefined ? null : r.score;
    if (score === null && !OPTIONAL_SCALES.includes(scale)) fail(`${path}.score`);
    if (score !== null && (!Number.isInteger(score) || (score as number) < 1 || (score as number) > 5))
      fail(`${path}.score`);
    const evidence: ReviewEvidence[] = listOf(r.evidence, `${path}.evidence`, MAX_EVIDENCE).map((e, i) => {
      if (!isObject(e)) return fail(`${path}.evidence.${i}`);
      return {
        file: fileOf(e.file, `${path}.evidence.${i}.file`, files),
        line: lineOf(e.line, `${path}.evidence.${i}.line`),
      };
    });
    if (score !== null && (score as number) <= EVIDENCE_BELOW && !evidence.length) fail(`${path}.evidence`);
    return { scale, score: score as number | null, note: textOf(r.note, `${path}.note`, LIMITS.note), evidence };
  });
}

function qualityFindingsOf(raw: unknown, files: ReadonlySet<string>): QualityFinding[] {
  return listOf(raw, 'findings', MAX_FINDINGS).map((f, i) => {
    const path = `findings.${i}`;
    if (!isObject(f)) return fail(path);
    const severity = oneOf(f.severity, QUALITY_SEVERITIES, `${path}.severity`);
    return {
      severity,
      scale: oneOf(f.scale, QUALITY_SCALES, `${path}.scale`),
      ...placeOf(f, path, files, severity === 'blocker' || severity === 'major'),
      title: textOf(f.title, `${path}.title`, LIMITS.title),
      detail: textOf(f.detail, `${path}.detail`, LIMITS.detail, false),
      suggestion: textOf(f.suggestion, `${path}.suggestion`, LIMITS.suggestion, false) || null,
    };
  });
}

function strengthsOf(raw: unknown, files: ReadonlySet<string>): ReviewStrength[] {
  return listOf(raw, 'strengths', MAX_STRENGTHS).map((s, i) => {
    const path = `strengths.${i}`;
    if (typeof s === 'string') return { text: textOf(s, path, LIMITS.strength), file: null, line: null };
    if (!isObject(s)) return fail(path);
    return { text: textOf(s.text, `${path}.text`, LIMITS.strength), ...placeOf(s, path, files, false) };
  });
}

function securityFindingsOf(raw: unknown, files: ReadonlySet<string>): SecurityFinding[] {
  return listOf(raw, 'findings', MAX_FINDINGS).map((f, i) => {
    const path = `findings.${i}`;
    if (!isObject(f)) return fail(path);
    return {
      severity: oneOf(f.severity, SECURITY_SEVERITIES, `${path}.severity`),
      ...placeOf(f, path, files, false),
      title: textOf(f.title, `${path}.title`, LIMITS.title),
      detail: textOf(f.detail, `${path}.detail`, LIMITS.detail, false),
    };
  });
}

/**
 * Checks the answer of a review agent and keeps only what the schema allows. `files`: the paths of the change, which
 * every `file` has to be one of (none known: any path). Throws `InvalidReview`.
 */
export function readResult(kind: ReviewKind, answer: string | null | undefined, files: Iterable<string>): ReviewResult {
  const raw = extractJson(answer);
  if (!isObject(raw)) return fail('json');
  const known = new Set(files);
  const summary = textOf(raw.summary, 'summary', LIMITS.summary);
  if (kind === 'security') {
    if (raw.injection !== undefined && typeof raw.injection !== 'boolean') fail('injection');
    return { kind, summary, findings: securityFindingsOf(raw.findings, known), injection: raw.injection === true };
  }
  return {
    kind,
    summary,
    ratings: ratingsOf(raw.ratings, known),
    findings: qualityFindingsOf(raw.findings, known),
    strengths: strengthsOf(raw.strengths, known),
  };
}

export interface Stamped {
  stamp: ReviewStamp;
  reasons: StampReason[];
}

/** The worst of the stamps whose rules held, with every reason of that one. */
function worst(held: [ReviewStamp, StampReason][]): Stamped {
  const level = (s: ReviewStamp) => REVIEW_STAMPS.indexOf(s);
  const stamp = held.reduce<ReviewStamp>((w, [s]) => (level(s) > level(w) ? s : w), 'approved');
  const reasons = held.filter(([s]) => s === stamp).map(([, r]) => r);
  return { stamp, reasons: reasons.length ? [...new Set(reasons)] : ['clean'] };
}

/**
 * The quality stamp, by fixed rules (docs/review/skills/code-quality/SKILL.md):
 * - blocked: a `blocker` finding, or a 1 on correctness, design, tests or conventions,
 * - needs work: a `major` finding, any score of 2 or less, or a mean below 3,
 * - approved with comments: any 3, a `minor` finding, or a review of only part of the change,
 * - approved: every score 4 or 5, at most nits.
 */
export function qualityStamp(r: QualityResult, partial = false): Stamped {
  const scored = r.ratings.filter((x): x is QualityRating & { score: number } => x.score !== null);
  const scoreOf = (s: QualityScale) => scored.find(x => x.scale === s)?.score;
  const has = (severity: QualityFinding['severity']) => r.findings.some(f => f.severity === severity);
  const mean = scored.reduce((sum, x) => sum + x.score, 0) / (scored.length || 1);
  const held: [ReviewStamp, StampReason][] = [];
  if (has('blocker')) held.push(['blocked', 'blocker']);
  if (BLOCKING_SCALES.some(s => scoreOf(s) === 1)) held.push(['blocked', 'blockingScaleOne']);
  if (has('major')) held.push(['needsWork', 'major']);
  if (scored.some(x => x.score <= 2)) held.push(['needsWork', 'scaleTwoOrLess']);
  if (mean < 3) held.push(['needsWork', 'lowMean']);
  if (scored.some(x => x.score === 3)) held.push(['approvedWithComments', 'scaleThree']);
  if (has('minor')) held.push(['approvedWithComments', 'minor']);
  if (partial) held.push(['approvedWithComments', 'partial']);
  return worst(held);
}

/**
 * The security stamp: blocked by a `high` finding or an attempt at prompt injection, needs work for a `medium` one,
 * approved with comments for a `low` one or a review of only part of the change, otherwise approved.
 */
export function securityStamp(r: SecurityResult, partial = false): Stamped {
  const has = (severity: SecurityFinding['severity']) => r.findings.some(f => f.severity === severity);
  const held: [ReviewStamp, StampReason][] = [];
  if (r.injection) held.push(['blocked', 'injection']);
  if (has('high')) held.push(['blocked', 'high']);
  if (has('medium')) held.push(['needsWork', 'medium']);
  if (has('low')) held.push(['approvedWithComments', 'low']);
  if (partial) held.push(['approvedWithComments', 'partial']);
  return worst(held);
}

/**
 * A large change cannot get more than 3 on `scope`, whatever the agent said; `sizeCap` names the rule. Returns
 * whether it was applied.
 */
export function capScope(r: QualityResult, large: boolean): boolean {
  const scope = r.ratings.find(x => x.scale === 'scope');
  if (!large || !scope || scope.score === null || scope.score <= 3) return false;
  scope.score = 3;
  return true;
}

/** The stamp of a checked result; a capped scope adds `sizeCap` to the reasons of a stamp of 3. */
export function stampOf(result: ReviewResult, partial: boolean, capped = false): Stamped {
  if (result.kind === 'security') return securityStamp(result, partial);
  const stamped = qualityStamp(result, partial);
  if (capped && stamped.stamp === 'approvedWithComments') stamped.reasons.push('sizeCap');
  return stamped;
}
