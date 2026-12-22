import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, readlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';

import type { ApprovalCode } from '@shared/protocol';

const MAX_OUTPUT_BYTES = 512 * 1024 * 1024;

/** Unlike the helper of the project panel it fails loudly: an error must not look like “no changes”. */
const git = (cwd: string, ...args: string[]) =>
  new Promise<string>((done, reject) =>
    execFile(
      'git',
      ['-C', cwd, '-c', 'core.fsmonitor=false', ...args],
      { timeout: 60_000, maxBuffer: MAX_OUTPUT_BYTES },
      (error, out) => (error ? reject(error) : done(out))
    )
  );

export async function hashFile(path: string): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex');
}

/** A link counts by where it points to, a nested repository by its name. */
async function hashUntracked(path: string): Promise<string> {
  const info = await lstat(path);
  if (info.isSymbolicLink()) return `link ${await readlink(path)}`;
  return info.isFile() ? hashFile(path) : 'other';
}

export interface CodeState {
  code: ApprovalCode;
  /** Changes with every commit, checkout, edit and new file, except for files git ignores. */
  fingerprint: string;
}

/** `null` outside git. */
export async function readCode(dir: string): Promise<CodeState | null> {
  const root = await git(dir, 'rev-parse', '--show-toplevel').then(
    out => out.replace(/\n$/, ''),
    () => null
  );
  if (!root) return null;
  const [head, branch, status, diff, untracked] = await Promise.all([
    git(root, 'log', '-1', '--no-show-signature', '--format=%H%n%s'),
    git(root, 'branch', '--show-current'),
    git(root, 'status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all'),
    git(root, 'diff', '--binary', '--no-ext-diff', '--no-textconv', 'HEAD'),
    git(root, 'ls-files', '--others', '--exclude-standard', '-z'),
  ]);
  const [commit = '', subject = ''] = head.split('\n');
  const hash = createHash('sha256').update([commit, branch, status, diff].join('\0'));
  for (const file of untracked.split('\0').filter(Boolean))
    hash.update(`\0${file}\0${await hashUntracked(join(root, file))}`);
  const changed = status.split('\0').filter(Boolean).length;
  return { code: { branch: branch.trim(), commit, subject, changed }, fingerprint: hash.digest('hex') };
}

export interface Seal {
  code: string | null;
  files: Record<string, string>;
}

/**
 * Hashes of everything the consent is for: the code (unless `inRepo` is off), the plan and the pinned files. Throws when
 * a file is missing.
 */
export async function readSeal(dir: string, files: string[], inRepo = true): Promise<Seal> {
  const [state, ...hashes] = await Promise.all([
    inRepo ? readCode(dir) : null,
    ...files.map(f => hashFile(resolve(dir, f))),
  ]);
  return { code: state?.fingerprint ?? null, files: Object.fromEntries(files.map((f, i) => [f, hashes[i]!])) };
}
