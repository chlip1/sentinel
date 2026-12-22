# Sources of the review rubric

What the [code quality rubric](skills/code-quality/SKILL.md) is built on, and what each source contributed.

## Practice

- **Google Engineering Practices: the standard of code review.** Approve a change once it clearly improves the
  overall health of the code, even if it is not perfect; never one that makes it worse. Optional preferences are
  marked as nits and never block. → the stamp's wording and `approvedWithComments`, `nit`.
  <https://google.github.io/eng-practices/review/reviewer/standard.html>
- **Google: what to look for in a code review.** Design, functionality (edge cases, concurrency), complexity
  (over-engineering, speculative generality), tests (in the same change, failing when the code breaks), naming,
  comments that say why, style, consistency with the style guide and then with the code around, documentation, every
  line, the context, and praise for good things. → the scales `design`, `correctness`, `readability`, `tests`, `docs`,
  `conventions` and the list of strengths.
  <https://google.github.io/eng-practices/review/reviewer/looking-for.html>
- **Google: small CLs.** One self-contained change; about 100 lines is reasonable, 1000 usually too large; refactoring
  apart from changes of behaviour; tests with the code. → the scale `scope` and the cap above 1000 lines.
  <https://google.github.io/eng-practices/review/developer/small-cls.html>
- **Conventional Comments.** Labels (praise, nitpick, suggestion, issue, todo, question…) and decorations
  (blocking, non-blocking). → the severities `blocker`, `major`, `minor`, `nit`, and strengths as praise.
  <https://conventionalcomments.org/>
- **Software Engineering at Google, chapter 9 (code review) and readability.** Leave formatting and lint to tools;
  the reviewer looks at idioms and clarity. → the rubric does not score formatting the checks already enforce.
  <https://abseil.io/resources/swe-book/html/ch09.html>
- **John Ousterhout, A Philosophy of Software Design.** Complexity is what makes a system hard to understand or
  change; it grows in small steps; deep modules with simple interfaces, information hiding, leakage as a warning sign.
  → the levels of `readability` and `design`.
  <https://web.stanford.edu/~ouster/cgi-bin/cs190-winter18/lecture.php?topic=modularDesign>

## Research

- **SmartBear / Cisco study** (2,500 reviews, 3.2 million lines): finding defects drops sharply above about 200–400
  lines per review and after 60–90 minutes. A vendor study, not peer-reviewed. → `scope`, the size cap.
  <https://smartbear.com/learn/code-review/best-practices-for-peer-code-review/>
- **Bacchelli and Bird, Expectations, Outcomes, and Challenges of Modern Code Review** (ICSE 2013): finding defects is
  the stated aim, but most comments improve the code and help understanding, and understanding the change is the
  main challenge. → a summary and notes for every score; readability counts as much as correctness.
  <https://doi.org/10.1109/ICSE.2013.6606617>
- **Mäntylä and Lassenius, What Types of Defects Are Really Discovered in Code Reviews?** (IEEE TSE 35(3), 2009):
  about three quarters of the defects found are about evolvability (structure, documentation, readability), not
  function. → the weight of `readability`, `design`, `conventions` and `docs`, which can each lead to `needsWork`.
  <https://doi.org/10.1109/TSE.2008.71>
- **McIntosh, Kamei, Adams and Hassan, The impact of code review coverage and participation on software quality**
  (MSR 2014; EMSE 21(5), 2016): components with little review coverage and participation have more defects after
  release; a replication at Sony Mobile did not confirm it, so it may not generalise. → every pull request is reviewed,
  automatically, not only those somebody asks about.
  <https://rebels.cs.uwaterloo.ca/papers/msr2014_mcintosh.pdf>
- **Sadowski, Söderberg, Church, Sipko and Bacchelli, Modern Code Review: A Case Study at Google** (ICSE-SEIP 2018):
  review at Google is light (one reviewer, small changes, quick rounds) and serves education, norms and readable code
  more than finding bugs. → a fast, structured review per commit and `conventions` as a scale of its own.
  <https://doi.org/10.1145/3183519.3183525>

## Conventions of the owner's repositories

Read from their guides (only read, nothing changed) to see which rules repositories state and a reviewer can check;
the core stays neutral and reads each repository's own rules at review time instead of keeping any of them.

- **Sentinel** (`AGENTS.md`, `CONTRIBUTING.md`): English code; texts the user sees only in the locale files, in both
  languages; strict TypeScript; shapes shared between packages in `shared/protocol`; JSDoc only above declarations,
  no comments in bodies; nothing private in the core; OS-specific code behind the platform adapters; Conventional
  Commits with a header of at most 100 characters; behaviour changes update `docs/`; a security change needs a test.
- **Orbit** (`AGENTS.md`, `CONTRIBUTING.md`): English code, Polish only in user-facing copy; product names only in the
  brand file; API shapes in `shared/protocol` checked by a contract; named tests to extend for a journal route, a
  screen or an address; design tokens for every colour, size and duration; touch targets of at least 44 px;
  Conventional Commits; behaviour changes update `docs/`.

Common to both, and to many other repositories, and so the backbone of `conventions`: one language for code, user-facing texts kept apart,
comments only where needed, strict types, one place for shapes crossing a boundary, generated files left alone,
Conventional Commits, documentation updated with behaviour, named tests extended for guarded areas.
