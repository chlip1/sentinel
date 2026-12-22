# Architecture

Sentinel is one Node process (the server) that a browser window talks to, plus three kinds of child processes:
the brain (one continuous `claude -p` session with stream-json in and out), background agents (one `claude -p`
per task) and the speech service (Python, FastAPI, MLX models). Everything listens on 127.0.0.1 only.

```mermaid
flowchart LR
  win["Window<br/>Mac or phone"]
  srv["Server<br/>Node, 127.0.0.1"]
  brain["Brain<br/>continuous claude -p session"]
  mcp["MCP server<br/>Sentinel's tools"]
  agents["Agents<br/>claude -p, one per task"]
  speech["Speech<br/>Python: Parakeet and Piper"]
  mods["Private modules<br/>../sentinel-private/modules/*.mjs"]
  repos[("Your repositories")]

  win <-->|"WebSocket and HTTP"| srv
  srv <-->|"stream-json"| brain
  brain -->|"MCP (stdio)"| mcp
  mcp -->|"HTTP API"| srv
  srv -->|"task"| agents
  agents --> repos
  srv <-->|"HTTP"| speech
  srv -.->|"import"| mods
```

1. The window records your voice, and the speech service turns it into text.
2. The text goes to the brain.
3. The reply streams back: to the screen at once, out loud sentence by sentence.
4. The brain gets its tools (the card, tasks, reminders, agents, modules) through the MCP server.

## Repository layout

| Folder            | Role                                                                                                                                                                                                                                                                       | Stack                       |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `shared/protocol` | Types only (plus task status constants): WebSocket messages both ways, HTTP payloads, panel data. Server, MCP and window import them, so a protocol change fails the typecheck everywhere it matters.                                                                      | TypeScript                  |
| `shared/locales`  | Everything the user sees or hears, by language (`src/pl`, `src/en`): `web.ts`, `page.ts`, `server.ts`, `persona.ts`, `mcp.ts`, plus `language.ts` with formats and recognition rules. Typed objects, so a missing key fails the typecheck.                                 | TypeScript                  |
| `packages/server` | The server. `src/app/create-app.ts` is the composition root: it builds every service once and hands them to the HTTP routes and the WebSocket handlers.                                                                                                                    | TypeScript, Node, `ws`      |
| `packages/mcp`    | The MCP server the brain starts. It reads `/api/meta` (team, projects, module tools) and turns each tool into an HTTP call.                                                                                                                                                | TypeScript, MCP SDK, Zod    |
| `packages/web`    | The window. `src/main.ts` wires the modules in the original start-up order; desktop and phone share the code, `MOBILE` switches the layout.                                                                                                                                | TypeScript, Three.js, CSS   |
| `speech`          | `service.py` starts `sentinel_speech.app` behind `guard.py` (local `Host`, no foreign `Origin`); `text.py` (pure, tested) rewrites text both ways by the rules in `locales/<code>.py`, `models.py` loads MLX models behind one lock, `synthesis.py` runs Piper and VoxCPM. | Python, FastAPI, MLX, Piper |
| `e2e`             | An isolated instance with stand-ins, browser tests, screenshot comparison and the pictures for the docs (`screenshots.mjs`).                                                                                                                                               | Node, Playwright            |
| `bin`, `scripts`  | Start, restart and build; [Windows](platforms.md) has its own start scripts.                                                                                                                                                                                               | zsh, Node, esbuild          |
| `docs`            | Documentation and screenshots.                                                                                                                                                                                                                                             | Markdown                    |

`packages/desktop` is the optional [desktop app](desktop.md) (Electron) around the same window. What depends on the
operating system sits behind adapters: `platform/` in the server and the desktop app, `scripts/platform` and
`speech/sentinel_speech/engines` ([list](platforms.md)).

## Server layout (`packages/server/src`)

| Folder                                                          | Responsibility                                                                                                                                                                                                                              |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `config/`                                                       | Paths (`ROOT`, `DATA`, `PRIVATE`), defaults, merging core → private `config.json` → `config.local.json`.                                                                                                                                    |
| `security/`                                                     | The guard: local window and tools only, outside access through Tailscale Serve with an allowed login.                                                                                                                                       |
| `http/`                                                         | The HTTP server, a small router, JSON helpers, static files and `routes/core-routes.ts` (the API the MCP tools use).                                                                                                                        |
| `ws/`                                                           | WebSocket connections: the hello, one handler per core message, everything else offered to modules.                                                                                                                                         |
| `brain/`                                                        | The continuous session (`brain.ts`), its system prompt (`persona.ts`) and the stream-json shapes.                                                                                                                                           |
| `workers/`                                                      | Background agents: the [queue](queue.md) (`queue.ts`, pure), the resource guard, agents as detached processes followed through their output files, the agents' system prompt, the announcements.                                            |
| `conversation/`                                                 | What the user says goes to the brain; the reply streams back. Transcript, wake word, attachments, notes.                                                                                                                                    |
| `speech/`                                                       | The speech service process and client, the speaker that turns the reply into sentences and who hears them.                                                                                                                                  |
| `hub/`                                                          | Connected windows, broadcasting, the activity feed.                                                                                                                                                                                         |
| `limits/`                                                       | Claude subscription limits: the `/usage` report of Claude Code and rate limit events from the stream-json output.                                                                                                                           |
| `push/`                                                         | Phone notifications: VAPID keys and phones, short texts for a locked screen, delivery to the known push services.                                                                                                                           |
| `terminal/`                                                     | The [terminal](terminal.md): stricter access checks, passkeys, Touch ID, tickets, the shell, the audit log. Built apart from the services, so routes, tools and modules cannot reach it.                                                    |
| `approvals/`                                                    | [Actions the owner approves](approvals.md): reading them from the configuration, the preparation, the signature for one request, running the commands and following their output. Uses the keys of the terminal and is built apart like it. |
| `modules/`                                                      | The module contract (`types.ts`), loading and merging their `ui` settings.                                                                                                                                                                  |
| `todos/`, `reminders/`, `hud/`, `alerts/`, `projects/`, `team/` | One feature each.                                                                                                                                                                                                                           |
| `sdk.ts`                                                        | A stable entry for private scripts: config, paths and the JSON store.                                                                                                                                                                       |

