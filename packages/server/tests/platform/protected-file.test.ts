import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { replaceAsRoot } from '../../src/platform/macos-terminal';
import { readProtected, whyUnprotected } from '../../src/platform/protected-file';

const FILE = '/Library/Sentinel/keys.json';
const system =
  (changes: Record<string, { uid?: number; mode?: number; link?: boolean }> = {}) =>
  (path: string) => ({
    uid: changes[path]?.uid ?? 0,
    mode: changes[path]?.mode ?? 0o755,
    isFile: () => path === FILE,
    isSymbolicLink: () => !!changes[path]?.link,
  });

describe('a file only root can change', () => {
  it('is safe when it and every folder above it belong to root', () => {
    expect(whyUnprotected(FILE, system())).toBeNull();
  });

  it('is not safe when anything on the way could be replaced', () => {
    expect(whyUnprotected(FILE, system({ [FILE]: { uid: 501 } }))).toMatch(/does not belong to root/);
    expect(whyUnprotected(FILE, system({ [FILE]: { mode: 0o664 } }))).toMatch(/written by others/);
    expect(whyUnprotected(FILE, system({ '/Library/Sentinel': { uid: 501 } }))).toMatch(/does not belong to root/);
    expect(whyUnprotected(FILE, system({ '/Library': { mode: 0o775 } }))).toMatch(/written by others/);
    expect(whyUnprotected(FILE, system({ '/Library/Sentinel': { link: true } }))).toMatch(/link/);
    expect(whyUnprotected('/Library', system())).toMatch(/not a plain file/);
  });

  it('refuses a file this user wrote, also behind a link', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sentinel-keys-'));
    writeFileSync(join(dir, 'keys.json'), '[]');
    symlinkSync(join(dir, 'keys.json'), join(dir, 'link.json'));
    expect(() => readProtected(join(dir, 'keys.json'))).toThrow();
    expect(() => readProtected(join(dir, 'link.json'))).toThrow();
    expect(readProtected(join(dir, 'missing.json'))).toBeNull();
  });
});

it.runIf(process.platform === 'darwin')('writes the content as it is, whatever is in it', () => {
  const file = join(mkdtempSync(join(tmpdir(), "it's $(x) ")), 'new folder', 'keys.json');
  const content = `[{"id": "a'b", "x": "$(touch /tmp/no) \`id\` %s \\\\ \\n"}]\n`;
  execFileSync('/bin/sh', ['-c', replaceAsRoot(file, content)]);
  expect(readFileSync(file, 'utf8')).toBe(content);
  expect(statSync(file).mode & 0o777).toBe(0o644);
});
