# Modules and the private folder

The core works without modules. A module adds its own tool for the brain, an alert or a panel in the window, with no
changes in this repo.

```
../sentinel-private/          # another path: the SENTINEL_PRIVATE variable
  config.json                 # the same format as config.local.json
  modules/*.mjs               # modules, loaded at start
  bin/<command>               # run it with `bin/sentinel <command>`
  voices/<name>.wav           # voice clone samples (optional)
```

## The simplest module

`modules/weather.mjs`:

```js
/** @param {import('../../sentinel/packages/server/src/modules/types').ModuleContext} ctx */
export default function setup(ctx) {
  return {
    name: 'weather',
    persona: ['Pogodę sprawdzasz narzędziem weather.'], // "You check the weather with the weather tool."
    tools: [{ name: 'weather', description: 'Pogoda teraz', method: 'GET', path: '/api/weather', input: {} }], // "Weather now"
    async routes(req, res, { path, send }) {
      if (path !== '/api/weather') return false;
      send(200, { temp: 3 });
      return true;
    },
  };
}
```

After `bin/sentinel restart` you can ask: „Jaka jest pogoda?” (“What's the weather like?”). The brain's prompt is in
Polish, so the sentences a module adds to it are too. The JSDoc comment above `setup` turns on type hints in the editor.

## Hooks

Each one is optional.

| Hook                            | What it is for                                                                    |
| ------------------------------- | --------------------------------------------------------------------------------- |
| `tools`, `routes`               | tools for the brain and the HTTP routes that answer them                          |
| `persona`, `briefing`           | sentences for the prompt and the tools used in the briefing                       |
| `briefingSummary`               | the module's section of the [scheduled morning briefing](#the-morning-briefing)   |
| `describe`                      | descriptions of the tools in the Praca (Work) tab                                 |
| `hello`, `refresh`, `onMessage` | data for the window at start, a refresh on request and messages from the window   |
| `ui`                            | [settings for the look of the window](configuration.md#the-look-of-the-window-ui) |
| `todos`                         | your own task list backend instead of the local one                               |
| `start`, `stop`                 | timers and cleanup                                                                |

`ctx` gives a module, among other things, the configuration, writing to `data/`, sending to the window, the voice and
`raiseAlert` (an entry in the Praca tab, a toast, a macOS notification and a sentence out loud; phones get only the
title, so keep amounts and names out of it). The full contract:
[`packages/server/src/modules/types.ts`](../packages/server/src/modules/types.ts).

## The morning briefing

At the time set in the settings the server puts the briefing together without the brain: one section from each module
that has `briefingSummary`, then its own (tasks due today, today's reminders, pull requests waiting for a review and
what the agents finished overnight). A section is a title and a few short lines:

```js
briefingSummary: async () => ({ title: 'Pogoda', lines: ['3°, deszcz po południu'] }),
```

(“Weather”, “3°, rain in the afternoon”.) Return `null` to leave the section out, e.g. when there is nothing new. The
card shows at most 8 lines per section, each on one line. A section that throws or takes longer than 15 seconds is left
out and the reason goes to the Praca (Work) tab. Only the title reaches the phone and the Mac's notifications, so
amounts, names of clients and the like belong in the lines. Return data the module already has, or read it quickly:
the briefing waits for the slowest section.

When a module has a `todos` backend, the core leaves out its own section of tasks and the module covers them.

## Panels in the window

A field returned by `hello` turns a panel on. The data shapes:
[`shared/protocol/src/panels.ts`](../shared/protocol/src/panels.ts).

| Field       | What appears                                                                  |
| ----------- | ----------------------------------------------------------------------------- |
| `portfolio` | the net worth panel on the left; a Bitcoin tab when the data has `btc.levels` |
| `habits`    | the Nawyki (Habits) tab                                                       |
| `funnel`    | a funnel in the project named by `ui.funnelProject`                           |
| `player`    | a music player in the header                                                  |

### The card of a position

With `cards: { ranges: ['1mo', '1y'] }` in the portfolio data, tapping a position opens a card instead of unfolding the
row. The module answers two routes, both with `?t=<ticker>`:

| Route                               | Answer                                                                                        |
| ----------------------------------- | --------------------------------------------------------------------------------------------- |
| `/api/portfolio/card`               | `PositionCard`: quote, 52-week range, own position, ratios, results, dividends, reports, news |
| `/api/portfolio/chart` (`&range=…`) | `PriceChart`: the points of one range                                                         |

The shapes are in [`position-card.ts`](../shared/protocol/src/position-card.ts). Every section carries its source with
a date, and the window shows both. Leave a figure out rather than estimate it: a section with `data: null` reads „brak
danych” (“no data”), with `failed: true` also that the source could not be read. The window names the figures it knows
by `key` and shows `label` for the rest.

Ready examples with made-up data: [`e2e/fixtures/private/modules/`](../e2e/fixtures/private/modules/).

## Order and errors

By default all `modules/*.mjs` are loaded alphabetically, except files starting with `_`. Set your own order with the
`modules` key in the configuration. A module that fails to load is logged and skipped.

## Your own commands

An executable script `bin/<command>` in the private folder (on Windows `<command>.mjs` or `<command>.ps1`) gets the `SENTINEL_ROOT` and `SENTINEL_URL` variables. It
takes the configuration and writing to `data/` from a stable entry:

```js
import { join } from 'node:path';

const { config, save } = await import(join(process.env.SENTINEL_ROOT, 'dist/server/sdk.js'));
```
