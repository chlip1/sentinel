import { describe, expect, it } from 'vitest';

import { hasWakeWord, stripWakeWord } from '../../src/conversation/wake-word';

describe('wake word', () => {
  it('recognises the name and common recognition slips', () => {
    for (const s of [
      'Sentinel, jaka pogoda?',
      'Senti dodaj zadanie',
      'hej Senti, co nowego',
      'Centinał, policz',
      'ok sentinel',
    ])
      expect(hasWakeWord(s)).toBe(true);
    expect(hasWakeWord('sentymentalny film')).toBe(false);
    expect(hasWakeWord('Jaka pogoda?')).toBe(false);
  });

  it('removes the call but never leaves an empty message', () => {
    expect(stripWakeWord('Senti, dodaj zadanie')).toBe('dodaj zadanie');
    expect(stripWakeWord('Sentinel!')).toBe('Sentinel!');
  });
});
