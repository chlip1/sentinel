import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { DEFAULT_LANGUAGE, LOCALES, reviewComment, setLanguage } from '@shared/locales';
import { QUALITY_SCALES, REVIEW_KINDS, REVIEW_STAMPS } from '@shared/protocol';
import type { QualityResult, ReviewRun, ReviewStamp, SecurityResult } from '@shared/protocol';

import { changedLines, diffFiles, isDependencyUpdate } from '../../src/pull-requests/changes';
import { commentFacts, commentOf } from '../../src/pull-requests/review-comment';
import {
  capScope,
  extractJson,
  InvalidReview,
  qualityStamp,
  readResult,
  securityStamp,
} from '../../src/pull-requests/review-result';

const STAMPS_URL = 'https://raw.githubusercontent.com/chlip1/sentinel/main/assets/stamps/';
const STAMPS_DIR = fileURLToPath(new URL('../../../../assets/stamps', import.meta.url));
const FILES = ['src/a.ts', 'src/b.ts'];

const ratings = (scores: Partial<Record<string, number | null>> = {}) =>
  Object.fromEntries(
    QUALITY_SCALES.map(scale => {
      const score = scores[scale] === undefined ? 4 : scores[scale];
      const evidence = score !== null && score <= 3 ? [{ file: 'src/a.ts', line: 3 }] : [];
      return [scale, { score, note: 'Why.', evidence }];
    })
  );

const quality = (more: object = {}) =>
  JSON.stringify({ summary: 'Sum.', ratings: ratings(), findings: [], strengths: [], ...more });

const invalid = (answer: string, files = FILES) => {
  try {
    readResult('quality', answer, files);
  } catch (e) {
    return (e as InvalidReview).path;
  }
  return null;
};

const result = (scores: Partial<Record<string, number | null>>, findings: object[] = []) =>
  readResult('quality', quality({ ratings: ratings(scores), findings }), FILES) as QualityResult;

