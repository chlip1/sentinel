# Security policy

Sentinel runs Claude Code with your files and your credentials, so a flaw in it can be a flaw in your Mac. Reports are
taken seriously and handled privately. This page says how to report one, what counts and what does not. The full
reasoning, with the code and tests behind each rule, is in the [security guide](docs/security.md).

- [Supported versions](#supported-versions)
- [Reporting a vulnerability](#reporting-a-vulnerability)
- [What happens next](#what-happens-next)
- [Threat model in brief](#threat-model-in-brief)
- [In scope](#in-scope)
- [Out of scope](#out-of-scope)
- [Known risks](#known-risks)
- [If a secret gets into the repository](#if-a-secret-gets-into-the-repository)

## Supported versions

| Version                                                           | Fixes |
| ----------------------------------------------------------------- | ----- |
| `main`                                                            | ✅    |
| the [newest release](https://github.com/chlip1/sentinel/releases) | ✅    |
| anything older                                                    | ❌    |

Sentinel runs from a checkout, so a fix reaches you with `git pull` and `bin/sentinel restart`.

## Reporting a vulnerability

**Do not open an issue, a discussion or a pull request with the details.**

1. **GitHub private vulnerability reporting (preferred).** Use **Security → Report a vulnerability** on the
   [repository page](https://github.com/chlip1/sentinel/security), or go straight to
   [the form](https://github.com/chlip1/sentinel/security/advisories/new). It opens a private advisory that only you and
   the maintainer see, and the fix can be prepared there.
2. **E-mail.** If you cannot use GitHub, write to the security address:
   <!-- TODO(owner): put a dedicated security alias here (not a personal inbox) before the repository goes public, and
   remove this comment. Until then the line below stays a placeholder. -->
   _the address is added before the repository becomes public_. Send only a short description; the details follow in a
   private advisory the maintainer opens for you.
3. **Nothing else works?** Open an issue that asks [@chlip1](https://github.com/chlip1) for a private channel, without
   any details of the problem.

Please include:

- the version (a release, or the output of `git rev-parse --short HEAD`) and your system,
- the steps to reproduce it, ideally on a [test instance](CONTRIBUTING.md#a-test-instance),
- what an attacker needs to start with, and what they gain.

Leave out real tokens, conversations and files from `data/`, `config.local.json` or your private folder. Made-up data
shows the problem just as well.

## What happens next

1. You get an acknowledgement, and then either a confirmation or an explanation of why it is not a vulnerability.
2. A confirmed problem is fixed on a private branch, with a test that fails before the fix.
3. The fix lands on `main` and in a release, and the advisory is published with the affected versions.
4. You are credited in the advisory, unless you prefer not to be.

Please give the fix time to land before you publish anything yourself. Sentinel is maintained by one person, so there is
no fixed response time; if you hear nothing for two weeks, send a reminder through the same channel.

## Threat model in brief

**What is protected:** your Mac. Whoever can use the Sentinel window can make Claude Code act as you, so the window,
the API, the terminal and approvals are guarded as the Mac itself. The local speech service has a guard of its own
against other pages and DNS rebinding, and takes only voice names, never paths.

**Who it defends against:**

- other web pages open in your browser, and DNS rebinding,
- anybody on a network, including through tunnels other than Tailscale Serve,
- somebody with your unlocked Tailscale login or a borrowed phone, at the terminal and at approvals,
- an agent that follows a planted instruction and tries the terminal or an approval through Sentinel's API,
- a mistake in the configuration of remote access.

**The trust boundary is your macOS user.** Everything that runs as you, including the brain, the agents and private
modules, is on the trusted side. Sentinel does not isolate the agents from you; run them as another user or in a
virtual machine for that.

## In scope

- a way past the guard: another page, another host, a tunnel, a forged Tailscale login, a request without the right
  `Origin`,
- a way past the speech service's guard, or a voice name that loads a file from outside `models/piper` or the voice
  folders,
- opening the terminal, or running an approved action, without a fresh passkey or Touch ID signature,
- running a command, an argument or a folder that is not in the approved action,
- a command on the agents' block list that still runs in its plain form,
- notifications reaching an address that is not a known push service, or showing what they are meant to hide,
- the desktop app letting a page other than your own server use the microphone, the terminal or Node,
- private data in the repository, in a release, in a screenshot or in a log.

## Out of scope

These are known limits, documented in the [security guide](docs/security.md), not vulnerabilities:

- **A program that already runs as you.** It can change `dist/`, the page or the configuration, read the files in
  `data/`, show a false prompt or wait until you unlock the terminal. It needs no flaw in Sentinel for that.
- **Agents doing harm with your own credentials** through commands that are not on the block lists, such as
  `tofu -chdir=infra apply`, a script or a direct call of a cloud CLI. The block lists stop a habit, not a determined
  program.
- **Exposing Sentinel** through ngrok, Cloudflare Tunnel, Tailscale Funnel or any proxy other than Tailscale Serve,
  against the documentation.
- **Private modules.** They run inside the server and are trusted like Sentinel's own code.
- **Confirming a Touch ID, Face ID or administrator prompt you did not start.**
- **Denial of service** by a local program, and anything that needs physical access to an unlocked Mac.
- **Flaws in dependencies** without a path to exploit them through Sentinel: report those upstream. The one known
  `npm audit` finding is explained in [releases and CI](docs/releasing.md#known-audit-finding).
- Windows, which has no terminal and no approvals and has not been run on a real computer yet.

## Known risks

Before you rely on Sentinel, know that:

- **The agents work without asking.** They run in Claude Code's `auto` permission mode, as you, with your files and
  credentials. Review their results before you use them.
- **The text of the conversation goes to Claude**, together with whatever the brain and the agents read while working.
  Recordings, recognition and speech synthesis stay on the Mac.
- **One unlock of the terminal holds for up to 12 hours on the Mac.** Whoever sits at the unlocked Mac in that time has
  a shell, as with any Terminal window. Lock it when you do not need it.
- **An approval approves commands, not code.** `npm run build` does what the repository says at that commit, and an
  agent may have written that commit. Read the commands and the plan, not just the name.
- **A lost phone keeps getting notifications** until you remove it from Sentinel, because they do not go through
  Tailscale ([how](docs/security.md#phone-notifications)).

## If a secret gets into the repository

Revoke it first: removing the commit does not help, because it stays in clones, forks and caches. Then remove it from
the files, check the logs of whatever it opened, and tell the maintainer privately as above.
