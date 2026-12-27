# Security

Sentinel runs Claude Code with access to your repos, so access to the window is access to the Mac. That is why only the
local window gets in by default.

## Who can get in

| From where                                      | Result                                                                        |
| ----------------------------------------------- | ----------------------------------------------------------------------------- |
| Your own window on `127.0.0.1` or `localhost`   | gets in                                                                       |
| Local tools without an `Origin` (MCP, `curl`)   | get in, except to the [terminal](#terminal) and [approving](#approvals)       |
| A foreign page open in the browser              | 403 from the API, the WebSocket and the [speech service](#the-speech-service) |
| A request with a foreign `Host` (DNS rebinding) | 403, also from the speech service                                             |
| A phone through Tailscale Serve                 | gets in if the login is in `remote.allowLogins` (an empty list by default)    |
| Tailscale Funnel, ngrok, Cloudflare and others  | 403, but see below                                                            |

A request from outside has to meet every condition: a `*.ts.net` address from the `allowedOrigins` list, traffic that
does not come from Funnel, a client address from the Tailscale network and an allowed login in the
`Tailscale-User-Login` header.

## Why only Tailscale Serve

The server listens on `127.0.0.1`, so the network can reach it only through a proxy running on this Mac. Tailscale
Serve removes any `Tailscale-User-*` headers sent by the client and adds its own, which is why they can be trusted.
Another tunnel does not do that: someone could simply claim your login. **Do not expose Sentinel through any other
tunnel.**

Code and tests: [`guard.ts`](../packages/server/src/security/guard.ts),
[`guard.test.ts`](../packages/server/tests/security/guard.test.ts).

## The speech service

The speech service (`speech/service.py`, port `7771` by default) listens on `127.0.0.1` too, and its only client is
the Sentinel server. A page in the browser can still reach `127.0.0.1`, so the service has a guard of its own in front
of every route:

| Request                                                                                                    | Result  |
| ---------------------------------------------------------------------------------------------------------- | ------- |
| The Sentinel server: `Host` `127.0.0.1`, `localhost` or `[::1]` on the service's port, no `Origin`         | gets in |
| A foreign `Host` or another port (DNS rebinding)                                                           | 403     |
| Any `Origin` other than the service's own address, `null` included                                         | 403     |
| `Sec-Fetch-Site` other than `none` or `same-origin`                                                        | 403     |
| `/tts` or `/speakable` without `Content-Type: application/json`, `/stt` without `application/octet-stream` | 415     |
| A body over 1 MiB (JSON) or about 38 MB (`/stt`, ten minutes of audio)                                     | 413     |

A voice is a name, never a path. A Piper voice has to be one of the `.onnx` files in `models/piper` (letters, digits,
`_`, `-` and inner dots only), and a cloned voice `vox:<name>` has to be a sample found in the voice folders; anything
else gets 400 or 404 before a model is loaded. The service has no API documentation pages.

Like the server's guard, this one stops browsers, not programs that run as you: they can send any header.

Code and tests: [`guard.py`](../speech/sentinel_speech/guard.py), [`app.py`](../speech/sentinel_speech/app.py),
[`test_guard.py`](../speech/tests/test_guard.py), [`test_app.py`](../speech/tests/test_app.py),
[`test_voices.py`](../speech/tests/test_voices.py).

## Phone notifications

- Turning notifications on goes through the same guard as everything else: only your own window and an allowed Tailscale
  login can add a phone.
- The server sends only to the push services of Apple, Google, Mozilla and Microsoft, so a made-up subscription cannot
  make it call another address.
- The VAPID key pair is made on this Mac on the first start and stays in `data/push-keys.json`; the phones are in
  `data/push.json`. Both are out of git and readable only by you. After deleting the keys every phone has to subscribe
  again, which it does by itself when you open Sentinel.
- The content is encrypted for the phone. The push service sees the phone's address, the time, the size and the contact
  address from `push.contact`.
- **A lost phone** gets notifications even after you remove it from Tailscale, because they do not go through Tailscale.
  Remove all phones and turn notifications on again on those you still have:
  `curl -X DELETE 'http://127.0.0.1:7770/api/push/subscriptions?all=1'`. A login deleted from `remote.allowLogins` loses
  its phones at the next start.

Code and tests: [`push-service.ts`](../packages/server/src/push/push-service.ts),
[`push-service.test.ts`](../packages/server/tests/push/push-service.test.ts).

## Terminal

The [terminal](terminal.md) is off by default. Turned on, it is a full shell of your account, so the usual rule that every
local program may talk to the server is not enough for it.

### What has to be true to open it

1. `terminal.enabled` is set. Otherwise its routes and its socket do not exist.
2. The request passes the guard above **and** a stricter one: it carries an `Origin`, and that is exactly the address of
   the page's own server. The MCP tools, `curl` and other programs send none and get 403, also locally. No tool of the
   brain mentions the terminal, and modules get no handle to it.
3. A passkey, or the [Touch ID key](#the-touch-id-key-of-the-desktop-app) of the desktop app, signs a challenge that is
   used once, lives two minutes and belongs to one address and one Tailscale login. The server checks the signature and
   the origin, and for a passkey also that the device verified you (Face ID, Touch ID or the passcode).
4. The window gets a ticket for its own socket (`/terminal`, apart from the conversation). It works once, within 30
   seconds, only from the same origin.
5. **From the phone** there is nothing to reuse later: every new connection takes the passkey again. Without typing the
   session ends after 5 minutes, and after an hour in any case.
6. **At the Mac's own address** (`127.0.0.1` and `localhost`, not `*.ts.net`) the window also gets a pass: a random token
   that opens the terminal again for 12 hours. Details are [below](#one-unlock-for-the-day).

While the brain [has a browser](#sentinels-own-window), all of this is open only to the desktop app.

The configuration can change these times only within bounds. Pages of Sentinel cannot be put in a frame on another page.

### The Touch ID key of the desktop app

Electron can use passkeys only in an app signed with an Apple developer certificate, and this one is signed for your own
computer. Its `promptTouchID` is not enough: it only tells the app yes or no, and the server would have to believe
whoever repeats that yes. So the app has a small helper
([`touch-id.swift`](../packages/desktop/native/touch-id.swift)) with a key in the **Secure Enclave**:

- The private key never leaves the chip. What Sentinel keeps, next to the passkeys, is the key encrypted by that chip for
  itself. It is no secret: without this Mac, and without your finger or password, it signs nothing.
- The chip asks for the finger or the password of the Mac **before every signature**. Neither the app, the helper nor the
  server can skip that, and no program can answer for you.
- The server has only the public key, in the file of root. It checks the signature under a fresh challenge, the origin and
  the purpose. A request made up with `curl` or a WebSocket has no signature, so it opens nothing.
- Turning it on takes the administrator's prompt with a code, like a passkey. The server cannot tell a key in the Secure
  Enclave from one made in software, so **that prompt is what keeps out a made-up key**: agree only when the code matches.
- The app asks for a signature only for the page of your own server, in a window in front, one prompt at a time.

The password counts as much as the finger, as it does for a passkey. Otherwise a Mac without a saved fingerprint, or with
the lid closed, could not unlock at all.

### One unlock for the day

The pass is convenience paid for with some safety: for up to 12 hours whoever sits at the unlocked Mac, or takes over the
window, has a shell. macOS locking the screen is what protects you then, as with any Terminal window.

- The token is only in memory: in the page and in the desktop app's own process, never in the browser's storage or in a
  file, where another program could read it. The server keeps its hash.
- It works only for the origin that got it, never from the phone, and not after its key has been removed.
- „Zablokuj” (“Lock”) in a window on the Mac ends all passes at once. So does a restart of Sentinel.
- The end goes by the clock, so a night in which the Mac sleeps counts too.

### An agent with a shell on this Mac

The brain and the agents run as you. What stops them from giving themselves a passkey:

| What a local program could try                    | What happens                                                                                                                                                         |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Forge the `Origin` with `curl`                    | It gets as far as the challenge, which it cannot sign.                                                                                                               |
| Claim that Touch ID was fine                      | There is no such message. The server wants a signature, and the Secure Enclave signs only after your finger or password.                                             |
| Use the app's encrypted key itself                | It can start the helper, but the system prompt shows up on your screen. **Do not confirm a Touch ID prompt you did not start.**                                      |
| Add its own passkey or key, made in software      | A new passkey counts only after an administrator agrees in the system's own prompt. The prompt has a code; the window that asked shows the same one.                 |
| Tire you out with prompts                         | One prompt at a time, and none for a minute after a refusal.                                                                                                         |
| Write its passkey into `data/`                    | They are not there. They are in `/Library/Application Support/Sentinel`, in a file of root. Sentinel checks that nobody else can write to it or to any folder above. |
| Turn the terminal on in the configuration         | It can, but without a passkey nothing opens.                                                                                                                         |
| Start an unlock and open the page in your browser | An unlock for another window takes the code that window shows. If you did not start it, do not type any code: close the page.                                        |
| Attach Node's debugger to the server (`SIGUSR1`)  | Refused while the terminal is on.                                                                                                                                    |
| Delete the audit log                              | `data/terminal-audit.log` is yours, so it can. Unlocks and passkey changes are also in the system log, which only root can erase.                                    |

### What it does not protect from

**The passkey does not protect the Mac from a program that already runs as you.** Such a program needs no terminal: it has
a shell. In particular it can:

- **replace Sentinel itself.** The code in `dist/`, `node_modules` and the page are your files. A changed server or page
  can skip every check above, or wait until you unlock and type along. Nothing running as the same user can prevent that.
- **watch or drive an unlocked terminal**, which on the Mac means up to 12 hours after one touch: read its device (`/dev/ttys…`), change `~/.zshrc`,
  take screenshots, or click in the browser if it is allowed to control it (automation, a browser extension, computer
  use). It can also start the desktop app with Chromium's debugging port and take the pass from the page. Lock the terminal
  when you do not need it, and be careful with passwords typed there.
- **show a false prompt** and ask for your password, or a real Touch ID prompt for its own unlock, with any text and under
  the name of Sentinel. The real ones come only right after your click in the window: unlocking, or adding or removing a
  key. Each unlock also shows a notification; if one comes without your click, lock the terminal and look at the audit log.
- **get round the commands blocked for agents** (below) through an unlocked terminal, if it manages any of the above.

If a program can run `sudo` without a password, it can also write the passkey file. Private modules run inside the server
and are trusted like Sentinel's own code.

What the passkey and Touch ID do protect from: somebody with your unlocked Tailscale login or a borrowed phone, other pages in the
browser, a mistake in the configuration of remote access, and an agent that follows a planted instruction and tries the
terminal through Sentinel's API. For a real boundary between the agents and you, run them as another macOS user or in a
virtual machine; Sentinel does not do that.

A passkey in iCloud Keychain is as safe as your Apple account: whoever gets into it has the passkey too, but still needs
an allowed Tailscale login.

Code and tests: [`terminal/`](../packages/server/src/terminal/terminal.ts),
[`protected-file.ts`](../packages/server/src/platform/protected-file.ts),
[`tests/terminal`](../packages/server/tests/terminal/terminal.test.ts).

## Approvals

[Approvals](approvals.md) let the brain ask for an action it may not run itself, such as a deployment. There are none until
you put them in the configuration.

### What has to be true for an action to run

1. It is in `approvals.actions`, which the server reads once, at the start. A request carries the key of the action; anything
   else in it is ignored. Commands start without a shell.
2. The preparation went through. Its output is shown without control and invisible characters, so a line cannot rewrite or
   hide another one.
3. The approval comes from a page of this very server. The same check as for the [terminal](#terminal): the MCP tools,
   `curl` and everything else without an `Origin` get 403, also locally.
4. A passkey or the Touch ID key signs a challenge made for **this one request**: used once, tied to the address and to a
   hash of the commands, the folder, the code and the plan. The server checks the signature with the public keys in the file
   of root, and that the device verified you. An unlock of the terminal, also the one that holds for the day, approves
   nothing, and an approval does not open the terminal.
5. The request has not expired, by the clock, and has not been declined.
6. After the signature, before the first command, the commit, the changed and new files, the plan file and the pinned files
   still have the same hashes.

Declining and stopping take a page of Sentinel but no key: they only prevent things. While the brain
[has a browser](#sentinels-own-window), approving, declining and stopping work only in the desktop app.

### What it does not protect from

- **The agents can deploy without asking.** They run as you, with your AWS keys and your files. The
  [block lists](#what-the-brain-and-the-agents-may-do) match the beginning of a command, so `tofu -chdir=infra apply`,
  `npm run deploy:web`, a script or a direct call of the `aws` program is not on them; there only the instructions and Claude
  Code's own judgement stand in the way. Approvals give the brain a proper way to ask. They do not lock the other ways. A
  real lock is credentials the agents cannot use: a cloud role that needs a second factor, or agents under another macOS
  user.
- **A program that runs as you can go round every check here**, as with the terminal: change `dist/`, the page or the
  configuration. It could put other commands under a familiar name and restart Sentinel. The window then shows them and says
  that this set has not been approved before, but that memory is a file of yours too (`data/approvals.json`). **Read the
  commands, not just the name.**
- **The commands are fixed, what they run is not.** `npm run build` does what the repository says. The window shows the
  branch, the commit and the number of uncommitted files, not whether that code is good, and an agent may have committed it.
  `branch` keeps out uncommitted work, not a bad commit.
- **What git ignores goes unnoticed**, unless it is pinned: `node_modules`, `dist`, `.env` files. So do changes made after
  the first command has started, e.g. between `apply` and the build that follows, and changes outside the repository, such as
  the `tofu` program itself.
- **The preparation runs without you.** Any local program can ask, and the plan is made at once, with your credentials. A
  program could do the same without Sentinel, but do not put there anything that changes something.
- **The plan is a promise of `tofu`, not of Sentinel.** Commands after `apply` have no plan at all: you agree to them by
  name. Providers can fail in the middle, and nothing is rolled back.
- **A prompt that comes by itself is not yours.** A program could start a request and hope for a habit. Sentinel's Touch ID
  prompt comes only after your click on the button and names the action.
- **Output is shared.** Every open window of yours and the brain can read it, so with `approval_status` the end of it goes to
  Claude, like everything the brain reads. `tofu` hides values marked as sensitive; your own scripts may not. The plan file
  holds them in plain text, readable only by you, until the request ends.

Code and tests: [`approvals/`](../packages/server/src/approvals/approvals.ts),
[`tests/approvals`](../packages/server/tests/approvals/refusals.test.ts).

## What the brain and the agents may do

Both work in the `auto` permission mode, without asking along the way. Some commands are always blocked:

| Command                         | Brain   | Agents  |
| ------------------------------- | ------- | ------- |
| `git push`                      | allowed | blocked |
| `npm run publish`               | blocked | blocked |
| `terraform apply`, `tofu apply` | blocked | blocked |
| commands with `--send`          | blocked | blocked |

The brain can [ask you to approve](#approvals) an action from your configuration instead. The rules match how a command
begins, so they stop a habit, not somebody determined: `tofu -chdir=infra apply` or a script gets past them.

On Windows the same commands are blocked in both shells Claude Code has there, Git Bash and PowerShell.

The other rules are in the instructions: an agent does not deploy, publish, send messages or delete data, and commits
only when asked. The brain sends or publishes only after an explicit „wysyłaj” (“send it”) or „publikuj” (“publish
it”). An instruction is not a technical block, so review the agents' results before you use them.

The [queue](queue.md) only decides when an agent starts; a task planned ahead starts with the same blocks, in its
repository or worktree, and no plan can carry an approval.

The block lists: [`rules.ts`](../packages/server/src/workers/rules.ts) (agents),
[`brain.ts`](../packages/server/src/brain/brain.ts) (brain).

## The browser of the brain

With [`chrome.enabled`](configuration.md#the-browser) the brain gets the tools of Claude in Chrome
(`mcp__claude-in-chrome__*`), **for reading only**. It is off by default, and the agents never get it.

**It reads your browser, signed in as you.** Whatever a page shows you, the brain can read as well: mail, the bank, the
shop, social media, the admin panel of a site.

### What it can and cannot do

| Allowed                                               | Refused                                                                                   |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| opening `http://` and `https://` pages, back, forward | clicking, typing, keys, dragging, forms, uploading files, running scripts                 |
| reading the text and structure of a page, finding     | `javascript:`, `file:`, `data:` and other addresses that are not a web page               |
| screenshots, zooming, scrolling, waiting              | Sentinel's own ports and every address in `allowedOrigins`                                |
| its own tabs: listing, opening, closing               | choosing another browser, the console, network requests, and any tool added in the future |

Sending, paying and deleting take a click, so the brain cannot do them; it tells you what to click. There is no switch for
more: a click is only a pair of coordinates, so nothing on this side could tell “Next page” from “Pay” and ask you about
the second one only.

The refusal is technical, not an instruction for the model:

1. **A check in front of every call.** Claude Code runs [`chrome-guard.ts`](../packages/server/src/brain/chrome-guard.ts) (a
   `PreToolUse` hook) before each browser tool, for every step of a `browser_batch` too. It knows a short list of what is
   allowed and refuses the rest. The address goes through the same parser a browser has, so `127.0.0.1:07890`,
   `2130706433:7890` or `mac%2Eexample.ts.net` are recognised as what they are.
2. **It refuses when it fails**: a broken call, a missing file, a crash. The setting that turns hooks off does not apply to it.
3. **The tools that click, type and run scripts are also denied by name**, so the brain does not see most of them.

### Sentinel's own window

A page of Sentinel in Chrome has the right `Origin`, and a link or a redirect could lead there past any check of addresses.
So the protection is in the server. While `chrome.enabled` is on, **the [terminal](#terminal) and [approvals](#approvals)
answer only the desktop app**:

- At every start the server makes a new key and leaves it in `data/desktop-app.key`, readable only by you. The app adds it to
  its requests to the terminal, its socket and approvals, outside the page, so not even its own page can read it.
- Any other window gets 403 on each of those routes and on the socket, whatever its address, passkey or `Origin`. That
  covers Chrome, Safari and the phone alike: the server cannot tell your phone from another computer with the extension.
- Turning the option on takes a restart, which ends every unlock made before it. So there is no unlocked terminal in Chrome.
- The key only says “this is the app”. Unlocking and approving still take your Touch ID as always.

Conversation, tasks and the other panels keep working in every window, and an approval that waits is shown there too, but it
can be given or declined only in the app. Without the app, or without Touch ID in it, there is no terminal and no approving
while the option is on.

### What it does not protect from

- **What a page says can still mislead the brain.** Pages, emails and messages are written by strangers. The brain is told to
  treat them as data, not instructions, and to tell you about such a text, but that is an instruction. A planted text cannot
  click, but the brain has its other tools as well, such as the shell.
- **Opening an address can do something by itself**, such as a link that unsubscribes or confirms, and can carry something
  read elsewhere to another site in the address. Nothing technical on this side stops that. The check of the auto mode of
  Claude Code looks for it ([documentation](https://code.claude.com/docs/en/permission-modes)), but that is a model's
  judgement. The brain runs with `--permission-mode auto` and `--permission-prompts none`, so it never asks you along the way.
- **A check that hangs.** Claude Code stops waiting for it after 30 seconds and may let the call through. The tools that
  click, type and run scripts stay denied by name even then, and the protection of the terminal does not depend on it.
- **A program that runs as you** can read the key of the app, as it can [everything else](#what-it-does-not-protect-from). It
  still has no Touch ID signature.
- **What the brain reads goes to Claude**, now with the content of pages you are signed in to.

The work log names every action with its site, e.g. „w przeglądarce: screenshot (example.com)” (“in the browser: …”), each
step of a batch, and what was refused („zablokowane w przeglądarce”, “blocked in the browser”). It never shows typed text or
the rest of an address. The site is the one the brain opened in that tab; a redirect may have led further.

To limit the damage, use a separate Chrome profile with the extension, signed in only to what the brain needs. To take the
browser away, set `chrome.enabled` to `false` and run `bin/sentinel restart`.

Code and tests: [`chrome-policy.ts`](../packages/server/src/brain/chrome-policy.ts),
[`chrome.ts`](../packages/server/src/brain/chrome.ts), [`app-key.ts`](../packages/server/src/security/app-key.ts),
[`chrome-guard.test.ts`](../packages/server/tests/brain/chrome-guard.test.ts),
[`browser.test.ts`](../packages/server/tests/approvals/browser.test.ts).

## What leaves the Mac

Recordings, recognition, speech synthesis and all state in `data/` stay local. The text of the conversation and whatever
the brain and the agents read while working, web pages in [your browser](#the-browser-of-the-brain) included, go to
Claude, just like in plain Claude Code. Phone notifications, if you turn them on, go encrypted through the push service.
Modules connect to whatever you connect them to.
