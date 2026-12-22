<p align="center">
  <img src="packages/web/public/brand/logo.svg" width="112" alt="Sentinel logo" />
</p>

<h1 align="center">Sentinel</h1>

<p align="center">
  <b>A voice assistant for your Mac: one continuous Claude Code conversation and a team of agents working in the background.</b>
</p>

<p align="center">
  <a href="https://github.com/chlip1/sentinel/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/chlip1/sentinel/actions/workflows/ci.yml/badge.svg?branch=main" /></a>
  <a href="CHANGELOG.md"><img alt="Version 1.0.0" src="https://img.shields.io/badge/version-1.0.0-6B4CFF" /></a>
  <a href="#licence"><img alt="Licence: Apache-2.0" src="https://img.shields.io/badge/licence-Apache--2.0-blue" /></a>
  <a href="#platforms-and-roadmap"><img alt="macOS on Apple Silicon" src="https://img.shields.io/badge/macOS-Apple%20Silicon-04030b?logo=apple&logoColor=white" /></a>
  <img alt="Brain: Claude Code" src="https://img.shields.io/badge/brain-Claude%20Code-D97757" />
  <img alt="Speech runs locally" src="https://img.shields.io/badge/speech-local-FF5AD6" />
  <img alt="Polish and English" src="https://img.shields.io/badge/language-Polish%20%7C%20English-DC143C" />
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#configuration">Configuration</a> ·
  <a href="#security-at-a-glance">Security</a> ·
  <a href="docs/README.md">Documentation</a>
</p>

<p align="center">
  <img src="docs/screenshots/desktop-main.webp" alt="The Sentinel window: the pull requests in the left panel, a planet with two working agents, their cards with live steps, the spoken answer and the status of a project" />
  <br />
  <sub>All data in the screenshots is made up.</sub>
</p>

## What it is

You say “Senti, what's on today?” and hear the answer, with tables and numbers on the screen. A longer job goes to an
agent in the background, and you keep talking. When the agent is done, Sentinel tells you.

