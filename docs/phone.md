# Sentinel on an iPhone

The phone opens the same window as the Mac, in a narrow layout and without the 3D scene. It connects through
[Tailscale](https://tailscale.com), a private network between your devices. Nothing is exposed to the public internet.
The interface and the voice are in the language chosen in the settings here too; a switch reloads every open window.

<table>
  <tr>
    <td width="33%"><img src="screenshots/phone-talk.webp" alt="The conversation on a phone with the Hold and talk button" /></td>
    <td width="33%"><img src="screenshots/phone-tasks.webp" alt="The task list on a phone" /></td>
    <td width="33%"><img src="screenshots/phone-projects.webp" alt="Project status on a phone" /></td>
  </tr>
  <tr>
    <td align="center">Conversation</td>
    <td align="center">Tasks</td>
    <td align="center">Projects</td>
  </tr>
</table>

<sub>All data in the screenshots is made up. The same views in Polish: <a href="screenshots/phone-talk-pl.webp">conversation</a>, <a href="screenshots/phone-tasks-pl.webp">tasks</a>, <a href="screenshots/phone-projects-pl.webp">projects</a>.</sub>

## Before you start

- The Mac has to be on and awake.
- You can talk to Sentinel while the phone's screen is on. iOS suspends audio and the connection in the background; when
  you come back, the window resumes them by itself. For the rest of the time there are
  [notifications](#notifications).
- The spoken reply plays only in the window that asked.

## Step by step

1. **Tailscale on both devices.** Install the app on the Mac and the iPhone and sign in with the same account.
2. **The certificate.** In the [Tailscale admin console](https://login.tailscale.com/admin), on the DNS tab, turn on
   **MagicDNS** and **HTTPS Certificates**. The names of the Mac and the network end up in public certificate logs, so
   pick neutral ones.
3. **Serve on the Mac:**
   ```bash
   tailscale serve --bg http://127.0.0.1:7770
   tailscale serve status        # shows the address https://<mac>.<tailnet>.ts.net
   ```
   To turn it off: `tailscale serve reset`. Never use `tailscale funnel` ([why](security.md)).
4. **Permission in the configuration** (`config.local.json`, or `config.json` in the private folder), then
   `bin/sentinel restart`:
   ```json
   {
     "allowedOrigins": ["https://<mac>.<tailnet>.ts.net"],
     "remote": { "allowLogins": ["your-login@example.com"] }
   }
   ```
   The login is the user name from the Users tab in the Tailscale admin console.
5. **A Mac that does not sleep.** System Settings → Battery → Options → “Prevent automatic sleeping on power adapter
   when the display is off”. Leave the Mac on its charger; you can lock the screen.
6. **iPhone.** Open the address in Safari, tap the planet and allow the microphone. In the Tailscale app turn on “VPN On
   Demand”. Tailscale takes the only VPN slot iOS has.

To talk, hold **Hold and talk** („Trzymaj i mów” in Polish) and let go to send.

## Notifications

The phone can tell you, also when it is locked, that an agent finished a task, a reminder is due or a module raised an
alert. Turn it on once on each phone; you need iOS 16.4 or newer.

1. **Add Sentinel to the Home Screen.** Open the address in Safari → Share → Add to Home Screen. iOS gives notifications
   only to an app opened from there. If you already have a Sentinel icon from an earlier version, remove it and add it
   again: the old one is a plain bookmark.
2. **Turn them on.** Open Sentinel from the new icon → settings (the hexagon) → **Powiadomienia** (“Notifications”) and
   allow them. A test notification comes right away. Tapping the switch again turns them off.

<img src="screenshots/phone-settings.webp" alt="Settings on a phone with the Notifications switch" width="300" />

If you refuse, iOS does not ask again: turn them on in the phone's Settings → Notifications → Sentinel.

What shows on the locked screen is short on purpose:

| Event                  | Notification                                                                       |
| ---------------------- | ---------------------------------------------------------------------------------- |
| An agent ended a task  | the agent, how it ended and the title of the task, without the result              |
| A reminder             | its text                                                                           |
| The morning briefing   | only the names of its sections; the lines stay in the window                       |
| An alert from a module | only its title and “details in Sentinel”: the text may hold amounts and names      |
| A plan to approve      | the name of the [action](approvals.md) and until when it waits; later how it ended |
| A task you stopped     | nothing                                                                            |

Amounts written in digits (`1 200 zł`, `$50`, `30 tys.`) are replaced with “…” everywhere. Amounts written in words are
not recognised.

The notifications go through Apple's push service (Google's on Android), encrypted for your phone, so the service sees
only that something was sent. More in [security](security.md#phone-notifications).

### After an update of Sentinel

The phone keeps the page of an installed app in memory, sometimes for days. When it connects to a server with a newer
window, it reloads by itself, unless you are typing or talking. The version from before notifications cannot do that
yet: close it once in the app switcher (or reload the page in Safari).

## Terminal

A shell of the Mac on the phone, behind Face ID: [how to turn it on](terminal.md). It is off by default.

## When someone else is on your Tailscale network

Limit the Mac's port 443 to your login (admin console → Access controls). `tailscale ip -4` gives the Mac's address.

> [!CAUTION]
> A file like this replaces the default “everyone to everything”. Traffic you don't list, such as SSH to the Mac, will
> be blocked.

```json
{
  "hosts": { "sentinel-mac": "100.x.y.z" },
  "acls": [{ "action": "accept", "src": ["your-login@example.com"], "dst": ["sentinel-mac:443"] }],
  "tests": [{ "src": "your-login@example.com", "accept": ["sentinel-mac:443"] }]
}
```

## When something does not work

| Symptom                                       | What to check                                                                                                                                           |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The page answers 403                          | `bin/sentinel logs` shows the reason, e.g. a `[guard]` line with `remote.allowLogins: <login>` when the login is not on the list; add it if it is yours |
| The page does not open                        | whether the Mac is asleep, whether Tailscale is on on both devices, and what `tailscale serve status` shows                                             |
| „Mikrofon niegotowy” (“Microphone not ready”) | Safari: aA → Website Settings → Microphone                                                                                                              |
| No notifications                              | the switch in the settings; `bin/sentinel logs` with `[push]` lines: 403 means the service refused the key or the contact address (`push.contact`)      |
| Notifications stopped                         | open Sentinel from the icon: it renews the subscription by itself                                                                                       |
| A lost phone                                  | Tailscale admin console: Machines → Remove, then [stop its notifications](security.md#phone-notifications)                                              |

Every entry from outside is logged as `[remote]` and shown in the Praca (Work) tab.
