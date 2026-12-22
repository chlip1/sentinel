import { describe, expect, it } from 'vitest';

import { LOCALES } from '@shared/locales';

import { loadSettings, saveSettings } from '../../src/app/settings';
import type { SentinelConfig } from '../../src/config';
import { defaultVoice, speaks, voicesFor } from '../../src/speech/voices';
import { memoryStore } from '../helpers';

const POLISH = 'pl_PL-gosia-medium';
const ENGLISH = LOCALES.en.language.voices;

const config = (patch: Partial<SentinelConfig> = {}) =>
  ({
    language: 'pl',
    voice: 'vox:ann',
    voices: ['vox:ann', POLISH],
    pace: 1,
    briefing: { enabled: true, time: '07:30', days: ['mon'], timeZone: null, catchUpHours: 5, aloud: true },
    ...patch,
  }) as SentinelConfig;

describe('voices', () => {
  it('knows which language a voice speaks; a clone speaks any', () => {
    expect([speaks(POLISH, 'pl'), speaks(POLISH, 'en'), speaks('vox:ann', 'en')]).toEqual([true, false, true]);
  });

  it('keeps the configured list in its language and adds Piper voices in the other one', () => {
    expect(voicesFor(config(), 'pl')).toEqual(['vox:ann', POLISH]);
    expect(voicesFor(config({ voices: ['vox:ann'] }), 'pl')).toEqual(['vox:ann']);
    expect(voicesFor(config(), 'en')).toEqual(['vox:ann', ...ENGLISH]);
    expect(defaultVoice(config(), 'pl')).toBe('vox:ann');
    expect(defaultVoice(config(), 'en')).toBe(ENGLISH[0]);
  });
});

describe('language settings', () => {
  it('keeps a chosen voice as it was in Polish', () => {
    const store = memoryStore({ 'settings.json': { voice: POLISH, speak: false } });
    expect(loadSettings(config(), store)).toMatchObject({ language: 'pl', voice: POLISH, speak: false });
  });

  it('replaces a voice of another language after a change in the config, and remembers it', () => {
    const store = memoryStore({ 'settings.json': { voice: POLISH } });
    const settings = loadSettings(config({ language: 'en', voice: POLISH }), store);
    expect(settings).toMatchObject({ language: 'en', voice: ENGLISH[0], voiceByLanguage: { pl: POLISH } });
    expect(loadSettings(config({ language: 'en' }), store).voice).toBe('vox:ann');
  });

  it('saves the language only when it differs from the config', () => {
    const store = memoryStore();
    const settings = loadSettings(config(), store);
    saveSettings(config(), store, settings);
    expect(store.files['settings.json']).not.toHaveProperty('language');
    saveSettings(config(), store, { ...settings, language: 'en' });
    expect(loadSettings(config(), store).language).toBe('en');
  });
});
