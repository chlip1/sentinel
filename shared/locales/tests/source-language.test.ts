import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));

/** Where another language belongs: the locale files, samples for language tests, guides that quote the window, and configs. */
const LOCALIZED = [
  /^(README|docs\/[\w-]+)\.md$/,
  /^config\.example\.json$/,
  /^e2e\/fixtures\/private\/config\.json$/,
  /^shared\/locales\/src\/pl\//,
  /(^|\/)locales\/pl\.(json|py|sh)$/,
  /\/tests\/pl\//,
];
const TEXT_FILE = /(\.(ts|mjs|js|json|css|html|md|py|sh|ps1|cmd|svg)|^bin\/[\w-]+|\/bin\/[\w-]+|\.gitignore)$/;

/** Polish letters, and common Polish words that have none. */
const LETTERS = /[\u0105\u0107\u0119\u0142\u0144\u00f3\u015b\u017a\u017c]/i;
const WORDS =
  /\b(brak|jest|nie|oraz|albo|gotowe|zadani[ea]\w*|notatk\w*|nawyk\w*|majatek|rozmow\w*|wynik\w*|ustaw\w*|zatrzym\w*|przerwan\w*|przypomnieni\w*|projekty|mikrofon\w*|agenci|koder|badacz)\b/i;

const trackedFiles = () => {
  try {
    const args = ['ls-files', '--cached', '--others', '--exclude-standard'];
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).split('\n');
  } catch {
    return [];
  }
};

it('keeps the code in English: user-facing texts live in the locale files', () => {
  const self = 'shared/locales/tests/source-language.test.ts';
  const found = trackedFiles()
    .filter(f => f !== self && TEXT_FILE.test(f) && !LOCALIZED.some(l => l.test(f)) && existsSync(join(ROOT, f)))
    .flatMap(f =>
      readFileSync(join(ROOT, f), 'utf8')
        .split('\n')
        .flatMap((line, i) => (LETTERS.test(line) || WORDS.test(line) ? [`${f}:${i + 1}: ${line.trim()}`] : []))
    );
  expect(found).toEqual([]);
});
