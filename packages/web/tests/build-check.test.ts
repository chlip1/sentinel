import { expect, it } from 'vitest';

import { shouldReload } from '../src/ui/build-check';

it('reloads an out-of-date page once per build, and never in the middle of typing or talking', () => {
  const old = { page: 'a', server: 'b', asked: null, busy: false };
  expect(shouldReload(old)).toBe(true);
  expect(shouldReload({ ...old, asked: 'a' })).toBe(true);
  expect(shouldReload({ ...old, asked: 'b' })).toBe(false);
  expect(shouldReload({ ...old, busy: true })).toBe(false);
  expect(shouldReload({ ...old, server: 'a' })).toBe(false);
  expect(shouldReload({ ...old, server: null })).toBe(false);
  expect(shouldReload({ ...old, server: undefined })).toBe(false);
  expect(shouldReload({ ...old, page: '' })).toBe(false);
});
