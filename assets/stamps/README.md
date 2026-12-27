# Review stamps

The pictures in the [review comment](../../docs/pull-requests.md#publishing-the-stamps) Sentinel publishes on GitHub: a
round seal for quality, a shield for security, each with the four verdicts.

|          | Approved                   | Approved with comments                   | Needs work                   | Blocked                   |
| -------- | -------------------------- | ---------------------------------------- | ---------------------------- | ------------------------- |
| Quality  | ![](quality-approved.png)  | ![](quality-approved-with-comments.png)  | ![](quality-needs-work.png)  | ![](quality-blocked.png)  |
| Security | ![](security-approved.png) | ![](security-approved-with-comments.png) | ![](security-needs-work.png) | ![](security-blocked.png) |

- **Never rename or remove a PNG.** Comments that are already published, also in private repositories, load it from
  `https://raw.githubusercontent.com/chlip1/sentinel/main/assets/stamps/<review>-<verdict>.png`.
- The SVG is the source. After a change draw the PNGs again with `node e2e/stamps.mjs` and look at every one. The
  comment uses PNG because e-mail programs do not show SVG.
- One ink has to stand out on the light and the dark background of GitHub; a test checks the contrast. The letters of
  the verdict are cut out, so they take the colour of the page.
- The letters are outlines of [Barlow Condensed](https://github.com/jpt/barlow) (SIL Open Font License 1.1), so a stamp
  looks the same everywhere and loads no font.
