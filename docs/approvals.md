# Actions that wait for your approval

The brain and the agents may not deploy: `tofu apply`, `terraform apply` and `npm run publish` are [blocked](security.md#what-the-brain-and-the-agents-may-do)
for them. Instead the brain can **ask**. You say „wdróż sklep” (“deploy the shop”), the brain names an action from your
configuration, and Sentinel:

1. runs the preparation you wrote down, e.g. `tofu plan` saved to a file,
2. shows a window in the browser, the desktop app and the phone, and sends a [notification](phone.md#notifications): the
   exact commands, the folder, the commit and the plan,
3. waits for **Touch ID, Face ID or the password of the device**, up to 15 minutes,
4. runs the remaining commands one after another, with their output live in the window.

The brain passes only the key of the action. It cannot add a command, an argument or a folder, and it cannot approve. The
[pull requests](pull-requests.md) tab asks for approvals of its own: only from a Sentinel window, built from fixed templates
of `gh`, with the exact text you typed shown in the window.
Read [what this protects from and what it cannot](security.md#approvals) before you rely on it. It works on macOS only for
now.

<table>
  <tr>
    <td width="70%"><img src="screenshots/desktop-approval.webp" alt="A request to approve a deployment with the folder, the commit, the commands and the OpenTofu plan" /></td>
    <td width="30%"><img src="screenshots/phone-approval.webp" alt="The same request on a phone, with the Approve and run button" /></td>
  </tr>
</table>

<sub>Made-up data from <code>e2e/screenshots.mjs</code>, with a stand-in for <code>tofu</code>.</sub>

## Turning it on

1. Set up the [terminal](terminal.md) with its keys: Touch ID in the app, a passkey for the browser and one for the phone.
   Approvals use the same keys and do not exist without the terminal.
2. Add the actions to `config.json` in the private folder (or to `config.local.json`) and run `bin/sentinel restart`:

   ```json
   {
     "approvals": {
       "actions": {
         "shop": {
           "name": "Shop: deployment",
           "dir": "~/code/shop",
           "branch": "main",
           "prepare": [
             ["npm", "run", "build:api"],
             ["tofu", "-chdir=infra", "plan", "-input=false", "-no-color", "-out={plan}"]
           ],
           "run": [
             ["tofu", "-chdir=infra", "apply", "-input=false", "-no-color", "{plan}"],
             ["npm", "run", "deploy:web"]
           ],
           "pinned": ["infra/api.zip"]
         }
       }
     }
   }
   ```

3. A desktop app packed earlier has to be [packed again](desktop.md#installing-it-on-a-mac). Until then it sends you to the
   browser.

While the brain [has a browser](security.md#sentinels-own-window) (`chrome.enabled`), approvals can be given only in the
desktop app.

| Key           | What it is                                                                                                                                          |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `waitMinutes` | next to `actions`: how long a ready plan waits (15; from 1 to 60)                                                                                   |
| `name`        | what the window, the notification and the Touch ID prompt say                                                                                       |
| `dir`         | the folder the commands run in                                                                                                                      |
| `branch`      | optional: only on this branch and with nothing uncommitted                                                                                          |
| `prepare`     | runs **at once, without approval**, whenever anybody asks. Put here only what changes nothing outside the folder                                    |
| `run`         | runs after the approval, in this order; the first failed command ends it                                                                            |
| `pinned`      | files git does not track that must stay as they were when the plan was made, e.g. an archive the plan uploads. The plan itself is always among them |

A command is a list: the program and its arguments, started without a shell, so `&&`, `$HOME` and `*` mean nothing.
`{plan}` stands for a file of this one request. Nothing can ask questions along the way, as there is no keyboard. An
action with a mistake is left out, and `bin/sentinel logs` says why (`[approvals]`).

## Using it

- **Closing the window** decides nothing. A strip under the header brings it back.
- **“This set of commands has not been approved before”** shows up for the first time and after every change of the
  action in the configuration. If you did not change it, decline.
- **Declining** takes no key. The next request is possible after a minute.
- **Stopping** a running action sends `^C` once. `tofu` finishes what it is doing and saves its state, so it may take a while.
- One request at a time.
- **A restart of Sentinel** forgets a waiting request. A running command goes on to its end, but the ones after it do not
  start, and Sentinel tells you so. Check the state yourself before asking again.

Sentinel refuses to run an approved plan when a commit, a tracked or new file, the plan or a pinned file has changed since
the plan was made. Ask again for a fresh one.

## Traces

`data/approvals-audit.log` has every request, plan, approval (from where and with which key), command with its exit code and
refused call. Approvals and results are also in the system log. The output of the last 20 requests is in
`data/approvals/<id>/output.log`; the plan file, which may hold secrets, is deleted when the request ends.

```bash
/usr/bin/log show --last 7d --predicate 'process == "logger" AND eventMessage CONTAINS "\"approved\""'
```
