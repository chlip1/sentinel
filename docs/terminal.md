# Terminal in the window

A real shell of your Mac (your login shell, in the folder from `home`) inside the Sentinel window: in the browser, in the
[desktop app](desktop.md) and on the [phone](phone.md). It is **off by default**. On the Mac you unlock it once a day with
Touch ID or the password; on the phone every time with a passkey (Face ID). Read [what it protects from and what it cannot](security.md#terminal) before you
turn it on. It works on macOS only for now.

<img src="screenshots/desktop-terminal.webp" alt="The terminal in the Sentinel window, unlocked for the day, with a git log and passing tests" width="720" />

<sub>Made-up data from <code>e2e/screenshots.mjs</code>.</sub>

## Turning it on

1. Add this to `config.local.json` (or `config.json` in the private folder) and run `bin/sentinel restart`:
   ```json
   { "terminal": { "enabled": true } }
   ```
2. **Touch ID in the desktop app.** Open the terminal in the [app](desktop.md) and choose „Włącz Touch ID” (“Turn on Touch
   ID”). Confirm with your finger or the password of the Mac; then macOS asks for an administrator's password. Agree only
   when the prompt shows the same code as the window. An app packed earlier has to be packed again first.
3. **A passkey for a browser on the Mac**, if you use one. Open `http://localhost:7770/?terminal` in Safari or Chrome and choose „Dodaj klucz dostępu”
   (“Add a passkey”). The browser makes the passkey; then the same prompt with a code shows up.
4. **A passkey for the phone.** On the Mac, not on the phone, open `https://<mac>.<tailnet>.ts.net/?terminal` and do the
   same. Keep the passkey in iCloud Keychain, and it shows up on the iPhone by itself. Or let the browser show a QR code
   and make the passkey directly on the phone.

The browser and the phone need separate passkeys because a passkey belongs to one address. After a change of the Mac's name in Tailscale you need a
new one for the phone.

## Using it

- **Opening:** the icon in the header, „Otwórz terminal” (“Open the terminal”) in the ⌘K palette, or, on the phone,
  settings → terminal.
- **At `127.0.0.1`** passkeys do not work (WebAuthn needs a name, not a number), so the window sends you to `localhost`,
  which is the same Sentinel.
- **In the desktop app** Touch ID unlocks it right there. Without a saved fingerprint, or with the lid closed, the same
  prompt takes the password of the Mac. „Odblokuj w przeglądarce” (“Unlock in the browser”) is the other way, and the only
  one in an app without the Touch ID helper: the app shows a code, a Sentinel page opens in your browser, you type the code
  there and use the passkey.
- **On the Mac one unlock holds for 12 hours**, in the app and at `localhost`, also without typing. Closing the panel keeps
  it unlocked, and the title says until when. „Zablokuj” (“Lock”) ends it at once for every window on the Mac; so do a
  restart of Sentinel and removing the key. Quitting the app, or reloading a page in the browser, takes a new unlock.
- **On the phone** a row above the keyboard has esc, tab, ctrl, the arrows (hold to repeat), ^C and, after scrolling,
  symbols and paste. Ctrl applies to the next key.
- **On the phone** it locks after closing the panel, „Zablokuj” (“Lock”), 5 minutes without typing, an hour since the last
  passkey, or a lost connection. The same goes for the `*.ts.net` address opened on the Mac.
- **A closed or locked terminal:** the shell and the programs in it keep running for another 30 minutes and are back after
  the next opening, on any of your devices. `exit` ends the shell.
- **One window at a time:** opening the terminal elsewhere closes it here.
- A restart of Sentinel ends the shell, also when you start it from this terminal.

| Key in `terminal` | Default | Bounds | What it is                                                              |
| ----------------- | ------- | ------ | ----------------------------------------------------------------------- |
| `enabled`         | `false` |        | turns the terminal on                                                   |
| `localHours`      | `12`    | 1–24   | on the Mac: how long one unlock holds                                   |
| `idleMinutes`     | `5`     | 1–30   | on the phone: locks after this long without typing                      |
| `maxMinutes`      | `60`    | 1–240  | on the phone: the longest time on one use of the passkey                |
| `keepMinutes`     | `30`    | 0–720  | how long a closed or locked shell keeps running before Sentinel ends it |

## Passkeys and the audit log

The list of passkeys, with the Touch ID key of the app, is under the unlock button, only on the Mac. Removing one asks for the administrator's password too,
and ends the session opened with it. By hand:

```bash
sudo rm "/Library/Application Support/Sentinel/terminal-passkeys.json"   # forgets all of them
```

**A lost phone:** remove its passkey here and the phone in the Tailscale console. If the passkey is in iCloud Keychain,
also remove the phone from your Apple account.

Every unlock, opened and ended session, change of passkeys and refused request is in `data/terminal-audit.log`: when,
from where and with which passkey, never what was typed. The important ones are also in the system log, which survives
the deletion of the file:

```bash
/usr/bin/log show --last 7d --predicate 'process == "logger" AND eventMessage CONTAINS "\"event\""'
```

The Mac shows a notification after each unlock. Adding or removing a passkey also notifies the phones that
have [notifications](phone.md#notifications) on.

## When something does not work

| Symptom                                          | What to check                                                                                                                                                            |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| “… only in the Sentinel desktop app”             | `chrome.enabled` is on: the brain [has a browser](security.md#sentinels-own-window), so browsers and the phone are refused; an app packed earlier has to be packed again |
| No icon                                          | `terminal.enabled`, a restart, and `[terminal]` lines in `bin/sentinel logs`                                                                                             |
| “… does not belong to root”, “… can be written…” | somebody changed the permissions of the passkey file or a folder above it; Sentinel trusts none of the passkeys until fixed                                              |
| The phone says the passkey is added on the Mac   | step 4 above was done at `localhost`, or iCloud Keychain has not synced yet                                                                                              |
| No Touch ID in the app                           | pack it again ([desktop app](desktop.md#installing-it-on-a-mac)); the packing says when the command line tools are missing                                               |
| “Touch ID did not work”                          | after a reset of the Mac or a restore to another one: remove the app's key from the list and turn Touch ID on again                                                      |
| “The shell did not start”                        | `bin/sentinel logs`; after a change of the Node version run `npm install`                                                                                                |
