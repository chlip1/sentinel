# Releases and CI

## Versions

Sentinel has one version, in the root `package.json`, following [Semantic Versioning](https://semver.org). The inner
packages are private and have none. The desktop app and the MCP server get the same number.

A release is a tag `vX.Y.Z`, a GitHub release and an entry in `CHANGELOG.md`. It is a marker in the history and nothing
more: Sentinel runs from a checkout, so nothing is built, deployed or published, and there is no app to download. A
packed desktop app remembers the folder it was made in and is signed for one computer only.

## Making a release

1. [`release-please.yml`](../.github/workflows/release-please.yml) reads the commits on `main` after every push and keeps
   one open pull request, `chore(release): vX.Y.Z`. `feat` raises the minor version, `fix` and `perf` the patch, a
   breaking change the major.
2. Read the changelog in it. A wrong entry comes from a commit message. To correct it, edit `CHANGELOG.md` on that branch
   and the description of the pull request (the text of the GitHub release) right before merging: the next push to
   `main` writes both anew.
3. Merge it when you want the release. That creates the tag and the GitHub release.

`CHANGELOG.md` is written by release-please: the first release pull request adds it, as **1.0.0** with everything up to
that day. To force a version, add the footer `Release-As: 2.0.0` to a commit.

## CI

[`ci.yml`](../.github/workflows/ci.yml) runs on pull requests that are not drafts and on `main`.

| Job     | Runs on | When                                                                                                           | What                                                                            |
| ------- | ------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `check` | Linux   | always                                                                                                         | commit messages, typecheck, lint, format, TypeScript tests, build, speech tests |
| `macos` | macOS   | a pull request that touches the desktop app's native parts, the platform adapters or the zsh commands; by hand | system tests, the Touch ID helper, packing the desktop app                      |

A macOS minute counts as ten in a private repository, hence the condition. By hand: Actions → CI → Run workflow →
“Also run the macOS job”. The browser tests (`npm run e2e:*`), the models and Windows are not in CI: run the
[browser tests](architecture.md#tests) yourself after a change of the terminal, approvals, notifications or the desktop app.

[Dependabot](../.github/dependabot.yml) opens grouped pull requests once a month; security updates come at once.

## GitHub settings

Set by the owner once; nothing in the repository can do it.

1. **A token for the release pull request.** Settings → Developer settings of your account → Fine-grained tokens: only
   this repository, Contents, Issues and Pull requests read and write. Save it in the repository under Settings →
   Secrets and variables → Actions as `RELEASE_PLEASE_TOKEN`. Without it, turn on Settings → Actions → General → “Allow
   GitHub Actions to create and approve pull requests”; the release pull request then gets no CI until you close and
   reopen it.
2. **Merging.** Settings → General → Pull Requests: only “Allow rebase merging”, so every checked commit message lands on
   `main` as it is. Also “Automatically delete head branches”.
3. **Protection of `main`.** Settings → Rules → Rulesets: require a pull request and the status checks `check` and
   `macos`, block force pushes and deletion. A skipped `macos` counts as passed. No required approvals: nobody can approve
   their own pull request. In a private repository this needs a paid plan.
4. **Security.** Settings → Advanced Security: Dependabot alerts and security updates. Private vulnerability reporting
   and free secret scanning come only with a public repository: turn them on as soon as it is public
   ([below](#making-the-repository-public)).
5. **Actions.** Settings → Actions → General: keep read-only workflow permissions. A spending limit is in your account's
   billing settings.

## Making the repository public

`SECURITY.md` sends reports to GitHub's private vulnerability reporting, which a private repository does not have. So the
switch and the security settings belong together, in this order:

**Before**

1. The history carries no private e-mail address and no secret:
   `git log --all --format='%an <%ae>%n%cn <%ce>' | sort -u` shows only `noreply` addresses and bots.
2. `SECURITY.md` has a working e-mail address in place of the placeholder (search for `TODO(owner)`), or the line is
   removed.
3. Every pull request, branch and Actions log is one you are happy to publish: they become public with the code.

**The switch:** Settings → General → Danger Zone → Change repository visibility → Public.

**Right after**

1. Settings → Advanced Security → **Private vulnerability reporting**: Enable.
2. Settings → Advanced Security → **Secret scanning**: Enable, and under it **Push protection**: Enable.
3. Settings → Advanced Security: **Dependabot alerts** and **Dependabot security updates** stay on.
4. Settings → Actions → General → Approval for running fork pull request workflows from contributors: **Require
   approval for all external contributors**.
5. Settings → General → Features: turn off **Wikis** and **Projects** if they are unused.
6. Check it from outside: the Security tab shows the policy and a **Report a vulnerability** button, and
   `gh api repos/chlip1/sentinel/private-vulnerability-reporting` answers `{"enabled":true}`.

## Known audit finding

`npm audit` reports `plist` (GHSA-rwwr-mcmf-whxp), a crash on a crafted binary property list. It comes with
`@electron/packager`, a development tool that reads only the property lists of the Electron it has downloaded, and is not
part of the running Sentinel: `npm audit --omit=dev` is clean. The fix is in `plist` 5, which dropped the default export the
packager imports, so forcing it breaks `npm run desktop:pack`. It goes away with a new `@electron/packager`.
