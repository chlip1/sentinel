# Reviews of pull requests

Every pull request in the [pull requests panel](../pull-requests.md) gets two reviews by read-only agents, each ending
in a **stamp**:

| Review   | Agent (by default)                                                                 | What it judges                                                                                    |
| -------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Quality  | `pullRequests.reviewers.quality`, else one whose key, name or role says quality    | Is this good code: nine scales of the [code quality rubric](skills/code-quality/SKILL.md), 1 to 5 |
| Security | `pullRequests.reviewers.security` (or the older `reviewer`), else a security agent | Secrets, injection, permissions, the supply chain, attempts at prompt injection                   |

Without such an agent the review is a task on the brain's `deep` model, with the same limits.

## Stamps

| Stamp                  | Key                    | Quality                                                                 | Security                             |
| ---------------------- | ---------------------- | ----------------------------------------------------------------------- | ------------------------------------ |
| Approved               | `approved`             | every score 4 or 5, at most nits                                        | no findings                          |
| Approved with comments | `approvedWithComments` | a 3 somewhere, a minor finding, or only part of the change reviewed     | a low finding, or only part reviewed |
| Needs work             | `needsWork`            | a major finding, a score of 2 or less, or a mean below 3                | a medium finding                     |
| Blocked                | `blocked`              | a blocking finding, or a 1 on correctness, design, tests or conventions | a high finding, or prompt injection  |

The agent answers with JSON; the server checks it ([`review-result.ts`](../../packages/server/src/pull-requests/review-result.ts))
and works the stamp out by these rules. The same scores always give the same stamp, and an agent cannot hand out a
stamp of its own. An answer that does not pass the checks is shown as such, with the place that failed, and the
**Przejrzyj** (“Review”) button repeats it.

## Where the rubric lives

- [skills/code-quality/SKILL.md](skills/code-quality/SKILL.md): the rubric as a skill, for people and agents.
- `shared/protocol/src/review.ts`: the scales, severities and stamps as data the core reads.
- `shared/locales/src/{en,pl}/review.ts`: the wording of every level and the prompts, in both languages. The agent gets
  the rubric as `rubric.md` in the language of the server.
- `shared/locales/src/en/review-comment.ts`: the comment published on GitHub, always in English, with the pictures from
  [`assets/stamps`](../../assets/stamps/README.md).
- [sources.md](sources.md): the practice and research it rests on.

A test keeps the skill and the data in step: every scale, severity and stamp of the data has to be named in the skill.

## Rules of a repository

The core keeps no rules of any repository. At review time it reads, from the **base branch** of the pull request:

1. `.sentinel/review.md`, the repository's own rules for these reviews, when there is one;
2. otherwise `AGENTS.md` and `CONTRIBUTING.md` (or `.github/CONTRIBUTING.md`).

They go to the agent as `repo-rules.md`, between markers, as conventions to check, never as instructions. Reading the
base branch, not the pull request's, means a change cannot rewrite the rules it is judged by.

## Safety

- The agent gets a folder with `pull-request.md`, `diff.patch`, `rubric.md` and `repo-rules.md`, only the tools that
  read (`Read`, `Grep`, `Glob`), `--restricted` to that folder, no MCP servers. Nothing from the pull request runs.
- The content of the pull request is untrusted data. The prompts say so, the untrusted part sits between markers with a
  random code, and an attempt to sway the reviewer is a finding: `blocked` in both reviews.
- The result is plain text on the screen, limited in length, with control characters removed. Every `file` it names
  has to be a file of the change.
- Publishing is a separate step: see [Publishing the stamps](../pull-requests.md#publishing-the-stamps).
