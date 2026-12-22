import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { fillTemplate, LOCALES } from '../src';

const WEB = fileURLToPath(new URL('../../../packages/web', import.meta.url));

describe('fillTemplate', () => {
  it('fills nested keys', () => {
    expect(fillTemplate('<b>{{a.b}}</b> {{ c }}', { a: { b: 'x' }, c: 'y' })).toBe('<b>x</b> y');
  });

  it('throws on an unknown key and on a section instead of a text', () => {
    expect(() => fillTemplate('{{a.missing}}', { a: {} })).toThrow(/a\.missing/);
    expect(() => fillTemplate('{{a}}', { a: {} })).toThrow(/Unknown text key/);
  });

  it('knows every key in index.html, the manifest and the stylesheets', () => {
    const styles = join(WEB, 'src', 'styles');
    const files = readdirSync(styles, { recursive: true, encoding: 'utf8' })
      .filter(f => f.endsWith('.css'))
      .map(f => join(styles, f));
    for (const { pageText } of Object.values(LOCALES)) {
      for (const file of [join(WEB, 'index.html'), join(WEB, 'manifest.webmanifest'), ...files])
        expect(fillTemplate(readFileSync(file, 'utf8'), pageText)).not.toContain('{{');
    }
  });
});