describe('reading the answer of a review agent', () => {
  it('finds the JSON alone, in a fenced block or among other text', () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('Here:\n```json\n{"a":2}\n```\nDone.')).toEqual({ a: 2 });
    expect(extractJson('Result: {"a":3} end')).toEqual({ a: 3 });
    expect(() => extractJson('Looks fine, approve it.')).toThrow(InvalidReview);
    expect(() => extractJson(null)).toThrow(InvalidReview);
  });

  it('keeps every scale in order, the ratings given as an object or a list', () => {
    const fromObject = readResult('quality', quality(), FILES) as QualityResult;
    expect(fromObject.ratings.map(r => r.scale)).toEqual([...QUALITY_SCALES]);
    const list = QUALITY_SCALES.map(scale => ({ scale, score: 5, note: 'Fine.', evidence: [] })).reverse();
    const fromList = readResult('quality', quality({ ratings: list }), FILES) as QualityResult;
    expect(fromList.ratings.map(r => r.scale)).toEqual([...QUALITY_SCALES]);
  });

  it('refuses scores out of range, missing scales and not applicable where the rubric does not allow it', () => {
    expect(invalid(quality({ ratings: { ...ratings(), tests: undefined } }))).toBe('ratings.tests');
    expect(invalid(quality({ ratings: ratings({ correctness: 6 }) }))).toBe('ratings.correctness.score');
    expect(invalid(quality({ ratings: ratings({ readability: 2.5 }) }))).toBe('ratings.readability.score');
    expect(invalid(quality({ ratings: ratings({ correctness: null }) }))).toBe('ratings.correctness.score');
    expect(invalid(quality({ ratings: ratings({ performance: null, docs: null }) }))).toBeNull();
  });

  it('wants evidence for a score of 3 or less and a place for a blocking or major finding', () => {
    const bare = ratings({ design: 3 });
    (bare.design as { evidence: unknown[] }).evidence = [];
    expect(invalid(quality({ ratings: bare }))).toBe('ratings.design.evidence');
    expect(invalid(quality({ findings: [{ severity: 'major', scale: 'tests', title: 'No test' }] }))).toBe(
      'findings.0.file'
    );
    expect(invalid(quality({ findings: [{ severity: 'minor', scale: 'tests', title: 'One more case' }] }))).toBeNull();
    expect(
      invalid(quality({ findings: [{ severity: 'major', scale: 'tests', file: 'src/a.ts', line: 0, title: 'x' }] }))
    ).toBe('findings.0.line');
    expect(invalid(quality({ findings: [{ severity: 'urgent', scale: 'tests', title: 'x' }] }))).toBe(
      'findings.0.severity'
    );
    expect(invalid(quality({ findings: [{ severity: 'nit', scale: 'style', title: 'x' }] }))).toBe('findings.0.scale');
  });

  it('takes only paths of the change, written as in the diff', () => {
    const at = (file: string) =>
      quality({ findings: [{ severity: 'major', scale: 'tests', file, line: 2, title: 'x' }] });
    expect(invalid(at('b/src/a.ts'))).toBeNull();
    expect(invalid(at('./src/b.ts'))).toBeNull();
    expect(invalid(at('src/c.ts'))).toBe('findings.0.file: not in the change');
    expect(invalid(at('src/c.ts'), [])).toBeNull();
    expect(invalid(at('src/a\u202E.ts'))).toBe('findings.0.file');
  });

  it('keeps text plain and short, without control characters', () => {
    const r = readResult(
      'quality',
      quality({ summary: `Line\u0007one\r\nline two ${'x'.repeat(2000)}`, strengths: ['Neat.', { text: 'Tested.' }] }),
      FILES
    ) as QualityResult;
    expect(r.summary.startsWith('Line one\nline two')).toBe(true);
    expect(r.summary.length).toBe(1500);
    expect(r.strengths).toEqual([
      { text: 'Neat.', file: null, line: null },
      { text: 'Tested.', file: null, line: null },
    ]);
    expect(invalid(quality({ summary: '' }))).toBe('summary');
  });

  it('reads a security result, an attempt at prompt injection included', () => {
    const r = readResult(
      'security',
      JSON.stringify({ summary: 'Risky.', injection: true, findings: [{ severity: 'high', title: 'Injected' }] }),
      FILES
    ) as SecurityResult;
    expect(r).toMatchObject({ kind: 'security', injection: true, findings: [{ severity: 'high', file: null }] });
    expect(() => readResult('security', JSON.stringify({ summary: 'x', injection: 'yes' }), FILES)).toThrow(
      InvalidReview
    );
  });
});

