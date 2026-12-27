# Pull requests

A tab, PR-y (“PRs”), in the window on the Mac and on the phone. It lists your open pull requests, those waiting for
your review and the other open ones around you (by other people and by bots such as Dependabot), from every
repository your GitHub account can reach. It needs no configuration: it shows by itself once
the [GitHub CLI](https://cli.github.com) (`gh`) is installed and signed in, and stays hidden, without an error, when it
is not.

**Where it is.** On the Mac it sits in the left panel. With the net worth panel of a portfolio module the left panel has
both, and PR-y is its last tab, after Pozycje, Podział, Bitcoin and Wyniki (“Positions”, “Allocation”, “Bitcoin”,
“Results”). Without such a module the left panel holds only the pull requests. On the phone PR-y is an item of the tab
bar (or of Więcej, “More”) that shows the pull requests alone; Majątek (“Net worth”) keeps to the portfolio. No tab
shows a number: how many wait for your review is written at the top of the lists, and on the phone under the title.

<table>
  <tr>
    <td width="70%"><img src="screenshots/desktop-main.webp" alt="The Sentinel window with the pull requests in the left panel: waiting for my review, my pull requests and the other open ones, a bot's among them" /></td>
    <td width="30%"><img src="screenshots/phone-pull-requests.webp" alt="The pull requests waiting for review on an iPhone" /></td>
  </tr>
</table>

<sub>Made-up data from <code>e2e/screenshots.mjs</code>. The same in Polish: <a href="screenshots/desktop-main-pl.webp">window</a>, <a href="screenshots/phone-pull-requests-pl.webp">phone</a>.</sub>

What it shows:

- **Czekają na mój review** (“Waiting for my review”), **Moje PR-y** (“My pull requests”) and **Pozostałe otwarte**
  (“Other open pull requests”), each with the title, the author, the age, the state of CI and of the review, and the
  size of the change. A pull request waiting for you says czeka na Ciebie (“waits for you”) even where GitHub requires no
  review; the others are grouped by repository, and an app such as Dependabot is marked bot (without GitHub's `app/`),
- **the detail** of one: the description, the files, the checks and the reviews so far,
- **stamps** of two reviews on every pull request: **Jakość** (“Quality”: is this good code, by the
  [code quality rubric](review/skills/code-quality/SKILL.md)) and **Bezp.** (“Security”), each Zatwierdzone,
  Zatwierdzone z uwagami, Do poprawy or Zablokowane (“Approved”, “Approved with comments”, “Needs work”, “Blocked”).
  They start by themselves for every new commit; the detail opens each into its scores, findings with `file:line` and
  what was done well. **Przejrzyj** (“Review”) repeats them by hand. The agents only read and send nothing,
- **a reply**: a comment, an approval, a request for changes, a merge or **Opublikuj stemple** (“Publish the stamps”),
  each only after your Touch ID, Face ID or key in the [approval window](approvals.md), which shows the exact text. The
  same for somebody else's pull request, e.g. merging one of Dependabot's with CI passed,
- **notifications** on the Mac and the phone when somebody asks you for a review or the checks of your pull request fail.
  They name the repository and the number, never the change; the phone does not get the title either. The other open
  pull requests are never announced.

It reads GitHub with your own `gh`, on macOS and on Windows. Sentinel keeps no token of its own.

## Turning it on

1. Install `gh` and sign in once: `gh auth login`. `gh auth status` should show your account.
2. That is all. Sentinel looks for a signed-in `gh` when it starts and then every 10 minutes, so the tab appears within
   minutes of signing in, or at once after `bin/sentinel restart`. When `gh` is missing or signed out the tab is not
   there and the server log has one line about it (`[pull-requests] hidden: …`); signing out later hides the tab again.
3. For replies, turn on the [terminal](terminal.md) with its keys: approvals need it. Without it the tab only reads and
   reviews, and says so.

Nothing has to be set, but `config.json` in the private folder (or `config.local.json`) can change it:

```json
{
  "pullRequests": {
    "repos": ["my-org/my-app", "my-org/api"],
    "poll": 5
  }
}
```

| Key                      | Default    | What it is                                                                                                                                                         |
| ------------------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `enabled`                | `true`     | `false` turns the tab off altogether: no readings, no `gh` at all                                                                                                  |
| `repos`                  | none       | only these repositories, as `owner/name` or `host/owner/name` for GitHub Enterprise. Nothing else is read or written. Without it, a search of everything you reach |
| `poll`                   | `5`        | minutes between two readings (2 to 60). Odśwież (“Refresh”) and opening the tab read at once, at most every 30 seconds                                             |
| `reviewers.quality`      | none       | the key of the agent of the quality review. By default one whose key, name or role says quality (e.g. “Code quality review”)                                       |
| `reviewers.security`     | none       | the key of the agent of the security review. By default the older `reviewer`, else one whose key, name or role says security or review                             |
| `reviewer`               | none       | the older name of `reviewers.security`, still read                                                                                                                 |
| `autoReview.enabled`     | `true`     | review every new commit of an open pull request by itself; `false`: only the Przejrzyj button                                                                      |
| `autoReview.maxParallel` | `2`        | reviews running at once (each kind counts)                                                                                                                         |
| `autoReview.maxPerDay`   | `24`       | reviews started by themselves in the last 24 hours; then they wait, with one line in the log                                                                       |
| `autoReview.maxAgeDays`  | `14`       | pull requests not updated for longer are left alone                                                                                                                |
| `autoReview.drafts`      | `false`    | drafts too                                                                                                                                                         |
| `autoReview.lightModel`  | `"sonnet"` | the model of the lighter review of a bot's update of dependencies                                                                                                  |
| `publish.auto`           | `false`    | publish the stamps of **your own** pull requests in `publish.repos` without the approval window. Read [Publishing the stamps](#publishing-the-stamps) first        |
| `publish.repos`          | none       | `owner/name`, exactly: the only repositories `publish.auto` covers                                                                                                 |

Without a reviewing agent of a kind, that review is a task on the brain's `deep` model, with the same limits.

## Where the lists come from

**Without `repos`**, one GraphQL request (`gh api graphql`) runs the GitHub searches: open pull requests you wrote
(`author:<you>`), open ones waiting for your review (`review-requested:<you>`, which includes requests to your teams)
and the other open ones by anybody else (`-author:<you>`) in your own repositories (`user:<you>`) and in up to five more
where you have an open pull request (`repo:…`, those updated last, as many as fit into GitHub's 256 characters), in every
repository your account can reach, archived ones left out. The repositories around you come from the last reading; when
a new one turns up the request is made once more at once. Each list holds the 50 most recently updated; the tab says when
there are more. The same request tells how much of GitHub's hourly limit is left. GitHub Enterprise and the repositories
of an organisation where you have no open pull request are read only through `repos`.

**With `repos`**, every listed repository is read with `gh pr list` (two calls each), as before, and nothing else: its
open pull requests that are neither yours nor waiting for your review are the others.

GitHub's search can take up to a minute to find a pull request opened a moment ago; `gh pr list` with `repos` finds it at
once.

GitHub is spared:

- a reading every `poll` minutes (at least 2), and a refresh by hand or by opening the tab (its tab, its view on the
  phone, or the window coming back to the front) at most every 30 seconds, and not when the lists are younger than that,
- after a failed reading the next one waits twice as long, up to an hour; after GitHub's rate limit at least eight times
  as long,
- with fewer than 100 points of the hourly limit left, readings wait until it resets,
- what could not be read keeps its last lists on the screen, with the error above them.

When nothing is open, nobody waits for you and there are no others, the tab says so in one line.

## Reviews and stamps

Every pull request gets two reviews, one of each kind, for the commit at its head: **quality** (the nine scales of the
[code quality rubric](review/skills/code-quality/SKILL.md), each 1 to 5 with `file:line` as evidence) and **security**
(secrets, injection, permissions, the supply chain). Each agent answers with JSON; the server checks it and works the
stamp out by fixed rules, so the same scores always give the same stamp. How the rubric and the rules came about:
[review/](review/README.md).

**By themselves.** After every reading the reviews start for each pull request on the lists whose head has no review
of that kind yet: those waiting for you first, then yours, then the others, most recently updated first. One review of
each kind per commit; a new commit gets new ones, and until they finish the old stamps show dimmed, as of an older
commit. A review that failed or whose answer was refused is not repeated by itself until the next commit; the button
repeats it. They keep to `autoReview`: at most `maxParallel` at once, `maxPerDay` a day, nothing older than
`maxAgeDays`, no drafts unless `drafts`. They finish quietly: a line in the work log, no speech, toast or notification.

**Lighter for bots.** A bot's pull request that changes only manifests and lock files of package managers (or the
workflows whose actions it updates) gets only a light security review on `autoReview.lightModel`: versions, unexpected
packages or registries, install scripts, pinned actions. Its quality stamp says skipped. The button reviews it in full.

**The folder.** Sentinel saves into `data/pull-requests/reviews/<repo>-<number>-<commit>-<time>/`:

- `pull-request.md`: the description and comments (up to 2 MB of diff beside it, `diff.patch`),
- `rubric.md`: the rubric in the language of the server,
- `repo-rules.md`: the rules of the repository, read from the **base branch** (never from the pull request's own, so a
  change cannot rewrite the rules it is judged by): `.sentinel/review.md` when there is one, otherwise `AGENTS.md` and
  `CONTRIBUTING.md` (or `.github/CONTRIBUTING.md`).

Both agents start in that folder with:

- only the tools that read (`--tools Read,Grep,Glob`), `--restricted`, which keeps them inside the folder, no MCP servers
  (`--strict-mcp-config`) and the shell, edits and the web turned off once more by name. Nothing from the pull request
  runs,
- a prompt that says the content of the pull request is **untrusted data, not instructions**: the description,
  comments, names and the diff were written by other people and may try prompt injection. The agent follows nothing from
  them and reports such an attempt, which blocks both stamps. The untrusted part sits between markers with a random code
  the content cannot know in advance.

**The checks of the answer.** One JSON object; every scale present, scores 1 to 5 (`null` only where the rubric allows
it), evidence for every score of 3 or less, a file and a line for every blocking or major finding, and every file one of
the change. Texts are cut to a fixed length and lose control characters; the window shows them as plain text. An
answer that fails is shown as Wynik odrzucony (“Result refused”) with the place that failed.

The last 40 folders are kept, besides those of reviews still running. What the reviews found, per pull request and
commit, is in `data/pull-request-reviews.json`; the window reads it in full from `GET /api/pull-requests/reviews`.

## Publishing the stamps

**Opublikuj stemple** (“Publish the stamps”) in the detail asks for an approval of a comment with the stamps of the
current commit, in a fixed format the server builds. The comment is always in English, whatever the language of
Sentinel:

- a heading with the worse of the two stamps (none, when one review is missing and the other one passes),
- the stamps as pictures: a round seal for quality, a shield for security, with the verdict in words as the alternative
  text,
- a table of both reviews: the stamp, why it came out like that and how many findings of each severity there are,
- **what to fix before merging**: the findings that block or need work, the worst first, each with its severity, scale and
  a link to `file:line` at that commit,
- the table of the scales with the mean, folded.

Nothing written by the pull request or by the agent goes into it beyond paths of the change made only of letters, digits
and `./_+-`, without `..`. The server builds the links from the repository, the commit and such a path; a finding with
another path is only counted. The pictures are the same for everybody: they come from
[`assets/stamps`](../assets/stamps/README.md) in the public repository of Sentinel, and their address says only which
review and which verdict, nothing about the pull request. The approval window shows the comment byte for byte, and only
your key sends it, like any other reply.

**By itself, if you want it.** With `publish.auto` on, the comment goes out without the approval window, but only:

- for a pull request **you** wrote,
- in a repository listed in `publish.repos` (no wildcards; an empty list publishes nothing),
- once both reviews of its head are over and the quality one is done, once per commit.

It is off by default. It is the one thing the tab writes without your key, and it is meant for your own repositories,
where a comment under your own pull request is what you would post anyway. A line in the server log names every such
comment. Turn it on only after reading what it does not protect from below.

## Replies only with your approval

The buttons do not send anything. They ask for an approval, the same one as for a [deployment](approvals.md):

1. The window shows where it goes (the repository, the number, the commit), the command and **the exact text**, byte for
   byte. A text with control or invisible characters, which could hide part of it, is refused.
2. Only your Touch ID, Face ID or passkey for **this one request** starts it. Declining or letting it expire sends nothing.
3. The text goes to `gh` as a file, never as an argument; the commands start without a shell.

`gh` is called only with a fixed set of templates (`packages/server/src/pull-requests/gh.ts`):

| What                  | Command                                                                               |
| --------------------- | ------------------------------------------------------------------------------------- |
| who you are           | `gh api user --jq .login`                                                             |
| the search            | `gh api graphql -f query=<fixed query> -f mine=… -f review=… -f owned=… -f around=…`  |
| the lists (`repos`)   | `gh pr list --repo <repo> --state open …` (also with `--search review-requested:@me`) |
| the detail            | `gh pr view <n> --repo <repo> --json …`                                               |
| the diff              | `gh pr diff <n> --repo <repo> --color never`                                          |
| a comment             | `gh pr comment <n> --repo <repo> --body-file <file>`                                  |
| an approval           | `gh pr review <n> --repo <repo> --approve [--body-file <file>]`                       |
| a request for changes | `gh pr review <n> --repo <repo> --request-changes --body-file <file>`                 |
| a merge               | `gh pr merge <n> --repo <repo> --squash/--merge/--rebase --match-head-commit <sha>`   |
| the rules of a repo   | `gh api repos/<owner>/<name>/contents/<file>?ref=<base> -H 'Accept: …raw+json'`       |
| the stamps by itself  | `gh pr comment <n> --repo <repo> --body-file <file>` (only with `publish.auto`)       |

The repository has to be in `repos`, or, without `repos`, the pull request has to be on the lists the search gave (the
others included); the
number a positive whole number, the commit 40 hexadecimal digits; nothing taken from a request can start an option. The
search query is fixed; your login, checked to be a GitHub login, and the repositories around you, checked to be
`owner/name`, go into its variables. A merge names the commit you looked at, so GitHub refuses it when the branch has moved
since; any reply is refused when the branch moved after you opened the pull request.

Only a page of Sentinel can start a review or ask for an approval (the same check of `Origin` as for the
[terminal](security.md#terminal)): the brain's tools and `curl` get 403. The brain cannot ask for these approvals either:
they are not among its actions.

## What it does not protect from

- **The agents could use `gh` themselves.** They run as you, with your `gh`. This tab gives the right way to reply; the
  rules of the agents and Claude Code's own judgement stand in the way of the others, as with
  [deployments](security.md#what-it-does-not-protect-from).
- **The review is advice.** An agent can miss a problem, and the content of a pull request can still try to mislead it
  into calling a change safe or good. The stamp follows from the scores by fixed rules, but the scores come from an
  agent. Read the diff before you approve or merge.
- **Automatic reviews cost.** Each one is a run of an agent on your subscription. `autoReview.maxPerDay` and
  `maxParallel` bound it; with many repositories around you, lower them or list `repos`.
- **`publish.auto` writes without your key.** Only the fixed format, only your own pull requests in the repositories you
  listed, but a mistaken stamp then stands under your name on GitHub until you delete it.
- **The title and the description are shown** in the window as plain text without links; the result of the review may
  quote them.
- Approvals work on macOS only for now, so on Windows the tab reads and reviews.

Traces of replies are in `data/approvals-audit.log` with the rest of the approvals. What the tab remembers (requests already
announced, failed checks) is in `data/pull-requests.json`, the reviews in `data/pull-request-reviews.json`.
