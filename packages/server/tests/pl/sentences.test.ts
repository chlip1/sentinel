import { describe, expect, it } from 'vitest';

import { isUnspeakable, sentenceEnd } from '../../src/speech/sentences';

describe('sentenceEnd', () => {
  it('cuts after a newline', () => {
    expect(sentenceEnd('krótko\ndalej')).toBe(7);
  });

  it('cuts after a sentence followed by whitespace', () => {
    const text = 'To jest pierwsze zdanie. A to drugie';
    expect(text.slice(0, sentenceEnd(text))).toBe('To jest pierwsze zdanie.');
  });

  it('waits until the punctuation is followed by whitespace', () => {
    expect(sentenceEnd('To jest pierwsze zdanie.')).toBe(-1);
  });

  it('does not cut decimals, times, abbreviations or very short fragments', () => {
    expect(sentenceEnd('Kurs wynosi 3. 5 procent i rośnie')).toBe(-1);
    expect(sentenceEnd('Spotkanie o 12: 30 w biurze dziś')).toBe(-1);
    expect(sentenceEnd('Masz np. trzy zadania na dziś')).toBe(-1);
    expect(sentenceEnd('Ok. Dalej idzie dłuższe zdanie')).toBe(-1);
  });
});

describe('isUnspeakable', () => {
  it('skips table rows, rules and empty lines', () => {
    expect(isUnspeakable('| a | b |')).toBe(true);
    expect(isUnspeakable('---')).toBe(true);
    expect(isUnspeakable('')).toBe(true);
    expect(isUnspeakable('Zwykłe zdanie.')).toBe(false);
  });
});