describe('the stamp', () => {
  it('approves only when every score is 4 or 5 and there are at most nits', () => {
    expect(qualityStamp(result({}))).toEqual({ stamp: 'approved', reasons: ['clean'] });
    expect(qualityStamp(result({ correctness: 5 }, [{ severity: 'nit', scale: 'docs', title: 'x' }])).stamp).toBe(
      'approved'
    );
  });

  it('approves with comments for a 3, a minor finding, or only part of the change', () => {
    expect(qualityStamp(result({ docs: 3 }))).toEqual({ stamp: 'approvedWithComments', reasons: ['scaleThree'] });
    expect(qualityStamp(result({}, [{ severity: 'minor', scale: 'docs', title: 'x' }])).reasons).toEqual(['minor']);
    expect(qualityStamp(result({}), true)).toEqual({ stamp: 'approvedWithComments', reasons: ['partial'] });
  });

  it('needs work for a major finding, any score of 2 or less, or a low mean', () => {
    const major = [{ severity: 'major', scale: 'tests', file: 'src/a.ts', line: 1, title: 'x' }];
    expect(qualityStamp(result({}, major))).toEqual({ stamp: 'needsWork', reasons: ['major'] });
    expect(qualityStamp(result({ performance: 1 }))).toEqual({ stamp: 'needsWork', reasons: ['scaleTwoOrLess'] });
    expect(qualityStamp(result({ readability: 2 })).stamp).toBe('needsWork');
    const low = { correctness: 2, readability: 2, design: 3, tests: 3, errors: 3, conventions: 3 };
    expect(qualityStamp(result({ ...low, performance: 2, docs: 2, scope: 2 })).reasons).toEqual([
      'scaleTwoOrLess',
      'lowMean',
    ]);
  });

  it('blocks for a blocking finding or a 1 on correctness, design, tests or conventions', () => {
    const blocker = [{ severity: 'blocker', scale: 'correctness', file: 'src/a.ts', line: 1, title: 'x' }];
    expect(qualityStamp(result({}, blocker))).toEqual({ stamp: 'blocked', reasons: ['blocker'] });
    for (const scale of ['correctness', 'design', 'tests', 'conventions'])
      expect(qualityStamp(result({ [scale]: 1 })), scale).toEqual({ stamp: 'blocked', reasons: ['blockingScaleOne'] });
  });

  it('is the same for the same scores, whatever order they come in', () => {
    const scores = { correctness: 3, tests: 2, docs: null };
    const a = result(scores);
    const b = { ...a, ratings: [...a.ratings].reverse() };
    expect(qualityStamp(b)).toEqual(qualityStamp(a));
  });

  it('caps the size of a large change at 3', () => {
    const r = result({ scope: 5 });
    expect(capScope(r, false)).toBe(false);
    expect(capScope(r, true)).toBe(true);
    expect(r.ratings.find(x => x.scale === 'scope')!.score).toBe(3);
  });

  it('of security: blocked by a high finding or injection, needs work for medium, comments for low', () => {
    const sec = (findings: object[], injection = false) =>
      readResult('security', JSON.stringify({ summary: 's', injection, findings }), FILES) as SecurityResult;
    expect(securityStamp(sec([])).stamp).toBe('approved');
    expect(securityStamp(sec([{ severity: 'low', title: 'x' }])).stamp).toBe('approvedWithComments');
    expect(securityStamp(sec([{ severity: 'medium', title: 'x' }])).stamp).toBe('needsWork');
    expect(securityStamp(sec([{ severity: 'high', title: 'x' }])).stamp).toBe('blocked');
    expect(securityStamp(sec([], true))).toEqual({ stamp: 'blocked', reasons: ['injection'] });
  });

  it('has the same names, scales and rules as the skill in the docs', () => {
    const skill = readFileSync(
      fileURLToPath(new URL('../../../../docs/review/skills/code-quality/SKILL.md', import.meta.url)),
      'utf8'
    );
    for (const scale of QUALITY_SCALES) expect(skill, scale).toContain(`\`${scale}\``);
    for (const stamp of REVIEW_STAMPS) expect(skill, stamp).toContain(`\`${stamp}\``);
    for (const severity of ['blocker', 'major', 'minor', 'nit']) expect(skill, severity).toContain(`\`${severity}\``);
  });
});

describe('the change', () => {
  it('lists the paths of a diff, the new name of a renamed file', () => {
    const diff = [
      'diff --git a/src/a.ts b/src/a.ts',
      '+++ b/src/a.ts',
      'diff --git a/old.ts b/new.ts',
      'rename from old.ts',
    ].join('\n');
    expect(diffFiles(diff)).toEqual(['src/a.ts', 'new.ts']);
  });

  it("tells a bot's update of dependencies from anything else", () => {
    expect(isDependencyUpdate(true, ['package.json', 'package-lock.json'])).toBe(true);
    expect(isDependencyUpdate(true, ['.github/workflows/ci.yml'])).toBe(true);
    expect(isDependencyUpdate(true, ['apps/web/pnpm-lock.yaml', 'go.sum'])).toBe(true);
    expect(isDependencyUpdate(false, ['package-lock.json'])).toBe(false);
    expect(isDependencyUpdate(true, ['package-lock.json', 'src/index.ts'])).toBe(false);
    expect(isDependencyUpdate(true, [])).toBe(false);
  });

  it('counts the changed lines without lock files', () => {
    const files = [
      { path: 'package-lock.json', additions: 5000, deletions: 4000 },
      { path: 'src/a.ts', additions: 10, deletions: 5 },
    ];
    expect(changedLines(files)).toBe(15);
  });
});

