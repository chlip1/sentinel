import { describe, expect, it } from 'vitest';

import { EXTRA_KEYS, inParts, keySequence, withCtrl } from '../src/terminal/keys';

describe('extra keys', () => {
  it('send what a keyboard would', () => {
    expect(keySequence('esc')).toBe('\x1b');
    expect(keySequence('tab')).toBe('\t');
    expect(keySequence('interrupt')).toBe('\x03');
    expect(keySequence('up')).toBe('\x1b[A');
    expect(keySequence('up', { appMode: true })).toBe('\x1bOA');
    expect(keySequence('left', { ctrl: true, appMode: true })).toBe('\x1b[1;5D');
    expect(keySequence('|')).toBe('|');
    for (const { key } of EXTRA_KEYS) if (key !== 'ctrl') expect(keySequence(key)).not.toBe('');
  });

  it('turn one character into its Ctrl code and leave the rest alone', () => {
    expect([withCtrl('c'), withCtrl('C'), withCtrl('['), withCtrl(' ')]).toEqual(['\x03', '\x03', '\x1b', '\x00']);
    expect([withCtrl('1'), withCtrl('\u{1f600}'), withCtrl('ls'), withCtrl('\r')]).toEqual([
      '1',
      '\u{1f600}',
      'ls',
      '\r',
    ]);
  });

  it('cut a long paste without breaking characters', () => {
    const text = 'a' + '\u{1f600}'.repeat(20_000);
    const parts = inParts(text);
    expect(parts).toHaveLength(2);
    expect(parts.join('')).toBe(text);
    expect(parts.every(p => encodeURIComponent(p))).toBe(true);
    expect(inParts('')).toEqual([]);
  });
});
