// The messages of the `sentinel` command for the Node scripts, read from the same scripts/locales/*.sh the zsh ones use.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const parse = source => Object.fromEntries([...source.matchAll(/^T_(\w+)="(.*)"$/gm)].map(m => [m[1], m[2]]));

/** `{ STOPPED: "…", … }` in Sentinel's language, with Polish for what a language does not have. */
export function messages(root) {
  const read = code => parse(readFileSync(join(root, 'scripts', 'locales', `${code}.sh`), 'utf8'));
  const language = execFileSync(process.execPath, [join(root, 'scripts', 'language.mjs')], {
    encoding: 'utf8',
    windowsHide: true,
  }).trim();
  return { ...read('pl'), ...(language === 'en' && read('en')) };
}
