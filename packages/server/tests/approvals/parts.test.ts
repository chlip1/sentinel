import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { readActions, shown } from '../../src/approvals/actions';
import { plain } from '../../src/approvals/command';
import { readCode, readSeal } from '../../src/approvals/seal';

const ESC = '\x1b';

describe('readActions', () => {
  const read = (action: object, key = 'deploy') => {
    const problems: string[] = [];
    const actions = readActions({ actions: { [key]: action as any } }, p => problems.push(p));
    return { action: actions.get(key), problems };
  };
  const good = { name: 'App', dir: '/srv/app', prepare: [['tofu', 'plan', '-out={plan}']], run: [['tofu', '{plan}']] };

  it('takes a complete action', () => {
    expect(read(good)).toMatchObject({ action: { key: 'deploy', branch: null, pinned: [] }, problems: [] });
  });

  it('leaves out anything it cannot run exactly as written', () => {
    for (const bad of [
      { ...good, name: '' },
      { ...good, dir: 'app' },
      { ...good, run: [] },
      { ...good, run: ['tofu apply'] },
      { ...good, run: [['tofu', 5]] },
      { ...good, run: [['echo', 'a\nb']] },
      { ...good, run: [['echo', '\u202egnp']] },
      { ...good, prepare: [['tofu', 'plan']] },
      { ...good, pinned: 'api.zip' },
    ])
      expect(read(bad)).toMatchObject({ action: undefined, problems: [expect.stringContaining('deploy')] });
    expect(read(good, 'a b').action).toBeUndefined();
    expect(readActions({ actions: { x: null as any } }, () => {}).size).toBe(0);
  });
});

it('shows a command so that one argument cannot pass for two', () => {
  expect(shown(['npm', 'run', 'deploy:web'])).toBe('npm run deploy:web');
  expect(shown(['sh', '-c', "echo 'a' ; b", ''])).toBe(`sh -c 'echo '\\''a'\\'' ; b' ''`);
});

it('leaves nothing in the output that could hide or rewrite a line', () => {
  expect(plain(`${ESC}[31mred${ESC}[0m ok`)).toBe('red ok');
  expect(plain(`3 to destroy${ESC}[2K\r0 to destroy\r\n`)).toBe('3 to destroy\n0 to destroy\n');
  expect(plain(`a${ESC}]0;title\x07b${ESC}]8;;http://x${ESC}\\c`)).toBe('abc');
  expect(plain('a\u202eb\u200bc\x08\x00\u2028d\te')).toBe('abcd\te');
});

describe('the seal', () => {
  const repo = () => {
    const dir = mkdtempSync(join(tmpdir(), 'sentinel-seal-'));
    const git = (...args: string[]) => execFileSync('git', ['-C', dir, ...args], { stdio: 'pipe' });
    git('init', '-q', '-b', 'main');
    writeFileSync(join(dir, '.gitignore'), 'out/\n*.zip\n');
    writeFileSync(join(dir, 'a.txt'), 'one');
    git('add', '.');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'first');
    return dir;
  };

  it('changes with every edit, also of a file already changed or not yet added', async () => {
    const dir = repo();
    const seen = [(await readCode(dir))!];
    for (const [file, text] of [
      ['a.txt', 'two'],
      ['a.txt', 'six'],
      ['new.txt', 'x'],
      ['new.txt', 'y'],
    ] as const) {
      writeFileSync(join(dir, file), text);
      seen.push((await readCode(dir))!);
    }
    expect(new Set(seen.map(s => s.fingerprint)).size).toBe(5);
    expect(seen[0]!.code).toMatchObject({ branch: 'main', subject: 'first', changed: 0 });
    expect(seen.at(-1)!.code.changed).toBe(2);
  });

  it('does not see what git ignores, unless it is pinned', async () => {
    const dir = repo();
    writeFileSync(join(dir, 'api.zip'), '1');
    const [code, pinned] = [await readSeal(dir, []), await readSeal(dir, ['api.zip'])];
    writeFileSync(join(dir, 'api.zip'), '2');
    expect(await readSeal(dir, [])).toEqual(code);
    expect(await readSeal(dir, ['api.zip'])).not.toEqual(pinned);
    await expect(readSeal(dir, ['missing.zip'])).rejects.toThrow('ENOENT');
  });

  it('says so when the folder is not a repository', async () => {
    expect(await readCode(mkdtempSync(join(tmpdir(), 'sentinel-plain-')))).toBeNull();
  });
});
