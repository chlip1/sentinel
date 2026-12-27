# Desktop app

An optional shell around the same window: an icon in the menu bar, a shortcut that works in any app, and no browser.
The server stays a separate process, so the app, the browser and the [phone](phone.md) can be used side by side.

```bash
npm run desktop        # run it from the repo
npm run desktop:pack   # pack it into packages/desktop/release (nothing is installed)
```

The first run downloads Electron (about 250 MB unpacked).

## Installing it on a Mac

1. In the checkout you use every day (not in a git worktree), run `npm install` and `npm run desktop:pack`. The last
   line says which Sentinel folder the app will use.
2. Drag `packages/desktop/release/Sentinel-darwin-arm64/Sentinel.app` to Applications in the Finder, or:

   ```bash
   ditto packages/desktop/release/Sentinel-darwin-arm64/Sentinel.app /Applications/Sentinel.app
   ```

3. Open it. A running Sentinel is used as it is; otherwise the app builds and starts one, which takes a moment the first
   time. Agree to the microphone when macOS asks.
4. If you want it to start with the system, turn that on in the icon's menu.

The app is only the shell: the window and the server come from the Sentinel folder, so after a usual update there is
nothing to reinstall. Pack it again after a change in `packages/desktop` or after moving that folder: quit the app from
the icon's menu, delete the old `Sentinel.app` and copy the new one.

Once it is in `/Applications` or `~/Applications`, `bin/sentinel` opens the app instead of Chrome, but only for the
Sentinel folder it was packed from: a test instance or another checkout still opens in the browser. To get the browser
anyway, run `bin/sentinel --browser` (also `start --browser` and `restart --browser`) or set `SENTINEL_WINDOW=browser`.

To remove it, turn off starting with the system, quit the app, and delete `Sentinel.app` and
`~/Library/Application Support/Sentinel`. Your conversations and settings stay in the Sentinel folder.

## What it does

- **The server:** the app connects to a running Sentinel. When none runs, it builds and starts one the way
  `bin/sentinel` does, with the log in `data/sentinel.log`. It never stops or restarts a server: quitting the app
  leaves it running, and `bin/sentinel stop` ends it.
- **The window:** closing it hides it. „Zakończ aplikację” (“Quit the app”) in the icon's menu ends the app.
- **Push-to-talk anywhere:** <kbd>Control</kbd>+<kbd>Shift</kbd>+<kbd>Space</kbd> starts talking, and the same
  shortcut again sends. The icon has a red dot while it listens. A recording left on for two minutes is dropped, not
  sent. The first press after the start also wakes the window up.
- **Another shortcut:** choose it in the icon's menu, or write any
  [Electron accelerator](https://www.electronjs.org/docs/latest/api/accelerator) as `shortcut` into
  `~/Library/Application Support/Sentinel/settings.json` (on Windows: `%APPDATA%\Sentinel\settings.json`).
- **The language:** the menus and messages are in Sentinel's language: the one chosen in the window, or `language` from
  the [configuration](configuration.md#language). They change at once when it is switched, also from the phone. Only the
  reason in the microphone prompt stays in the language Sentinel had when the app was packed, because macOS reads it
  from the app's `Info.plist`.
- **The [terminal](terminal.md)**, if you turn it on: Touch ID, or the password of the Mac, unlocks it in the app for 12
  hours. This needs an app packed with the Xcode command line tools installed (`xcode-select --install`); one packed
  without them, or before the app learned Touch ID, unlocks in the browser instead.
- **Starting with the system:** off by default; the switch is in the icon's menu and works only in the packed app. The
  window then stays hidden until you open it.

The shortcut toggles instead of being held because Electron reports only the press. Holding would need a native
keyboard hook and the macOS Accessibility permission, which lets an app read every key you press.

`SENTINEL_ROOT` points the app at another Sentinel folder.

## Security

- The page runs with `contextIsolation` and `sandbox`, without Node. The only thing added to it is `sentinelDesktop`:
  two functions for talking and a few for the terminal ([`desktop.ts`](../shared/protocol/src/desktop.ts)). They answer
  only the page of your own server, and Touch ID only while the window is in front.
- Only the address of your own server may use the microphone and copy to the clipboard. The camera, notifications and
  everything else are refused, also to that address.
- The window cannot leave that address; web links open in the browser.
- The app shows the server a key from `data/` with its requests to the terminal and approvals. While the brain
  [has a browser](security.md#sentinels-own-window), the server lets nobody else in there.
- The packed app has the switches that turn Electron into plain Node off. It is signed ad hoc, for your own computer:
  macOS asks for the microphone again after each packing, and another Mac would refuse to open it.

## Development

`packages/desktop/src`: `main.ts` wires everything, `security.ts` holds the rules (pure, tested) and `harden.ts` applies
them, `terminal.ts` and `native/touch-id.swift` have the [Touch ID key](security.md#terminal), `server/` finds and starts the server, `platform/` has what depends on the [system](platforms.md).
`npm run icons -w @sentinel/desktop` renders the icons from the logo.

Before the server answers, the language comes from `scripts/language.mjs` in the Sentinel folder; then the preload script
reports the `<html lang>` of every page of the server. Code here reads `desktopText` when it needs it.

`npm run build && npm run e2e:desktop` checks the app against a test instance on port 7930 with a stand-in microphone.
