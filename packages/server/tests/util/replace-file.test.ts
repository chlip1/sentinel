import { expect, it, vi } from 'vitest';

import { replaceFile } from '../../src/util/replace-file';

const failing = (code: string) => () => {
  throw Object.assign(new Error(code), { code });
};

it('tries again while another program holds the file', () => {
  const rename = vi.fn().mockImplementationOnce(failing('EPERM')).mockImplementationOnce(failing('EBUSY'));
  replaceFile('a', 'b', rename);
  expect(rename).toHaveBeenCalledTimes(3);
  expect(rename).toHaveBeenLastCalledWith('a', 'b');
});

it('gives up at once on other errors', () => {
  const rename = vi.fn(failing('ENOENT'));
  expect(() => replaceFile('a', 'b', rename)).toThrow('ENOENT');
  expect(rename).toHaveBeenCalledOnce();
});
