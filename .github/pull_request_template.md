## What and why

<!-- What changes for the user or in the code, and the reason. Link the issue: "Closes #123". -->

## How it was checked

<!-- The commands you ran, a test instance (node e2e/instance.mjs), the browser tests, screenshots with made-up data. -->

## Type

- [ ] `feat`: something new for the user
- [ ] `fix` or `perf`: a repair, something faster
- [ ] Breaking: somebody has to do something after the update (`!` or a `BREAKING CHANGE:` footer says what)
- [ ] `docs`, `refactor`, `test`, `build`, `ci`, `chore` or `style`: nothing a user notices

## Checklist

- [ ] `npm run check` and `npm run build` pass
- [ ] `npm run test:speech` passes, if `speech/` changed
- [ ] The browser tests pass (`npm run e2e:terminal`, `e2e:approvals`, `e2e:push`, `e2e:desktop`), if their area changed
- [ ] New texts are in the locale files, in Polish and English
- [ ] The guides in `docs/` describe the new behaviour
- [ ] No secrets, private names, paths or data, also in screenshots and logs
- [ ] The guard, the terminal, approvals, notifications or the block lists changed: there is a test, and
      `docs/security.md` is up to date
- [ ] Commits follow [Conventional Commits](https://github.com/chlip1/sentinel/blob/main/CONTRIBUTING.md#commits)
