# Sentinel — guide for AI assistants

Sentinel is a local voice assistant: one continuous Claude Code session (the brain) plus background agents, local
speech (Parakeet, Piper) and a window for the Mac and the phone. The owner's agents, projects and integrations live
outside this repo, in `../sentinel-private`. How the code is laid out: [docs/architecture.md](docs/architecture.md).

## Conventions

- Talk to the owner in Polish. Everything in the code is English: names, comments, tests, logs, errors for developers,
  commit messages, the README and the docs (which quote Polish phrases with a translation).
- **What the user sees or hears lives in the locale files**, never inline, and always in both languages:
  `shared/locales/src/{pl,en}` (window, server, prompts, tool descriptions, language rules),
  `speech/sentinel_speech/locales/{pl,en}.py`, `scripts/locales/{pl,en}.sh`. The server can change its language while
  running, so it does not keep texts in module constants. Only the review comment published on GitHub is in
  English alone, whatever the language: `shared/locales/src/en/review-comment.ts`.
  `index.html` and the stylesheets use `{{section.key}}` from `pageText`, filled in by the build. Tests that need
  Polish samples go to `tests/pl/`. `shared/locales/tests/source-language.test.ts` fails on Polish anywhere else.
- TypeScript in strict mode everywhere. Shared shapes go to `shared/protocol`, not into one package.
- **No redundant comments.** Only when genuinely needed, as JSDoc above a function, class or exported constant —
  never inside a body.
- The core must not need the private folder: no private names, data or paths in this repo. Module-specific
  behaviour goes through the module hooks (`packages/server/src/modules/types.ts`).
- What depends on the operating system goes behind the platform adapters ([docs/platforms.md](docs/platforms.md)).
- Keep behaviour when refactoring. `e2e/compare-versions.sh` compares screenshots, DOM and computed styles with an
  older commit; anything other than timers should be identical.
- Screenshots for the docs come only from `node e2e/screenshots.mjs` (made-up data in `e2e/fixtures/showcase`); look at
  every picture before committing it.
- Commits follow [Conventional Commits](CONTRIBUTING.md#commits): the version and the changelog are made from them.
- Before handing over: `npm run check` (typecheck, lint, format, tests) and `npm run build`.

## Safety

- The running Sentinel serves `dist/` from the main checkout. Work in a separate git worktree; never restart or
  stop the owner's Sentinel unless asked. Test on another port with `node e2e/instance.mjs --port 7890`, which uses
  stand-ins for `claude`, `osascript` and speech and its own data folder.
- Never expose the server through anything but Tailscale Serve; never weaken the guard without a test.
- The [terminal](docs/security.md#terminal) is for the owner only: no tool, module hook or route may reach it, and no
  switch may skip its passkey or Touch ID, also in tests. Never add a key or answer a system prompt for the owner.
- [Approvals](docs/security.md#approvals) take the owner's signature on the server for every single request: no tool, module
  or switch may give one, and a request may carry nothing but the key of the action.
- Do not push, deploy, publish or send messages; commit only when asked.
