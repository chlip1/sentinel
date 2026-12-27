# Configuration

Sentinel merges its settings in this order (later ones win):

1. the defaults in [`config.ts`](../packages/server/src/config/config.ts),
2. `../sentinel-private/config.json`, if you have a [private folder](modules.md),
3. `config.local.json` in this repo (it is in `.gitignore`).

Template: [`config.example.json`](../config.example.json). After a change run `bin/sentinel restart`. Objects are
merged; lists and single values are replaced. `~` works in paths.

The texts from the configuration that end up in the window or in speech (names, roles, labels, commands) are shown as
you write them, in either language. The examples below are in Polish, with a translation where it helps.

## The main keys

| Key                        | Default               | What it is                                                                                                                               |
| -------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `language`                 | `pl`                  | the language until another one is chosen in the window: `pl` or `en` ([below](#language))                                                |
| `home`                     | this repo             | the folder the brain works in; the window fills the Notatki (Notes) tab from `<home>/notes/*.md`                                         |
| `homeLabel`                | the folder name       | what the assistant calls that folder                                                                                                     |
| `user`                     | „użytkownik” (“user”) | `{ "name": "Jan", "genitive": "Jana" }`: how the assistant refers to you; `genitive` is the Polish genitive, not needed in English       |
| `agents`                   | none                  | your team (below)                                                                                                                        |
| `projects`                 | none                  | named repos: `{ "app": { "path": "~/code/app", "label": "App" } }`                                                                       |
| `brain`                    | Sonnet / Opus         | the brain's models: `fast` and `deep`, each with `model` and `effort`                                                                    |
| `chrome`                   | off                   | `{ "enabled": true }`: the brain may read pages in your Chrome, signed in as you ([below](#the-browser))                                 |
| `worker`                   | Opus                  | the agents' model: `model` and `effort`                                                                                                  |
| `maxParallel`              | `5`                   | how many agents work at once (1–10); the rest wait in the [queue](queue.md). **Agenci naraz** in the settings overrides it               |
| `queue`                    | guard on              | when the queue holds back another agent: free memory, processor load, the Claude limit ([queue](queue.md#limits-and-the-resource-guard)) |
| `personaExtra`             | empty                 | extra text for the brain's prompt                                                                                                        |
| `voice`, `voices`          | the language's voices | the default voice and the list in the settings                                                                                           |
| `pace`                     | `0.92`                | Piper's speaking pace; lower is faster                                                                                                   |
| `maxSpokenChars`           | `260`                 | after this many characters the voice stops and the rest stays on the screen                                                              |
| `speech`                   | empty                 | recognition and pronunciation fixes (below)                                                                                              |
| `modules`                  | all                   | which [modules](modules.md) to load, and in what order                                                                                   |
| `ui`                       | empty                 | the look of the window (below)                                                                                                           |
| `port`, `speechPort`       | `7770`, `7771`        | the ports of the server and the speech service                                                                                           |
| `allowedOrigins`, `remote` | empty                 | access from a [phone](phone.md)                                                                                                          |
| `push`                     | a neutral address     | `{ "contact": "mailto:…" }`: the contact address push services require with [phone notifications](phone.md#notifications)                |
| `approvals`                | none                  | actions the brain may ask you to approve, e.g. a deployment: [approvals](approvals.md)                                                   |
| `pullRequests`             | on                    | the pull requests tab and its reviews, shown once your `gh` is signed in: [pull requests](pull-requests.md)                              |
| `terminal`                 | off                   | a shell in the window behind Touch ID or a passkey: [terminal](terminal.md)                                                              |
| `briefing`                 | every day at 7:30     | the [morning briefing](#morning-briefing): when it comes and whether it is read aloud                                                    |

## Language

The switch is in the settings (**Język** / **Language**), and it works at once: every open window reloads in the new
language, the brain goes on with the same conversation under English (or Polish) instructions, and speech recognition
fixes, pronunciation, dates and numbers follow. New tasks give the agents their rules in that language too. The choice in
the window wins over `language` in the configuration.

<img src="screenshots/desktop-settings.webp" alt="The settings panel with the brain, microphone, voice, speaker and language switches" width="720" />

What stays as it was written: texts from your configuration, private modules, notes, tasks and the earlier conversation.
Amounts keep their currency (`PLN` instead of `zł`).

**English voices** are Piper models that are free to use, 64 MB each:

| Voice                  | Speaker | Licence       |
| ---------------------- | ------- | ------------- |
| `en_US-john-medium`    | male    | public domain |
| `en_US-joe-medium`     | male    | CC0           |
| `en_US-kristin-medium` | female  | public domain |

Sentinel downloads a voice the first time it is chosen, from
[rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices) on Hugging Face into `models/piper`, and says when it
is ready. Until then, or without a network, replies are only on the screen. To download them ahead:

```bash
.venv/bin/python -m piper.download_voices --download-dir models/piper \
  en_US-john-medium en_US-joe-medium en_US-kristin-medium
```

Every Piper voice, the Polish ones too, has its own licence on its model card in
[rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices); Piper itself (`piper-tts`) is GPL-3.0-or-later and
is installed by `pip`, not shipped with Sentinel ([licences](../README.md#licence)).

Each language remembers its own voice. A voice clone (`vox:<name>`) can speak both. Parakeet recognises both languages
with the same model.

## Agents

```json
{
  "agents": {
    "coder": {
      "name": "Koder",
      "role": "Inżynier aplikacji",
      "short": "kod aplikacji",
      "repo": "~/code/my-app",
      "color": "#7fdcff",
      "worktree": true,
      "instruction": "Poprawki i funkcje w aplikacji. Testy przed oddaniem, bez deployu."
    }
  }
}
```

In English: Koder (“Coder”), “Application engineer”, “application code”, “Fixes and features in the app. Tests before
handing over, no deploys.”

| Field          | What it is                                                               |
| -------------- | ------------------------------------------------------------------------ |
| `name`, `role` | the name and role shown in the window                                    |
| `short`        | a short description the brain uses to pick the right agent               |
| `repo`         | the repo path; instead of it you can give `project`, a key of `projects` |
| `color`        | the colour of the card and of the dot by the planet                      |
| `worktree`     | `true`: every task gets its own git worktree                             |
| `instruction`  | the agent's standing instruction                                         |

Tasks wait in a [queue](queue.md): the brain can plan a whole chain at once (`task_plan`), and every task starts by
itself when the ones it depends on are done and there is a free place.

## The browser

The brain can read pages in your own Chrome through [Claude in Chrome](https://code.claude.com/docs/en/chrome): a page you
are signed in to, a panel, an order. It opens, scrolls, reads and takes screenshots; clicking, typing and scripts are
blocked. It is off by default. **Read [what that means for your accounts](security.md#the-browser-of-the-brain) first.**

While it is on, the [terminal](terminal.md) and [approvals](approvals.md) work **only in the [desktop app](desktop.md)** with
Touch ID, not in a browser or on the phone. An app packed earlier has to be
[packed again](desktop.md#installing-it-on-a-mac).

1. Install the Claude extension in Chrome and sign in with the same claude.ai account as in Claude Code. It takes a
   Claude subscription; an API key is not enough.
2. Put this in `config.json` in the private folder (or in `config.local.json`):

   ```json
   { "chrome": { "enabled": true } }
   ```

3. Run `bin/sentinel restart`. The conversation goes on.

Sentinel then starts the brain with `--chrome`. Only a plain `true` turns it on. Chrome has to be running, otherwise the
brain hears that the extension is not connected. The agents never get the browser. The setting “on by default” in Claude
Code's `/chrome` changes nothing here: it does not apply to `claude -p`, which Sentinel uses.

The browser tools and their instructions add about 12,000 tokens to the context of the brain (Claude Code 2.1.356), so
leave the option off if you do not use it.

## Speech

`speech` fixes words the recognition gets wrong and the way names are pronounced:

```json
{
  "speech": {
    "fixes": [["\\bmaj ?ap\\b", "my-app"]],
    "say": [["my-app", "maj ap"]]
  }
}
```

Here „maj ap” is “my app” spelled the way a Polish voice reads it.

| Key in `speech` | What it is                                              |
| --------------- | ------------------------------------------------------- |
| `fixes`         | “regular expression → text” pairs for recognised speech |
| `say`           | “regular expression → how to pronounce it” pairs        |
| `whisperPrompt` | a vocabulary hint, used only with Whisper               |

These rules are for the language set in `language`. Rules for the other one go into a section with its code:

```json
{ "speech": { "en": { "say": [["GPW", "the Warsaw exchange"]] } } }
```

**Whisper instead of Parakeet:** install it with `.venv/bin/pip install mlx-whisper` and start Sentinel with
`SENTINEL_STT=whisper` set. [On Windows](windows.md#whisper-instead-of-parakeet) the package is another one.

**Voice clone:** install `.venv/bin/pip install mlx-audio`, put a sample in `voices/<name>.wav` (or in `voices/` in the
private folder) and set the voice to `vox:<name>`. It uses the VoxCPM model, locally as well. Clone only the voices of
people who agreed to it.

## The look of the window (`ui`)

The window takes agents, projects and voices from the configuration, and shows module panels only when a module
provides them.

| Key in `ui`     | What it is                                                                                                                        |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `projects`      | order and selection in the Projekty (Projects) tab, e.g. `["app", "notes"]` (all by default); the first opens at start            |
| `commands`      | your own actions in the ⌘K palette: `[{ "label": "Pogoda", "ask": "Jaka jest pogoda?" }]` (“Weather”, “What's the weather like?”) |
| `alerts`        | the description of alerts in the settings, e.g. `"pogoda, kalendarz"` (“weather, calendar”)                                       |
| `voiceLabels`   | voice names in the settings, e.g. `{ "vox:jan": "Jan" }`                                                                          |
| `funnelProject` | the project whose panel shows the funnel from a module                                                                            |
| `habits`        | texts of the Nawyki (Habits) tab: `connectTitle`, `connectHtml`, `errorTitle`                                                     |
| `allocColors`   | colours of the net worth allocation by key, e.g. `{ "akcje": "#a6f0ff" }` (“stocks”)                                              |

A module can supply the same settings through the `ui` hook. For single values the configuration wins; lists are joined.

URL parameters for testing: `?mobile` and `?desktop` force the layout, `?preview` skips the start screen, `?terminal`
also opens the [terminal](terminal.md).

## Using the window

| Key                     | Action                                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------- |
| <kbd>space</kbd> (hold) | you talk; letting go sends it                                                                           |
| <kbd>V</kbd>            | microphone mode: space only → always listening → always listening, but only after “Sentinel” or “Senti” |
| <kbd>⌘K</kbd>           | the palette: commands, handing tasks to agents, asking directly                                         |
| <kbd>Esc</kbd>          | interrupts the reply and closes dialogs                                                                 |
| <kbd>M</kbd>            | mutes or unmutes the voice                                                                              |
| <kbd>H</kbd>            | conversation history                                                                                    |

<img src="screenshots/desktop-palette.webp" alt="The command palette opened with ⌘K" width="720" />

You can also just type. In English say “What's on today?” or “Remind me about the laundry in 20 minutes.” In Polish:

- „Co mam dziś do zrobienia?” (“What do I have to do today?”)
- „Przypomnij mi za 20 minut o praniu.” (“Remind me about the laundry in 20 minutes.”)
- „Zleć Koderowi naprawę logowania.” (“Have Koder fix the login.” Koder, “Coder”, is an agent from the example config.)
- „Co robią agenci?” (“What are the agents doing?”)

## Morning briefing

At a set time the server puts together a short briefing by itself, without the brain and without using tokens:

- a card in the middle of the window with one section from each module that offers one (e.g. net worth, a shop, habits;
  see [modules](modules.md#the-morning-briefing)) and the core's own: tasks due today, today's reminders, pull requests
  waiting for a review and what the agents finished since the last briefing,
- a notification on the phone and on the Mac that names only the sections (“Gotowy: Majątek, Nawyki i Pull requesty.
  Szczegóły w Sentinelu.”, “Ready: Net worth, Habits and Pull requests. Details in Sentinel.”). Amounts, names and the
  lines themselves stay in the window, since the notification shows on a locked screen,
- one sentence read aloud: at once when a window is open and listening, otherwise when you open (wake) the window that
  day. It is read once; the card comes back to the screen if something else took its place.

If the Mac slept through the time, the briefing comes once when it wakes, marked as late, as long as it is within
`catchUpHours` of the time and still the same day. It is given at most once a day: the day is written to
`data/briefing.json` before anything is gathered, so a restart does not repeat it.

The switch, the time, the days and reading aloud are in the window's settings (**Poranny briefing** / **Morning
briefing**); the choice there wins. The configuration gives the defaults:

```json
{
  "briefing": {
    "enabled": true,
    "time": "07:30",
    "days": ["mon", "tue", "wed", "thu", "fri"],
    "timeZone": "Europe/Warsaw",
    "catchUpHours": 5,
    "aloud": true
  }
}
```

| Key in `briefing` | Default       | What it is                                                        |
| ----------------- | ------------- | ----------------------------------------------------------------- |
| `enabled`         | `true`        | on or off until the switch in the window is used                  |
| `time`            | `"07:30"`     | `HH:MM` in `timeZone`                                             |
| `days`            | every day     | `mon`, `tue`, `wed`, `thu`, `fri`, `sat`, `sun`                   |
| `timeZone`        | the Mac's own | an IANA zone, e.g. `Europe/Warsaw`; summer time is followed       |
| `catchUpHours`    | `5`           | how much later a missed briefing still comes; never past midnight |
| `aloud`           | `true`        | read the sentence aloud (only while the voice is on)              |

A time or zone that is not valid falls back to the default, with a warning in the log. The “Briefing” chip and the ⌘K
command still ask the brain for a fuller briefing whenever you want one.

## Claude limits

With a Claude subscription the header (on the phone: the strip under it) shows how much of the 5-hour and the weekly
limit is used and when each renews. A click opens every limit Claude Code reports, e.g. a separate weekly one for a
model. The numbers are Claude Code's own:

- `claude -p "/usage"` every 10 minutes while a window is open, and right after a limit renews. It uses no tokens.
- The rate limit events that come with the replies of the brain and the agents, so the numbers follow the work.

<img src="screenshots/desktop-limits.webp" alt="The Claude limits panel: the 5-hour window, the week and the weekly Opus limit" width="720" />

Sentinel does not read Claude's sign-in data and does not estimate anything: without a reading (an API key instead of
a subscription, or an older Claude Code) there is no meter, and once a limit has renewed its percentage shows as “—”
until the next reading.

## Local data

The conversation, tasks, reminders, settings and logs are in `data/` (another folder: the `SENTINEL_DATA` variable);
each agent's output is in `data/workers/<task>.jsonl`, kept for the latest 60 tasks.
Also kept out of git: `dist/`, `models/`, `voices/`, `.venv/`, `node_modules/`, `bench/` and `config.local.json`.
