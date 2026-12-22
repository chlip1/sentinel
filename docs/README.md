# Sentinel documentation

Everything beyond the [README](../README.md), grouped by what you want to do. The guides quote the window in Polish
where it helps, with a translation.

## Set it up and use it

| Guide                                           | What is in it                                                                                                               |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| [Configuration and daily use](configuration.md) | every key and its default, the language, agents, speech fixes, the look of the window, shortcuts, Claude limits, local data |
| [Task queue](queue.md)                          | planning chains of tasks ahead, states, the queue view, the limit and the resource guard, what a restart does to agents     |
| [Phone](phone.md)                               | Tailscale Serve step by step, the Home Screen app, notifications, troubleshooting                                           |
| [Desktop app](desktop.md)                       | installing it on a Mac, the global push-to-talk shortcut, starting with the system, how it is locked down                   |
| [Modules](modules.md)                           | the private folder, the simplest module, hooks, panels, your own commands                                                   |

## Powerful and guarded

| Guide                             | What is in it                                                                                 |
| --------------------------------- | --------------------------------------------------------------------------------------------- |
| [Terminal](terminal.md)           | a shell of your Mac in the window: turning it on, passkeys and Touch ID, the audit log        |
| [Approvals](approvals.md)         | actions such as a deployment that the brain may only ask for: defining, approving, traces     |
| [Pull requests](pull-requests.md) | your PRs and the ones waiting for review, quality and security stamps, replies after Touch ID |
| [Reviews](review/README.md)       | the code quality rubric, the rules of the stamps and their sources                            |
| [Security](security.md)           | who can get in, what the brain and the agents may do, what leaves the Mac, and the limits     |

## Other systems

| Guide                             | What is in it                                                          |
| --------------------------------- | ---------------------------------------------------------------------- |
| [Operating systems](platforms.md) | what depends on the system, where the adapters are, what is still open |
| [Windows](windows.md)             | installation, a checklist for the first real run, what is untested     |

## Work on the code

| Guide                                    | What is in it                                                            |
| ---------------------------------------- | ------------------------------------------------------------------------ |
| [Contributing](../CONTRIBUTING.md)       | setup, conventions, tests, commits, pull requests, modules and languages |
| [Architecture](architecture.md)          | the processes, the code layout, texts and languages, build and tests     |
| [Releases and CI](releasing.md)          | versions, the changelog, what CI checks, the GitHub settings             |
| [AGENTS.md](../AGENTS.md)                | the rules for AI assistants working on the code                          |
| [Security policy](../SECURITY.md)        | how to report a vulnerability, what is in and out of scope               |
| [Code of conduct](../CODE_OF_CONDUCT.md) | how we treat each other                                                  |
| [Changelog](../CHANGELOG.md)             | what changed in each release                                             |

## Screenshots

The pictures in [`screenshots/`](screenshots) are made by `node e2e/screenshots.mjs` from isolated instances with
made-up data ([how](../CONTRIBUTING.md#screenshots)). Desktop pictures are 2000 pixels wide, phone pictures show an
iPhone 14 at twice its size; files ending in `-pl` show the Polish interface.