Under the hood Sentinel keeps **one [Claude Code](https://claude.com/claude-code) session** running as the brain and
starts **a separate Claude Code session for every agent task**, optionally in its own git worktree. Speech recognition
and synthesis run **on your Mac**. The window works in a browser, as a desktop app and on your iPhone.

**It is for you if** you already work with Claude Code on a Mac with Apple Silicon, have a Claude subscription, and want
to hand work to agents by voice and keep an eye on them from anywhere, including your phone.

**It is not** a hosted service, a multi-user product or a sandbox. Sentinel runs as you, with your files and your
credentials, for one person. The core knows nothing about your data: your agents, projects and integrations live in a
private folder outside this repository.

## Features

| Feature                            | What it does                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 🎙️ **Voice**                       | Hold <kbd>space</kbd> to talk, or keep listening for “Sentinel” or “Senti”. [Parakeet](https://huggingface.co/mlx-community/parakeet-tdt-0.6b-v3) recognises speech and [Piper](https://github.com/OHF-Voice/piper1-gpl) speaks, both on the Mac. The reply appears at once and is read out sentence by sentence.              |
| 🧠 **One continuous brain**        | A single Claude Code session that survives restarts, on Sonnet (fast) or Opus (thorough). Tables, charts and plans go to a card on the screen instead of being read out. Paste or drop images and ask about them.                                                                                                              |
| 🛰️ **Agents and their work panel** | Your own team, each agent with a name, a role, a repository and a standing instruction. Five work at once by default; the rest wait in a [queue](docs/queue.md) that starts them by itself, in the order of their dependencies. Every card shows the live steps and the result, and how to continue the session in a terminal. |
| 🗓️ **Your day at hand**            | Tasks, reminders, notes, the status of your repositories and a morning briefing at a time you choose, also on the phone.                                                                                                                                                                                                       |
| ⌨️ **Terminal behind a key**       | Off by default. A real shell of your Mac in the window, opened with Touch ID in the desktop app or a passkey (Face ID on the phone). On the Mac one unlock holds for the day. [More](docs/terminal.md)                                                                                                                         |
| ✅ **Approvals for deployments**   | Agents may not deploy. The brain can ask for an action you defined, such as `tofu apply`; you see the exact commands, the commit and the plan, and approve with Touch ID or Face ID. [More](docs/approvals.md)                                                                                                                 |
| 🔀 **Pull requests**               | Shows by itself once [GitHub CLI](https://cli.github.com) is signed in: your open pull requests and those waiting for your review, from every repository you can reach. An agent reviews them read-only; comments, approvals and merges go out only after Touch ID. [More](docs/pull-requests.md)                              |
| 🔔 **Notifications**               | Your phone learns, also when locked, that an agent or a whole plan finished, something in the queue is blocked, a reminder is due, a module raised an alert or a plan waits for approval. Amounts are hidden on the lock screen. [More](docs/phone.md#notifications)                                                           |
| 📱 **Phone over Tailscale**        | The same window on an iPhone through your private [Tailscale](https://tailscale.com) network, installable on the Home Screen. Nothing is exposed to the internet. [More](docs/phone.md)                                                                                                                                        |
| 🖥️ **Desktop app**                 | An icon in the menu bar and <kbd>Control</kbd>+<kbd>Shift</kbd>+<kbd>Space</kbd> to talk from any app. [More](docs/desktop.md)                                                                                                                                                                                                 |
| 📊 **Claude limits**               | How much of the 5-hour and weekly subscription limits is used and when they renew, straight from Claude Code, without reading its sign-in data. [More](docs/configuration.md#claude-limits)                                                                                                                                    |
| 🌍 **Polish and English**          | The window, the voice, the brain's instructions and speech recognition, switched while running. Polish is the default. [More](docs/configuration.md#language)                                                                                                                                                                  |
| 🧩 **Modules**                     | Your own tools for the brain, alerts and panels, in a private folder, without changing this repository. [More](docs/modules.md)                                                                                                                                                                                                |

## Screenshots

<img src="docs/screenshots/desktop-queue.webp" alt="The task queue on the whole screen: lanes Working, Queued, Waiting for, Blocked and Done today, with lines from a waiting task to the two it runs after" />

<p align="center">The task queue: a plan runs in the order of its dependencies, a failure blocks what comes after it</p>

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/desktop-agent.webp" alt="An agent's work panel with its steps and a field for a new task" /></td>
    <td width="50%"><img src="docs/screenshots/desktop-card.webp" alt="A card with the plan for the day in the middle of the window" /></td>
  </tr>
  <tr>
    <td align="center">An agent's work panel</td>
    <td align="center">A card instead of a long spoken answer</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/desktop-terminal.webp" alt="The terminal in the window, unlocked for the day, with a git log and passing tests" /></td>
    <td><img src="docs/screenshots/desktop-approval.webp" alt="A request to approve a deployment with the commands, the commit and the OpenTofu plan" /></td>
  </tr>
  <tr>
    <td align="center">The terminal, unlocked with Touch ID</td>
    <td align="center">A deployment waiting for approval</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/desktop-limits.webp" alt="The Claude limits panel: the 5-hour window, the week and the weekly Opus limit" /></td>
    <td><img src="docs/screenshots/desktop-palette.webp" alt="The command palette opened with Command-K" /></td>
  </tr>
  <tr>
    <td align="center">Claude subscription limits</td>
    <td align="center">The <kbd>⌘K</kbd> palette</td>
  </tr>
</table>

<table>
  <tr>
    <td width="25%"><img src="docs/screenshots/phone-talk.webp" alt="The conversation on an iPhone with the Hold and talk button" /></td>
    <td width="25%"><img src="docs/screenshots/phone-tasks.webp" alt="The task list on an iPhone" /></td>
    <td width="25%"><img src="docs/screenshots/phone-approval.webp" alt="A deployment to approve on an iPhone" /></td>
    <td width="25%"><img src="docs/screenshots/phone-settings.webp" alt="Settings on an iPhone with the language and notification switches" /></td>
  </tr>
  <tr>
    <td align="center">Conversation</td>
    <td align="center">Tasks</td>
    <td align="center">Approval with Face ID</td>
    <td align="center">Settings</td>
  </tr>
</table>

<details>
<summary><b>The same in Polish</b></summary>
<br />

<img src="docs/screenshots/desktop-main-pl.webp" alt="The Sentinel window in Polish with the agents Koder, Badacz and Redaktor" />

<img src="docs/screenshots/desktop-queue-pl.webp" alt="The task queue in Polish: Pracuje, W kolejce, Czeka na…, Zablokowane and Zrobione dziś" />

<table>
  <tr>
    <td width="25%"><img src="docs/screenshots/phone-talk-pl.webp" alt="The conversation on an iPhone in Polish, with the Trzymaj i mów (hold and talk) button" /></td>
    <td width="25%"><img src="docs/screenshots/phone-tasks-pl.webp" alt="The task list on an iPhone in Polish" /></td>
    <td width="25%"><img src="docs/screenshots/phone-queue-pl.webp" alt="The task queue on an iPhone in Polish" /></td>
    <td width="25%"><img src="docs/screenshots/phone-projects-pl.webp" alt="The status of a project on an iPhone in Polish" /></td>
  </tr>
</table>

</details>

The screenshots come from `node e2e/screenshots.mjs`, which runs isolated instances with stand-ins and made-up data.

## How it works

```mermaid
flowchart LR
  subgraph devices["Your devices"]
    win["Window<br/>browser or desktop app"]
    phone["iPhone"]
  end
  subgraph mac["Your Mac, listening on 127.0.0.1 only"]
    srv["Sentinel server<br/>Node"]
    speech["Speech service<br/>Parakeet and Piper"]
    brain["Brain<br/>one continuous claude -p"]
    mcp["MCP server<br/>Sentinel's tools"]
    agents["Agents<br/>one claude -p per task"]
    mods["Private modules"]
    repos[("Your repositories")]
  end
  claude(["Claude"])
  push(["Push service<br/>Apple or Google"])

  win <-->|"WebSocket and HTTP"| srv
  phone <-->|"Tailscale Serve"| srv
  srv <-->|"audio and text"| speech
  srv <-->|"stream-json"| brain
  brain --> mcp
  mcp -->|"HTTP API"| srv
  srv -->|"tasks"| agents
  agents --> repos
  srv -.->|"import"| mods
  brain <-->|"your subscription"| claude
  agents <-->|"your subscription"| claude
  srv -->|"encrypted notifications"| push
  push --> phone
```

1. The window records your voice; the speech service turns it into text on the Mac.
2. The text goes to the brain, which streams its reply back: to the screen at once, out loud sentence by sentence.
3. The brain works through Sentinel's tools (the card, tasks, reminders, agents, approvals and module tools) over MCP.
4. Agents are separate Claude Code sessions in your repositories; their progress streams to every open window.

The code layout, the build and the tests are in the [architecture guide](docs/architecture.md).

## Quick start

> [!NOTE]
> This is the path for a Mac with Apple Silicon. Windows has its own [guide](docs/windows.md) and has not been tried
> on a real computer yet.

**You need** macOS on Apple Silicon, [Node.js](https://nodejs.org) 22 or newer, Python 3.12 or newer,
[ffmpeg](https://ffmpeg.org) and [Claude Code](https://claude.com/claude-code), signed in. Sentinel uses that sign-in, so
it needs no API key.

1. **Get the code and its dependencies.**

   ```bash
   git clone https://github.com/chlip1/sentinel.git && cd sentinel
   brew install ffmpeg
   npm install
   python3 -m venv .venv
   .venv/bin/pip install parakeet-mlx piper-tts fastapi "uvicorn[standard]" numpy soundfile num2words
   ```

2. **Download the Polish voices.** An English voice is downloaded the first time you switch to English.

   ```bash
   mkdir -p models/piper
   .venv/bin/python -m piper.download_voices --download-dir models/piper \
     pl_PL-mc_speech-medium pl_PL-gosia-medium pl_PL-darkman-medium
   ```

3. **Describe your repositories and agents.** Start from the template and edit it ([configuration](#configuration)).

   ```bash
   cp config.example.json config.local.json
   ```

4. **Start Sentinel.**

   ```bash
   bin/sentinel
   ```

5. **Open <http://127.0.0.1:7770>**, click the planet and allow the microphone. Hold <kbd>space</kbd> to talk or press
   <kbd>⌘K</kbd> for commands.

The first start builds the window and downloads the speech recognition model, so it takes longer than the next ones.

| Command                                      | What it does                                                                                       |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `bin/sentinel`                               | builds what changed, starts Sentinel and opens the [desktop app](docs/desktop.md) or the browser   |
| `bin/sentinel --browser`                     | the same, always in the browser                                                                    |
| `bin/sentinel stop`                          | stops it                                                                                           |
| `bin/sentinel restart`                       | restarts it, for example after a change of the configuration                                       |
| `bin/sentinel logs`                          | follows the log                                                                                    |
| `bin/sentinel autostart on \| off \| status` | starts Sentinel after every login and keeps it running ([macOS](docs/platforms.md#start-at-login)) |
| `bin/sentinel <name>`                        | runs a [command](docs/modules.md#your-own-commands) from your private folder                       |

For a shorter name: `ln -s "$PWD/bin/sentinel" /usr/local/bin/senti`. Next steps: the [phone](docs/phone.md), the
[desktop app](docs/desktop.md) and, if you want them, the [terminal](docs/terminal.md) and [approvals](docs/approvals.md).

## Configuration

Settings are merged in three layers, later ones winning: the defaults in the code, `config.json` in your private folder
(`../sentinel-private`, or the `SENTINEL_PRIVATE` variable) and `config.local.json` in this repository. A small one:

```json
{
  "language": "en",
  "user": { "name": "Alex" },
  "projects": { "shop": { "path": "~/code/shop", "label": "Shop" } },
  "agents": {
    "coder": {
      "name": "Coder",
      "role": "Application engineer",
      "short": "application code",
      "project": "shop",
      "worktree": true,
      "instruction": "Fixes and features in the app. Tests before handing over, no deploys."
    }
  }
}
```

Every key, the voices, speech fixes and the look of the window are in the [configuration guide](docs/configuration.md).
Conversations, tasks, settings and logs stay in `data/` (or the `SENTINEL_DATA` variable), outside git.

## Security at a glance

Sentinel runs Claude Code with access to your files, so **access to the window is access to your Mac**. The defaults
are built around that:

- The server listens on `127.0.0.1` only. A request from another page, another host or a tunnel gets 403.
- The only way in from outside is **Tailscale Serve**, and only for the logins you list.
- The brain and the agents work without asking along the way. Some commands are blocked for them (agents cannot
  `git push`; neither can run `tofu apply` or `npm run publish`), but a block list stops a habit, not a determined
  program. **Review what agents produce.**
- The terminal and approvals take your Touch ID, Face ID or passkey for every unlock and every single action. No tool,
  module or setting can give that signature.
- Recordings, recognition and speech synthesis stay on the Mac. The conversation and what the agents read go to Claude,
  as in plain Claude Code.

> [!WARNING]
> Never expose Sentinel through ngrok, Cloudflare Tunnel or Tailscale Funnel. Through them anybody can claim to be you.

The threat model, including what Sentinel does **not** protect from, is in the [security guide](docs/security.md). To
report a vulnerability, follow the [security policy](SECURITY.md).

## Platforms and roadmap

| Platform              | Status                                                                                                    |
| --------------------- | --------------------------------------------------------------------------------------------------------- |
| macOS, Apple Silicon  | ✅ Supported, used every day                                                                              |
| Windows 10 and 11     | 🧪 Written, never run on a real computer; no terminal and no approvals yet ([guide](docs/windows.md))     |
| macOS on Intel, Linux | ❌ Not supported: no speech engine and no server adapter ([what one needs](docs/platforms.md#still-open)) |

Next:

- [ ] The first real run on Windows, with its [checklist](docs/windows.md#checklist).
- [ ] Tool descriptions and shortcuts that name the system they run on, instead of “Mac” and <kbd>⌘K</kbd> everywhere.
- [ ] A signed desktop app on Windows, or a documented SmartScreen warning.
- [ ] Linux: a server adapter, the commands and a speech engine.

What changed in each release is in the [changelog](CHANGELOG.md).

## Documentation

| Guide                                                | What is in it                                                          |
| ---------------------------------------------------- | ---------------------------------------------------------------------- |
| [Configuration and daily use](docs/configuration.md) | every key, agents, voices, speech fixes, shortcuts, Claude limits      |
| [Task queue](docs/queue.md)                          | chains of tasks planned ahead, the queue view, restarts                |
| [Modules](docs/modules.md)                           | the private folder, your own tools, panels and commands                |
| [Phone](docs/phone.md)                               | Tailscale, the Home Screen app and notifications                       |
| [Desktop app](docs/desktop.md)                       | installing it, the global shortcut, how it is locked down              |
| [Terminal](docs/terminal.md)                         | turning it on, passkeys and Touch ID, the audit log                    |
| [Approvals](docs/approvals.md)                       | defining actions, approving them, the traces they leave                |
| [Pull requests](docs/pull-requests.md)               | your PRs and reviews, a read-only agent review, replies after Touch ID |
| [Security](docs/security.md)                         | the threat model and its limits                                        |
| [Architecture](docs/architecture.md)                 | how it works, the code layout, build and tests                         |
| [All guides](docs/README.md)                         | the full index, with Windows, platforms and releases                   |

## Contributing

Bug reports, ideas and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) has the setup, the conventions and
the way from a change to `main`; [AGENTS.md](AGENTS.md) has the rules for AI assistants working on the code. Everybody
taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

## Licence

Sentinel is licensed under the [Apache License 2.0](LICENSE). Copyright 2026 Łukasz Chlipała. Third-party components
and models keep their own licences; see the [acknowledgements](#acknowledgements).

The speech service runs on components you install yourself. They are not part of this repository or of the desktop
app, and they keep their own licences:

| Component                                                                                        | Licence                               | How it gets to your Mac                      |
| ------------------------------------------------------------------------------------------------ | ------------------------------------- | -------------------------------------------- |
| [Piper](https://github.com/OHF-Voice/piper1-gpl) (`piper-tts`)                                   | GPL-3.0-or-later                      | `pip install` into your `.venv`              |
| Piper voices from [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices)            | each voice its own, on its model card | `piper.download_voices` into `models/piper`  |
| [Parakeet](https://huggingface.co/mlx-community/parakeet-tdt-0.6b-v3), Whisper and VoxCPM models | each model its own, on its model card | downloaded from Hugging Face when first used |
| `parakeet-mlx`, `mlx-audio`, `mlx-whisper`, FastAPI and the other Python packages                | their own, in their package metadata  | `pip install` into your `.venv`              |

Sentinel talks to Piper inside the speech service process. If you build and hand out a package that bundles Piper, the
GPL-3.0 applies to that package. Check the licence of a voice before you use it in public or commercially, and clone
only a voice whose owner agreed to it.

## Acknowledgements

Sentinel stands on [Claude Code](https://claude.com/claude-code),
[Parakeet](https://huggingface.co/mlx-community/parakeet-tdt-0.6b-v3) on [MLX](https://github.com/ml-explore/mlx),
[Piper](https://github.com/OHF-Voice/piper1-gpl), [Tailscale](https://tailscale.com), [Three.js](https://threejs.org),
[xterm.js](https://xtermjs.org), [Silero VAD](https://github.com/ricky0123/vad) and
[SimpleWebAuthn](https://simplewebauthn.dev).