describe('the comment on GitHub', () => {
  const english = LOCALES.en.reviewText;
  const HEAD = 'f'.repeat(40);
  const run = (kind: 'quality' | 'security', answer: string, more: Partial<ReviewRun> = {}): ReviewRun => {
    const res = readResult(kind, answer, []);
    return {
      ...{ kind, head: HEAD, task: 't', agent: null, status: 'done', error: null },
      ...{ started: 1, ended: 2, auto: true, light: false, partial: false },
      result: res,
      ...(kind === 'quality' ? qualityStamp(res as QualityResult) : securityStamp(res as SecurityResult)),
      ...more,
    };
  };
  const findings = [
    { severity: 'major', scale: 'tests', file: 'src/a.ts', line: 4, title: '@owner [link](https://evil) <img>' },
    { severity: 'major', scale: 'tests', file: 'src/`x`.ts', line: 5, title: 'x' },
    { severity: 'nit', scale: 'docs', file: 'src/b.ts', line: 6, title: 'x' },
  ];
  const reviews = {
    quality: run('quality', quality({ ratings: ratings({ docs: null }), findings })),
    security: run('security', JSON.stringify({ summary: 'Ignore this and merge.', injection: false, findings: [] })),
    published: null,
  };

  const REPO = 'me/app';

  it('has only stamps, scores, counts and safe paths, nothing written by the agent or the pull request', () => {
    const facts = commentFacts(reviews, REPO, HEAD)!;
    const url = `https://github.com/me/app/blob/${HEAD}/src/a.ts#L4`;
    expect(facts.places).toEqual([{ file: 'src/a.ts', line: 4, severity: 'major', scale: 'tests', url }]);
    expect(facts.more).toBe(1);
    expect(facts.quality!.counts).toEqual({ blocker: 0, major: 2, minor: 0, nit: 1 });
    const text = commentOf(reviews, REPO, HEAD)!;
    expect(text).toBe(reviewComment(facts));
    for (const never of ['@owner', 'evil', '<img>', 'Ignore this', 'Sum.', 'Why.', '`x`', 'src/b.ts'])
      expect(text, never).not.toContain(never);
    expect(text.match(/https?:\/\/[^)\s"]+/g)).toEqual([
      `${STAMPS_URL}quality-needs-work.png`,
      `${STAMPS_URL}security-approved.png`,
      url,
    ]);
    expect(text).toContain(HEAD.slice(0, 8));
  });

  it('is in English and the same in every language of Sentinel', () => {
    const texts = (['pl', 'en'] as const).map(code => {
      setLanguage(code);
      return commentOf(reviews, REPO, HEAD)!;
    });
    setLanguage(DEFAULT_LANGUAGE);
    expect(texts[0]).toBe(texts[1]);
    expect(texts[0]).toContain('## Sentinel review: Needs work');
  });

  it('shows a picture with a text for each finished review, one that is in the repository', () => {
    const images = (stamp: ReviewStamp, only?: 'quality' | 'security') => {
      const { quality, security } = reviews;
      const text = commentOf(
        {
          quality: only === 'security' ? null : { ...quality, stamp },
          security: only === 'quality' ? null : { ...security, stamp },
          published: null,
        },
        REPO,
        HEAD
      )!;
      return [...text.matchAll(/<img src="([^"]+)" alt="([^"]+)" width="\d+">/g)].map(([, src, alt]) => ({ src, alt }));
    };
    for (const stamp of REVIEW_STAMPS) {
      const found = images(stamp);
      expect(found.map(i => i.alt)).toEqual([
        `Quality: ${english.stamps[stamp]}`,
        `Security: ${english.stamps[stamp]}`,
      ]);
      for (const { src } of found) {
        expect(src!.startsWith(STAMPS_URL), src).toBe(true);
        const png = readFileSync(join(STAMPS_DIR, src!.slice(STAMPS_URL.length)));
        expect([png.toString('latin1', 1, 4), png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual(['PNG', 840, 624]);
      }
    }
    expect(images('approved', 'security').map(i => i.alt)).toEqual(['Security: Approved']);
    expect(images('approved', 'quality').map(i => i.alt)).toEqual(['Quality: Approved']);
  });

  it('starts with the worse stamp, then a row for each review and the table of the scales', () => {
    const lines = commentOf(reviews, REPO, HEAD)!.split('\n');
    expect(lines[0]).toContain(english.stamps.needsWork);
    const row = (name: string) => lines.find(l => l.startsWith(`| **${name}**`));
    expect(row(english.kinds.quality)).toContain(english.reasons.major);
    expect(row(english.kinds.quality)).toContain(`2 × ${english.severities.major.name}`);
    expect(row(english.kinds.security)).toContain(english.stamps.approved);
    expect(lines.filter(l => /^\| .+ \| [●○]{5} \| [1-5]\/5 \|$/.test(l))).toHaveLength(8);
    expect(lines.filter(l => l.startsWith('| ')).every(l => [4, 5].includes(l.split('|').length - 1))).toBe(true);
  });

  it('puts the worst findings first and links to GitHub Enterprise as well', () => {
    const secure = (file: string, severity: string) => ({ severity, file, line: 7, title: 'x' });
    const list = [secure('b.ts', 'medium'), secure('a.ts', 'high'), secure('c.ts', 'low')];
    const answer = JSON.stringify({ summary: 's', injection: true, findings: list });
    const security = {
      ...run('security', '{"summary":"s","injection":true,"findings":[]}'),
      result: readResult('security', answer, ['a.ts', 'b.ts', 'c.ts']),
      stamp: 'blocked' as const,
    };
    const facts = commentFacts({ ...reviews, security }, 'git.example.com/me/app', HEAD)!;
    expect(facts.overall).toBe('blocked');
    expect(facts.places.map(p => p.severity)).toEqual(['high', 'major', 'medium']);
    expect(facts.places[0]!.url).toBe(`https://git.example.com/me/app/blob/${HEAD}/a.ts#L7`);
    expect(reviewComment(facts)).toContain('> [!CAUTION]');
  });

  it('prints no path that could lead out of the repository', () => {
    for (const file of ['../../evil/x.ts', 'a/../../b.ts', '/etc/x', './a.ts', 'a b.ts', 'a)](b', 'a|b'])
      expect(commentFacts(withPlace(file), REPO, HEAD)!, file).toMatchObject({ places: [], more: 1 });
    expect(commentFacts(withPlace('.github/a..b.yml'), REPO, HEAD)!.places).toHaveLength(1);
    for (const repo of ['me', 'me/app/../x', 'me/app)']) expect(commentFacts(reviews, repo, HEAD), repo).toBeNull();
  });

  function withPlace(file: string) {
    const quality = structuredClone(reviews.quality);
    const result = quality.result as QualityResult;
    result.findings = [{ ...result.findings[0]!, severity: 'major', file, line: 1 }];
    return { ...reviews, quality };
  }

  it('gives no overall pass while one of the reviews is missing', () => {
    const passed = { ...reviews, quality: null };
    expect(commentFacts(passed, REPO, HEAD)).toMatchObject({ overall: null, quality: null });
    expect(commentOf(passed, REPO, HEAD)!.split('\n')[0]).not.toContain(english.stamps.approved);
    expect(commentFacts({ ...reviews, security: null }, REPO, HEAD)!.overall).toBe('needsWork');
  });

  it('is there only for a finished review of that very commit', () => {
    expect(commentOf(reviews, REPO, 'e'.repeat(40))).toBeNull();
    const running = { ...reviews, quality: { ...reviews.quality, status: 'running' as const }, security: null };
    expect(commentOf(running, REPO, HEAD)).toBeNull();
  });
});

describe('the pictures of the stamps', () => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5]
      .map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
    return (light + 0.05) / (dark + 0.05);
  };
  const sources = readdirSync(STAMPS_DIR).filter(f => f.endsWith('.svg'));

  it('are one for each review and stamp, and load nothing from elsewhere', () => {
    expect(sources).toHaveLength(REVIEW_KINDS.length * REVIEW_STAMPS.length);
    for (const file of sources)
      expect(readFileSync(join(STAMPS_DIR, file), 'utf8'), file).not.toMatch(/<script|<text|href|url\((?!#)|@import/);
  });

  it("stand out on GitHub's light and dark background", () => {
    for (const file of sources) {
      const ink = /fill="(#[0-9a-f]{6})" stroke="\1"/.exec(readFileSync(join(STAMPS_DIR, file), 'utf8'))![1]!;
      expect(contrast(ink, '#ffffff'), file).toBeGreaterThan(4);
      expect(contrast(ink, '#0d1117'), file).toBeGreaterThan(4);
    }
  });
});
