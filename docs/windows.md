# Sentinel on Windows

> [!WARNING]
> **Nobody has run this on Windows yet.** It was written and tested on a Mac, with the Windows parts replaced by
> stand-ins. Expect something to need a fix, and go through the [checklist](#checklist) before relying on it.
> [What was and was not tested](#what-was-and-was-not-tested) says exactly where to look first.

The window, the brain, the agents, the modules and the voices are the same as on a Mac. Different are:

| Part          | On a Mac                        | On Windows                                                              |
| ------------- | ------------------------------- | ----------------------------------------------------------------------- |
| Recognition   | Parakeet v3 on MLX              | the same Parakeet v3 on ONNX Runtime, on the processor                  |
| Commands      | `bin/sentinel` (zsh)            | `bin\sentinel.ps1`, or `bin\sentinel.cmd` where scripts are not allowed |
| Notifications | AppleScript                     | a Windows toast; it is signed “Windows PowerShell”                      |
| Stopping      | `SIGTERM`, the server cleans up | the process tree is ended at once; the data files stay whole            |
| Voice clones  | VoxCPM                          | none: they need Apple Silicon                                           |
| `⌘K`          | <kbd>⌘</kbd>+<kbd>K</kbd>       | <kbd>Ctrl</kbd>+<kbd>K</kbd> (the window still says ⌘K)                 |

## A company computer and Claude Enterprise

Read this first if the computer or the Claude account belongs to a company.

- **Ask whether you may.** Sentinel lets Claude Code work without asking at every step and records the microphone.
  Recordings stay on the computer, but the text of what you say goes to Claude through the company's account, under the
  company's rules for keeping and reviewing it.
- **Do not bring your private folder.** Start without `sentinel-private` and with a fresh `config.local.json`.
- **The administrator can switch off what Sentinel is built on.** Step 2 checks both before you install anything else:
  - _Auto mode_ (`disableAutoMode`): without it the brain and the agents are refused every action that needs a
    permission.
  - _MCP servers_: with a `managed-mcp.json` on the computer Claude Code refuses to start with Sentinel's flags, and with
    an `allowedMcpServers` list without `sentinel` the brain has no tools (no tasks, cards, reminders or agents).

  There is no way around either in Sentinel, on purpose. Ask the administrator for an exception.

## Installation

You need Windows 10 or 11 on an Intel or AMD processor, about 3 GB of disk and no administrator rights, unless the
company blocks installing. Type everything in PowerShell, in one window, unless a step says to open a new one.

**1. Programs.** Skip the ones you have. ffmpeg, needed on a Mac, is not needed here.

```powershell
winget install Git.Git
winget install OpenJS.NodeJS.LTS        # 22 or newer
winget install Python.Python.3.13       # 3.12 also works; 3.14 only without Whisper
irm https://claude.ai/install.ps1 | iex # Claude Code
```

Open a **new** PowerShell and check that all four answer:

```powershell
git --version; node --version; py --version; claude --version
```

**2. Claude Code.** Run `claude`, sign in with the Enterprise account, and leave with `/exit`. Then try it the way
Sentinel starts it:

```powershell
"Reply with OK" | claude -p --model sonnet --permission-mode auto --permission-prompts none --strict-mcp-config --output-format stream-json --verbose |
  Select-String '"permissionMode":"\w+"', '"result":"[^"]*"' | ForEach-Object { $_.Matches.Value }
```

It should print `"permissionMode":"auto"` and `"result":"OK"`. Another mode means auto mode is off. An error about MCP or
an enterprise configuration means the company manages MCP servers.

**3. Sentinel.** A short path without spaces is the safest, not one inside OneDrive:

```powershell
mkdir C:\code -Force; cd C:\code
git clone <address of the repository> sentinel
cd sentinel
git switch feat/windows                 # until it is merged into main
npm install
```

**4. Speech.** The last command downloads the recognition model (about 640 MB) and a voice for each language, says a
sentence and recognises it:

```powershell
py -3.13 -m venv .venv
.venv\Scripts\python -m pip install -r speech\requirements-windows.txt
.venv\Scripts\python -m piper.download_voices --download-dir models\piper pl_PL-mc_speech-medium pl_PL-gosia-medium pl_PL-darkman-medium
.venv\Scripts\python speech\selftest.py
```

Piper (`piper-tts`) is GPL-3.0-or-later and the voices have their own licences; `pip` and the download put them in
your `.venv` and `models\piper`, Sentinel does not ship them ([licences](../README.md#licence)).

Compare `said` with `heard`; a small slip is normal. The time in brackets is how long you will wait for the recognition
of a sentence: under a second is good.

**5. Configuration.** For the first start put just `{}` into `config.local.json`. Later add your repos and agents, like
in `config.example.json`; `home` has to be a folder that exists. Write paths with `/` or a doubled `\\`, e.g. `"C:/code/my-app"`; `~` works. Save it as UTF-8.

**6. Start.**

```powershell
.\bin\sentinel.ps1
```

The first start builds Sentinel, then opens the window in Chrome or Edge at <http://127.0.0.1:7770>. Click the planet,
allow the microphone and hold <kbd>space</kbd> to talk. If PowerShell says that running scripts is disabled, use
`.\bin\sentinel.cmd`: it does the same and needs no change of the policy.

Type the whole name with the extension: `bin\sentinel` alone is the script for the Mac.

| Command                      | What it does                                                          |
| ---------------------------- | --------------------------------------------------------------------- |
| `.\bin\sentinel.ps1`         | builds when needed, starts the server, opens the window               |
| `.\bin\sentinel.ps1 stop`    | ends the server with everything it started, also the agents at work   |
| `.\bin\sentinel.ps1 restart` | both                                                                  |
| `.\bin\sentinel.ps1 logs`    | follows `data\sentinel.log`; <kbd>Ctrl</kbd>+<kbd>C</kbd> ends it     |
| `.\bin\self-restart.ps1`     | for Sentinel itself: a restart in 20 seconds, only after a good build |

When the packed [desktop app](desktop.md) of this checkout is in `%LOCALAPPDATA%\Programs\Sentinel` or
`%ProgramFiles%\Sentinel` (the folder with `Sentinel.exe` and `resources`), `sentinel.ps1` opens it instead of the
browser; `--browser` or `$env:SENTINEL_WINDOW = 'browser'` brings the browser back.

For a shorter name add this to the file `$PROFILE` points to (`.cmd` works too):
`function senti { & C:\code\sentinel\bin\sentinel.ps1 @args }`.

## Checklist

Go from the top: later points need the earlier ones. When one fails, note its number, what you saw and the last lines
of `data\sentinel.log`.

**Installation**

- [ ] 1. The four programs answer in a new PowerShell (step 1).
- [ ] 2. Claude Code prints `"permissionMode":"auto"` and `OK` with the Enterprise account (step 2).
- [ ] 3. `pip install` finishes without compiling anything but `docopt`.
- [ ] 4. `selftest.py` recognises the Polish and the English sentence. Note both times and the processor.

**Start and stop**

- [ ] 5. `.\bin\sentinel.ps1` builds, starts and opens the window without the browser bars. No black console window
      stays open or flashes, also later when the agents work.
- [ ] 6. `.\bin\sentinel.cmd` run a second time only opens another window.
- [ ] 7. Closing the PowerShell window leaves Sentinel running (reload the page).
- [ ] 8. `stop` says it stopped. In the Task Manager, no `claude.exe`, `python.exe` or `node.exe` of Sentinel is left.
- [ ] 9. `restart` brings it back with the earlier conversation, and speech works again.
- [ ] 10. `logs` shows Polish letters correctly.

**Conversation**

- [ ] 11. A typed question gets an answer on the screen and out loud, in Polish.
- [ ] 12. Holding <kbd>space</kbd> and talking works: the text is right, the wait is acceptable.
- [ ] 13. The always-listening mode (<kbd>V</kbd>) reacts to “Sentinel” and does not hear its own voice.
- [ ] 14. English in the settings: the window, the voice and the recognition change. The first time a voice is
      downloaded; a message says when it is ready.
- [ ] 15. “Show my tasks on the screen” shows a card. This proves that the brain has its tools (MCP).
- [ ] 16. The header shows the Claude limits. With Enterprise there may be none; then there is no meter, which is fine.

**Agents**

- [ ] 17. A task for an agent runs and comes back with a result. Use a repo you can afford to spoil.
- [ ] 18. The same with `"worktree": true`.
- [ ] 19. Stopping a task ends it, and its `claude.exe` disappears from the Task Manager.
- [ ] 20. The agent asked to run `git push --dry-run` is refused, in Git Bash and in PowerShell.

**Notifications and restart**

- [ ] 21. “Remind me in one minute about tea”: a toast with sound, with Polish letters right („Przypomnij mi za minutę
      o żółtej łódce”). It may hide behind Focus assist / Do not disturb.
- [ ] 22. `.\bin\self-restart.ps1`, then wait half a minute: the server is back and the window reconnects.
- [ ] 23. Sentinel asked to run `bin\self-restart.ps1` itself comes back too. This is the riskiest point: the restart has
      to survive the end of the process it was started from.

**Optional**

- [ ] 24. The [desktop app](desktop.md): `npm run desktop`, the icon in the tray,
      <kbd>Control</kbd>+<kbd>Shift</kbd>+<kbd>Space</kbd> in another program, the microphone.
- [ ] 25. `npm run desktop:pack`, starting the packed app (SmartScreen may warn, the app is not signed) and starting it
      with the system. Copied to `%LOCALAPPDATA%\Programs\Sentinel`, it opens from `.\bin\sentinel.ps1`.
- [ ] 26. For developers: `npm run check`, and the speech tests with
      `.venv\Scripts\python -m unittest discover -s speech\tests -t speech`.

## When something does not work

| What you see                                              | What to do                                                                                                                                                                                                          |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| “running scripts is disabled on this system”              | use `.\bin\sentinel.cmd` instead of `.ps1`                                                                                                                                                                          |
| Neither works                                             | `npm run build`, `npm start`, and open <http://127.0.0.1:7770>: this uses no PowerShell. <kbd>Ctrl</kbd>+<kbd>C</kbd> ends it                                                                                       |
| `spawn claude ENOENT` in the log                          | the server does not see Claude Code: open a new PowerShell so it reads the new `PATH`, check `claude --version`, `restart`. The same error appears when `home` in the configuration is a folder that does not exist |
| Certificate errors in `npm`, `pip` or the model download  | the company inspects traffic. For Node set `NODE_USE_SYSTEM_CA=1`. For Python set `SSL_CERT_FILE` and `REQUESTS_CA_BUNDLE` to a `.pem` file with the company's certificate, which the IT department can give you    |
| The model does not download                               | huggingface.co may be blocked. The files are ordinary downloads of `istupakov/parakeet-tdt-0.6b-v3-onnx`; ask IT to allow it                                                                                        |
| The window is there, but “speech service did not start”   | run `.venv\Scripts\python speech\selftest.py` and read its error. A missing DLL usually means the Microsoft Visual C++ Redistributable 2015–2022 (x64) has to be installed                                          |
| No microphone                                             | Settings → Privacy & security → Microphone → let desktop apps access it. In a company browser look for `AudioCapture` at `edge://policy` or `chrome://policy`                                                       |
| Notifications only in the log (`[notification] …`)        | Windows or the company blocks toasts from PowerShell. Everything else works without them                                                                                                                            |
| The brain answers, but has no tasks, cards or agents      | point 15: the company allows only chosen MCP servers                                                                                                                                                                |
| Recognition is slow or an antivirus slows everything down | close other heavy programs; ask IT about excluding the Sentinel folder                                                                                                                                              |

## Whisper instead of Parakeet

Parakeet is the default because it was better and faster in our measurement: read sentences from
[FLEURS](https://huggingface.co/datasets/google/fleurs), four threads of an Apple M1 Pro without its graphics chip.

| Model (int8)             | Wrong words, Polish | Wrong words, English | Time per sentence | Sentences (pl, en) |
| ------------------------ | ------------------- | -------------------- | ----------------- | ------------------ |
| Parakeet v3 (`onnx-asr`) | 6.4%                | 7.1%                 | 0.6–0.7 s         | 24, 20             |
| Whisper small            | 15.3%               | 14.5%                | 1.5–1.9 s         | 7, 9               |
| Whisper large-v3-turbo   | too few to say      | too few to say       | 7.5–8.2 s         | 2, 2               |

The samples are small, so read the table as an order of magnitude. Windows computers will have other times.

To try Whisper: `.venv\Scripts\python -m pip install faster-whisper==1.2.1`, then
`$env:SENTINEL_STT = 'whisper'` before `restart`. `SENTINEL_WHISPER` picks another model, e.g. `medium`.

## What was and was not tested

**Tested on a Mac:**

- The Windows speech engine with the real models: recognition, Piper and the HTTP service, in Polish and English.
- That every Python package has a ready build for Windows on x64, for Python 3.12 and 3.13 (`docopt` is plain Python).
- The prompt through standard input and the system prompt through a file, with the real Claude Code on a Mac.
- Unit tests: finding `claude.exe` and the npm shim, long prompts, PowerShell variants of the blocked commands, the text
  of a toast passed as data, the build check, starting the server in the background.
- The `sentinel` and `self-restart` commands from start to end, with stand-ins for `powershell.exe` and `taskkill.exe`.
- That a Mac behaves as before: the same arguments for Claude Code and the same window.

**Not tested at all, because it needs Windows:**

- The four files in `bin` (`.ps1`, `.cmd`), not even their syntax: there was no PowerShell at hand.
- The PowerShell code inside the programs: showing a toast, finding the server among the processes, following the log.
- `taskkill`, and whether anything stays behind after `stop`.
- Whether `self-restart` survives the end of the process that asked for it.
- Hidden console windows, the microphone, echo cancelling and sound in Chrome or Edge on Windows.
- Claude Code with an Enterprise account, its policies and its limits.
- The desktop app. Packing it on a Mac gives a `Sentinel.exe`, but nobody has started it.
- `npm run check` and the test instance in `e2e/` on Windows. Some tests may fail there because of paths.
- Windows on ARM. Piper has no build for it; Python for x64 may work through emulation.
- Access from a phone. Tailscale Serve exists for Windows, but the [guide](phone.md) was written for a Mac.
