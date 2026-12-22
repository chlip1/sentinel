# Operating systems

Sentinel runs on macOS with Apple Silicon. **Windows support is written, but nobody has tried it on a real computer
yet:** the [Windows guide](windows.md) has the installation, a checklist and what is untested. What depends on the
system sits behind adapters, so another one can be added without touching the rest.

## Where the adapters are

| Part           | macOS                                                                                | Windows                                               | Elsewhere                                     |
| -------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------- | --------------------------------------------- |
| Server         | `packages/server/src/platform/macos.ts`                                              | `windows.ts`, `find-claude.ts`                        | `unsupported.ts`: notifications go to the log |
| Commands       | `scripts/platform/macos.sh`, sourced by `bin/*` (zsh)                                | `bin/*.ps1` and `*.cmd`, which run `scripts/windows/` | none                                          |
| Speech         | `speech/sentinel_speech/engines/mlx.py`                                              | `engines/cpu.py`                                      | the service stops with “no speech engine”     |
| Desktop app    | `packages/desktop/src/platform/macos.ts`                                             | `windows.ts`, over `generic.ts`                       | `generic.ts`, not tried on a real system      |
| Start at login | `scripts/platform/macos-launchd.mjs`; the window reads `platform/macos-autostart.ts` | not yet ([plan](#on-windows))                         | not yet                                       |

Module code in the private folder is outside this list: a module that uses AppleScript works on a Mac only. The module
context keeps the name `notifyMac`, so existing modules work; it calls the adapter of the current system.

## How Windows differs

- **Notifications:** a toast through Windows PowerShell. The title and the text are environment variables that end up in
  text nodes, so nothing in them can run. When the toast fails, the notification goes to the log.
- **Starting Claude Code:** without a shell, by the full path of `claude.exe`, also the one behind the `claude.cmd` of an
  npm install. A command line holds about 32,000 characters, so the brain's prompt goes through a file
  (`data/brain-prompt.md`) and an agent's task through the standard input.
- **Blocked commands:** Claude Code has a second shell tool there, PowerShell, which rules for Bash do not cover, so
  every rule is given for both.
- **Stopping processes:** there is no `SIGTERM`, so `taskkill /T /F` ends the whole tree. The clean-up in `index.ts` and
  the `stop` hooks of modules do not run. Files in `data/` are replaced whole, so none is left half written.
- **Commands:** the logic is in Node (`scripts/ensure-build.mjs`, `scripts/server-process.mjs`, `scripts/windows/`),
  where it can be tested on any system; the `.ps1` and `.cmd` files only start it. The messages come from the same
  `scripts/locales/*.sh`. The Mac keeps its zsh scripts, so a change of the start or the restart belongs in both.
- **Speech:** `engines/cpu.py` runs Parakeet v3 on ONNX Runtime, or Whisper through faster-whisper
  ([measurements](windows.md#whisper-instead-of-parakeet)). There are no cloned voices.

- **No [terminal](terminal.md)**, nor Touch ID in the desktop app, nor [approvals](approvals.md), which need their keys: on a Mac the passkeys are in a file only root can write,
  changed through the system's password prompt. Windows has no such place in the adapter yet, so `terminal` is `null`
  there and the switch in the configuration does nothing.

## Starting and stopping on a Mac

`bin/sentinel` and `bin/self-restart` also work with the bare `PATH` launchd gives, where the Node of nvm or Homebrew is
missing. What they do is in `scripts/platform/macos.sh`:

- **Node** is looked for once, before anything else: on the `PATH`, in the `PATH` of the login shell (when there is no
  terminal), the one the running server uses, then the usual folders of nvm, Volta and Homebrew. It has to be version 22
  or newer. The folder it is in goes on the `PATH`, so `npm` and the server have it too. `SENTINEL_NODE` names one, and
  then no other is tried. Without a Node nothing is stopped: the log and a notification say so.
- **Which processes are stopped:** a Node process whose script is `dist/server/index.js` (or the login item's script) of
  this very checkout. A relative path (`npm start`, `node dist/server/index.js`) is resolved against the folder the
  process runs in, so a server in another folder, or a command that only mentions the path, stays.
- **After the start** `scripts/start-server.mjs` waits up to 30 seconds for an answer on the port. When none comes, or
  the server ends before, the log has the reason and a notification says it failed. `self-restart` also reads the
  configuration before it stops the old server, so a mistake in it leaves that one running.

On Windows the check after the start is the same. A server started there with a relative path is still not found by
`stop`, because Windows does not tell which folder a process runs in.

## Start at login

Off by default. `sentinel autostart on` makes Sentinel start by itself after the owner logs in to the Mac and keeps it
running; `off` undoes it, `status` says what is installed and whether launchd runs it now. The window shows the state
in the settings (“Start at login”), read-only: it never changes the system, its hint names the command.

**What `on` does.** It writes one file, `~/Library/LaunchAgents/local.sentinel.server.plist`, and loads it into the
user's own launchd domain (`launchctl bootstrap gui/<uid>`). No root, no password, no other setting of the system.
The file is generated from the checkout and the Node on the `PATH` of the shell that ran the command:

| Key                                     | Value                                                                                                                                                       |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ProgramArguments`                      | that Node and `<checkout>/scripts/keep-running.mjs`                                                                                                         |
| `WorkingDirectory`                      | the checkout                                                                                                                                                |
| `EnvironmentVariables`                  | `PATH` (the Node's folder first, for `npm` and `claude`), `LANG`, `LC_ALL`, `SENTINEL_PRIVATE`, `SENTINEL_DATA` when set, and `SENTINEL_SUPERVISOR=launchd` |
| `RunAtLoad`                             | after the login                                                                                                                                             |
| `KeepAlive` → `SuccessfulExit: false`   | launchd starts the script again only when it fails, not when it ends with 0                                                                                 |
| `ThrottleInterval`, `ExitTimeOut`       | 30 s between such starts; 30 s for the server to end after SIGTERM                                                                                          |
| `LimitLoadToSessionType`, `ProcessType` | `Aqua` (the logged-in desktop, not SSH), `Interactive`                                                                                                      |
| `StandardOutPath`, `StandardErrorPath`  | `<checkout>/data/sentinel.log`, so `sentinel logs` shows it                                                                                                 |

Only one checkout can have it: `on` in another one replaces the file. After moving the checkout or changing Node
(with nvm or fnm the path holds the version) run `on` again; `status` warns when the Node in the file is gone.

**Keeping the server running.** `scripts/keep-running.mjs` builds what changed (like `bin/sentinel`), starts the
server as its child and asks `/api/todos` every 30 seconds. A server that crashes, or misses three answers in a row
after it answered once (it has two minutes for the first), is ended and started again after 2, 4, 8 … seconds, at
most 2 minutes; after six restarts in a row it gives up with one notification. A server that ran ten minutes starts a
new count. The new server gets `SENTINEL_RESTARTED` and says in the work log (“Praca”), with one notification, that it
is back and why. When another Sentinel already answers on the port, the script ends at once with 0.

**The brain and the speech service** are kept running by the server itself, with or without start at login
(`packages/server/src/health/recovery.ts`): after a crash, and for speech also when `/health` stops answering three
times in a row (asked every 20 seconds once it answered), they are started again after 1, 2, 4 … seconds, at most 2
minutes, eight times in a row. Every step goes to the work log, and each failure ends with one notification: “works
again” or “does not come back”. The brain resumes its session (`--resume`); one that cannot be resumed starts anew.

**Restarts and stops, without a second instance.** The script ends with 0 whenever the server ends with 0, so launchd
does not start anything by itself, and only one process starts servers at a time:

- `sentinel stop` ends the script and the server; launchd leaves them down until `sentinel` or the next login.
- `sentinel` and `sentinel restart` start the server through launchd (`launchctl kickstart`) when start at login is
  on for this checkout, otherwise as before.
- `bin/self-restart` builds, stops the script and the server, waits until both are gone, then kickstarts the job, so
  the new server runs under launchd again. Its own process is detached, so launchd does not end it with the old job.
  [More about it](#starting-and-stopping-on-a-mac).
- `on` while a Sentinel started by hand runs leaves it alone (the script sees it answering and ends); launchd takes
  over after `sentinel restart` or the next login. `off` unloads the job, which ends the server it runs, and then
  starts the server again as an ordinary process, so Sentinel keeps running.

**Tests** never touch the real launchd: `SENTINEL_LAUNCHCTL` points the scripts at `scripts/tests/fixtures/launchctl`,
which records the calls and, with `FAKE_LAUNCHCTL_RUN=1`, runs the job like launchd, in a temporary `HOME`, folder
and port (`scripts/tests/autostart.test.ts`, `keep-running.test.ts`, `restart-with-autostart.test.ts`).

### On Windows

Not built yet: `bin\sentinel.ps1` has no `autostart` command, and the window hides the row. The plan, for
whoever adds it:

- **Where:** a task of the user in Task Scheduler (`schtasks /Create /SC ONLOGON /RL LIMITED /TN Sentinel`), which
  needs no administrator, or a shortcut in the user's Startup folder (`shell:startup`). The task is better: it can
  start again after a failure (`RestartOnFailure` with an interval and a count) and run without a console window.
- **What it runs:** `node.exe <checkout>\scripts\keep-running.mjs`, the same script as on the Mac; it is plain Node and
  already ends with 0 on purpose and on giving up. Its `onStop` would need the Windows way of being stopped, and
  `stopServers` in `scripts/windows/system.mjs` would have to end the script as well.
- **Adapter:** `scripts/platform/windows-tasks.mjs` with the same exports as `macos-launchd.mjs` (`install`,
  `uninstall`, `status`, `startNow`), chosen in `adapterFor` in `scripts/autostart.mjs`; `autostart` in
  `packages/server/src/platform/windows.ts` reading the task, so the window shows it; `sentinel.mjs` and
  `self-restart.mjs` starting through `startNow` like the zsh scripts.
- **Untested risks:** the `PATH` a task gets, and whether a hidden task may show toast notifications.

## Still open

- The first run on Windows ([checklist](windows.md#checklist)).
- The tool descriptions the brain gets (`shared/locales/src/*/mcp.ts`) say “Mac” and “macOS notification”, and the window
  says ⌘K, on every system.
- Signing the desktop app, or accepting the SmartScreen warning.
- Linux needs a server adapter, commands and an entry in `engines/__init__.py`; `cpu.py` should work there.
