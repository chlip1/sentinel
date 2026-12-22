/** Conventional Commits: release-please reads the version and the changelog from them (docs/releasing.md). */
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'subject-case': [0],
    'body-max-line-length': [0],
    'footer-max-line-length': [0],
  },
};
