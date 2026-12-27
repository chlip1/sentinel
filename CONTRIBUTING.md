# Contributing to Sentinel

Thank you for taking the time. This guide is the way from an idea to a change on `main`: the setup, the layout, the
conventions, the tests and what a pull request needs. The same rules, written for AI assistants, are in
[AGENTS.md](AGENTS.md). Everybody taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

- [Ways to help](#ways-to-help)
- [Setup](#setup)
- [The repository](#the-repository)
- [Conventions](#conventions)
- [Tests](#tests)
- [Commits](#commits)
- [Pull requests and CI](#pull-requests-and-ci)
- [Adding a module](#adding-a-module)
- [Adding a language](#adding-a-language)
- [Screenshots](#screenshots)

## Ways to help

- **Report a bug** with the [bug form](https://github.com/chlip1/sentinel/issues/new?template=bug_report.yml).
- **Suggest a feature** with the
  [feature form](https://github.com/chlip1/sentinel/issues/new?template=feature_request.yml). Check first whether a
  private [module](docs/modules.md) could do it: the core stays free of anybody's own data.
- **Try Windows.** Nobody has run Sentinel on a real Windows computer yet; the [checklist](docs/windows.md#checklist)
  says what to try.
- **Send a pull request.** For anything larger than a fix, open an issue first, so we agree on the approach before you
  spend the time.

Vulnerabilities do not go to issues: follow the [security policy](SECURITY.md).

## Setup

You need **Node.js 22** (the version in `.nvmrc`) and, for the speech tests, **Python 3.12** or newer. The tests need
neither the speech models nor Claude Code: they use stand-ins.

```bash
git clone https://github.com/chlip1/sentinel.git && cd sentinel
npm ci
python3 -m venv .venv
.venv/bin/pip install -r speech/requirements-test.txt   # only for npm run test:speech
npm run build
```

To run Sentinel itself, with real speech and Claude Code, follow the [quick start](README.md#quick-start).

### A test instance

To see a change in the window without touching a Sentinel you already run, start a test instance. It has its own port,
its own data folder and stand-ins for `claude`, `osascript`, speech and the push services:

```bash
npm run build
node e2e/instance.mjs --port 7890                 # add --language en for English
```

Open the address it prints. It writes its own `config.local.json` and refuses to overwrite one that is not its own, so
work in a separate git worktree:

```bash
git worktree add ../sentinel-my-change -b feat/my-change
```

## The repository

| Folder             | What it is                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------- |
| `packages/server`  | the server: HTTP and WebSocket, the brain, agents, speech, terminal, approvals, push        |
| `packages/web`     | the window for the desktop and the phone (TypeScript, Three.js, CSS)                        |
| `packages/mcp`     | the MCP server that gives the brain Sentinel's tools                                        |
| `packages/desktop` | the optional Electron app                                                                   |
| `shared/protocol`  | types shared by all of them: messages, HTTP payloads, panel data                            |
| `shared/locales`   | every text the user sees or hears, in Polish and English                                    |
| `speech`           | the Python speech service: Parakeet, Piper and the text rules of each language              |
| `e2e`              | test instances with stand-ins, browser tests, screenshot comparison and the README pictures |
| `bin`, `scripts`   | start, restart and build, also for Windows                                                  |
| `docs`             | the guides, listed in [docs/README.md](docs/README.md)                                      |

How the parts talk to each other is in the [architecture guide](docs/architecture.md).

## Conventions

**Language.** Everything in the repository is English: names, comments, tests, logs, commit messages and the docs.
Texts the user sees or hears are the exception. They live only in the locale files, always in both languages:

- `shared/locales/src/{pl,en}`: the window, the server, the brain's prompt, tool descriptions, language rules,
- `speech/sentinel_speech/locales/{pl,en}.py`: speech,
- `scripts/locales/{pl,en}.sh`: the start scripts.

One text is only in English, whatever the language of Sentinel: the review comment it publishes on GitHub
(`shared/locales/src/en/review-comment.ts`), as others read it there.

`index.html` and the stylesheets use `{{section.key}}`, filled in by the build. The server can switch languages while
running, so server code reads a text when it needs it and never keeps one in a module constant.
`shared/locales/tests/source-language.test.ts` fails on Polish anywhere outside the locale files, the guides and test
samples in `tests/pl/`.

**Code.**

- TypeScript in strict mode everywhere. A shape used by more than one package goes to `shared/protocol`.
- No comments that repeat the code. When one is needed, it is JSDoc above a function, class or exported constant,
  never inside a body.
- Nothing private in the core: no personal names, data or paths. Behaviour for somebody's own data goes through the
  [module hooks](packages/server/src/modules/types.ts).
- What depends on the operating system goes behind the [platform adapters](docs/platforms.md).
- A refactoring keeps the behaviour. `e2e/compare-versions.sh` compares screenshots, DOM and computed styles with an
  older commit; anything but timers should come out identical.
- Formatting is Prettier's (`npm run format`), linting is ESLint's (`npm run lint:fix`).

**Security.** Read the [security guide](docs/security.md) before you touch the guard, the terminal, approvals,
notifications or the agents' block lists. Such a change comes with a test, and the guide changes in the same pull
request. Nothing may reach the terminal or give an approval on the owner's behalf: no tool, module hook, route or
switch, also in tests.

**Never commit** secrets, `config.local.json`, anything from `data/` or the private folder, or screenshots with real
data.

## Tests

| Command                 | What it checks                                                               | Needs   |
| ----------------------- | ---------------------------------------------------------------------------- | ------- |
| `npm run check`         | typecheck, lint, formatting and the unit tests (Vitest)                      | nothing |
| `npm run build`         | typecheck, then the bundles in `dist/`                                       | nothing |
| `npm run test:speech`   | the speech text rules (Python)                                               | `.venv` |
| `npm run commitlint`    | the messages of your commits since `origin/main`                             | nothing |
| `npm run e2e:terminal`  | the terminal in Chromium, with a virtual passkey and a stand-in for Touch ID | a build |
| `npm run e2e:approvals` | approving an action in Chromium, with a script in place of `tofu`            | a build |
| `npm run e2e:push`      | phone notifications in Chromium                                              | a build |
| `npm run e2e:desktop`   | the desktop app against a test instance                                      | a build |

`npm test` also starts the whole server on a free port with a stand-in `claude` and checks the HTTP API, the
conversation, agents and the card (`packages/server/tests/app/app.test.ts`).

The browser tests are not in CI. Run them yourself after a change of the terminal, approvals, notifications or the
desktop app. If Playwright asks for a browser: `npx playwright-core install chromium`.

## Commits

Commits follow [Conventional Commits](https://www.conventionalcommits.org), in English and in the imperative. They land
on `main` one by one, and the [version and the changelog](docs/releasing.md) are made from them, so write `feat` and
`fix` for the person reading the changelog.

| Type                                                        | For                                           | Version |
| ----------------------------------------------------------- | --------------------------------------------- | ------- |
| `feat`                                                      | something new for the user                    | minor   |
| `fix`, `perf`                                               | a repair, something faster                    | patch   |
| `feat!`, `fix!` or a `BREAKING CHANGE:` footer              | the user has to do something after the update | major   |
| `docs`, `refactor`, `test`, `build`, `ci`, `chore`, `style` | everything else                               | none    |

Examples: `feat: open a card for a portfolio position`, `fix(push): drop phones of a removed login`. A scope is optional.
The header is at most 100 characters. `npm run commitlint` checks the messages, and so does CI.

## Pull requests and CI

1. Branch off `main`: `feat/…`, `fix/…`, `docs/…`, `chore/…`.
2. Make the change with its tests and, where behaviour changes, its guide in `docs/`.
3. Run what CI runs:

   ```bash
   npm run check
   npm run build
   npm run test:speech    # after a change in speech/
   npm run commitlint
   ```

4. Open the pull request and fill in its template. While it is a draft, CI does not run.

[CI](.github/workflows/ci.yml) runs the `check` job on Linux for every pull request: commit messages, typecheck, lint,
formatting, the TypeScript tests, the build and the speech tests. A `macos` job follows when the pull request touches
what only a Mac can check: the Touch ID helper, packing the desktop app, the zsh commands or the macOS adapters. Both
have to pass.

Pull requests are merged by rebasing, so every commit lands on `main` with the message you wrote. Keep the commits
clean, or squash them yourself before the merge. More in [releases and CI](docs/releasing.md).

## Adding a module

A module is a file in your private folder, not a change in this repository. The [modules guide](docs/modules.md) has
the simplest one, every hook and the panels a module can turn on; working examples with made-up data are in
[`e2e/fixtures/private/modules`](e2e/fixtures/private/modules).

If a module needs something the core does not offer, propose a new hook in
[`packages/server/src/modules/types.ts`](packages/server/src/modules/types.ts), with a test and a line in the guide.
Keep it general: a hook that only makes sense for one person's data belongs in their module.

## Adding a language

1. Copy `shared/locales/src/en` to `shared/locales/src/<code>` and translate it. The objects are typed, so a missing
   key fails the typecheck.
2. Add the code to `LanguageCode` in [`shared/protocol/src/models.ts`](shared/protocol/src/models.ts) and the locale to
   `LOCALES` in [`shared/locales/src/index.ts`](shared/locales/src/index.ts).
3. Add `speech/sentinel_speech/locales/<code>.py` (numbers, dates, recognition fixes) and register it in `LANGUAGES` in
   [`__init__.py`](speech/sentinel_speech/locales/__init__.py).
4. Add `scripts/locales/<code>.sh` for the start scripts.
5. Pick Piper voices that are free to use and list them in the
   [configuration guide](docs/configuration.md#language), with their licences.

Run `npm run check`, `npm run build` and `npm run test:speech`, then try the switch in the settings of a test instance.

## Screenshots

The pictures in the README and the guides come from a script, never from a real Sentinel:

```bash
npm run build
node e2e/screenshots.mjs              # writes docs/screenshots/*.webp
```

It starts isolated instances on ports 7980 to 7990, with made-up data from
[`e2e/fixtures/showcase`](e2e/fixtures/showcase) and a generated private folder. Look at every picture before you
commit it.
