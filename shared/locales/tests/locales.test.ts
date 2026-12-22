import { afterEach, describe, expect, it } from 'vitest';

import { DEFAULT_LANGUAGE, isLanguage, LOCALES, serverText, setLanguage } from '../src';

const POLISH_LETTERS = /[\u0105\u0107\u0119\u0142\u0144\u00f3\u015b\u017a\u017c]/i;

/** Every text by its path; functions are only counted. */
function texts(node: unknown, path = ''): [string, string][] {
  if (typeof node === 'string') return [[path, node]];
  if (node instanceof RegExp || !node || typeof node === 'boolean') return [];
  if (typeof node === 'function') return [[path, `function/${(node as (...a: unknown[]) => unknown).length}`]];
  return Object.entries(node).flatMap(([k, v]) => texts(v, path ? `${path}.${k}` : k));
}

afterEach(() => setLanguage(DEFAULT_LANGUAGE));

describe('locales', () => {
  it('replaces the current texts', () => {
    expect(serverText).toBe(LOCALES.pl.serverText);
    setLanguage('en');
    expect(serverText).toBe(LOCALES.en.serverText);
  });

  it('knows its languages', () => {
    expect([isLanguage('en'), isLanguage('de'), isLanguage('toString'), isLanguage(undefined)]).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });

  it('has every English text, with no Polish left in it', () => {
    const english = texts(LOCALES.en);
    expect(english.filter(([, text]) => !text.trim() || POLISH_LETTERS.test(text))).toEqual([]);
    const paths = (rows: [string, string][]) => rows.map(([p]) => p).filter(p => !/\.voices\./.test(p));
    expect(paths(english)).toEqual(paths(texts(LOCALES.pl)));
  });
});