## Window layout (`packages/web/src`)

`net/` (socket, API), `ui/` (one file per part of the screen), `audio/` (playback, microphone with the VAD model
or the simple path, push-to-talk), `mobile/` (tab bar, views, the hold-to-talk button, wake lock), `scene/` (the
Three.js planet, loaded only on desktop as a separate chunk), `terminal/` (xterm.js, passkeys and the extra keys, loaded
when the terminal is opened), `render/` (markdown, line chart). Styles are in
`src/styles`: tokens and base, one file per component, then the phone layout (`mobile/`, every rule under
`body.mobile`), imported in cascade order by `index.css`.

`worker/sw.ts` is the phone's service worker. It only shows notifications: no `fetch` handler and no cache, so it never
serves an old page. The build marks every page with a hash of the window files and leaves the same hash in
`web/build.txt`; the server sends it in the hello, and a phone with another one reloads (`ui/build.ts`).

## Texts and languages

The code is English; texts are not in it. A package imports what it needs (`webText`, `serverText`, `personaText`,
`mcpText`, `language`) from `@shared/locales`: the texts of the current language. Texts with values are functions
(`webText.team.busy(2)`), so the word order stays in the locale. Codes that are stored or sent (task states) are
English; the window translates them, and `savedTaskStatus` maps the Polish states in older `workers.json` files.

`setLanguage(code)` swaps the current texts. The server calls it at start and when the language is changed in a window,
and the desktop app follows, so their code reads a text when it needs it and never keeps a part in a constant. The MCP
server gets the language from the brain's environment, the speech service with every request. The window's page and
stylesheet are built once per language (`web/` in Polish, `web/locales/en/`); its scripts take the language from `<html
lang>` and reload the page when the server speaks another one, so there constants are fine.

A new language is a folder next to `src/pl` with the same objects (a missing key fails the typecheck), an entry in
`LOCALES` and `LanguageCode`, `locales/<code>.py` for speech and `scripts/locales/<code>.sh`.

## Build and run

`scripts/build.mjs` typechecks all packages, bundles with esbuild into `dist.tmp-<pid>/` and only then swaps it in
as `dist/`. `dist/server/index.js` is the server, `dist/mcp/index.js` the MCP server, `dist/web/` the window
(`three` stays external and comes from `/vendor/three` through the import map, as before). On the way it fills
`{{section.key}}` in `index.html` and the stylesheets with `pageText` from `shared/locales`; an unknown key fails the
build. npm packages stay
external in the server bundles and resolve from `node_modules`.

`bin/sentinel` and `bin/self-restart` call `scripts/ensure-build.sh`, which installs dependencies when the lock file
changed and rebuilds when a source is newer than `dist/BUILD`. `self-restart` stops the running server only after a
successful build; when the build fails it leaves the server running and notifies. It also notifies when the new server
does not answer ([details](platforms.md#starting-and-stopping-on-a-mac)). A failed build does not delete the
previous `dist/`, so `bin/sentinel` then starts on the last working version. On Windows `scripts/windows/*.mjs` and
`scripts/ensure-build.mjs` do the same.

The server keeps its children alive (`health/recovery.ts`): the brain and the speech service are started again after
a crash with growing pauses and a limit, and the speech service also when `/health` stops answering. With
[start at login](platforms.md#start-at-login) on, `scripts/keep-running.mjs` does the same for the server itself.

## Tests

```bash
npm run check                          # typecheck, lint, format and tests
npm run build                          # typecheck, then swap dist/ after a successful build
npm run test:speech                    # speech tests (Python): text rules, the guard, routes, voice names
npm run e2e:push                       # phone notifications in Chromium, on a test instance (build first)
npm run e2e:terminal                   # the terminal in Chromium with stand-ins for a passkey and Touch ID (build first)
npm run e2e:approvals                  # approving an action in Chromium, with a script instead of tofu (build first)
npm run e2e:queue                      # the task queue: a plan, the limit, a block, the memory guard, a restart, the view (build first)
node e2e/instance.mjs --port 7890      # test instance: a stand-in claude, its own data (--language en: in English)
node e2e/screenshots.mjs               # the pictures in docs/screenshots, from instances with made-up data (build first)
```

The test instance touches neither `data/` nor a running Sentinel, but it writes its own `config.local.json`. If you
already have one, it refuses to start: run it from a separate git worktree.

- `npm test` (vitest): unit tests for the logic and `packages/server/tests/app/app.test.ts`, which starts the whole
  server on a free port with a stand-in `claude` and checks the HTTP API, the WebSocket conversation, agents and
  the screen card.
- `npm run test:speech`: the speech text rules, the speech service's guard and routes, and voice names.
- `e2e/compare-versions.sh [ref]`: an older version (by default the last one before TypeScript) and this checkout
  with the same seeded data (`e2e/fixtures/locales/pl.json`);
  32 scenes (desktop in Chromium, iPhone 14 viewport), compared by pixels, DOM and computed styles.
