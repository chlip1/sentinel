import { isLanguage } from '@shared/locales';
import type { LanguageCode, Settings } from '@shared/protocol';

import { cleanDays, parseTime } from '../briefing/schedule';
import type { BriefingPlan } from '../briefing/schedule';
import type { SentinelConfig } from '../config';
import { defaultVoice, speaks, voiceLanguage } from '../speech/voices';
import type { JsonStore } from '../store/json-store';

const FILE = 'settings.json';

type LanguageConfig = Pick<SentinelConfig, 'language' | 'voice' | 'voices'>;
type SavedConfig = LanguageConfig & Pick<SentinelConfig, 'briefing'>;

/** Changes the language and the voice with it: the one last used in that language, or its default. */
export function changeLanguage(config: LanguageConfig, settings: Settings, code: LanguageCode): void {
  const spoken = voiceLanguage(settings.voice);
  const previous = isLanguage(spoken) ? spoken : settings.language;
  settings.voiceByLanguage = { ...settings.voiceByLanguage, [previous]: settings.voice };
  settings.voice = settings.voiceByLanguage[code] ?? defaultVoice(config, code);
  settings.language = code;
}

/** Settings whose default comes from the config; they are saved only when they differ from it. */
const fromConfig = (config: Pick<SentinelConfig, 'briefing'>): Partial<Settings> => ({
  briefingTime: config.briefing.time,
  briefingDays: config.briefing.days,
  briefingAloud: config.briefing.aloud,
});

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Window settings (language, voice, briefing, alerts, wake word), defaults from the config, saved in data/settings.json. */
export function loadSettings(config: SentinelConfig, store: JsonStore): Settings {
  const settings: Settings = {
    language: config.language,
    voice: config.voice,
    speak: true,
    pace: config.pace,
    briefing: config.briefing.enabled,
    alerts: true,
    ...fromConfig(config),
    ...store.load<Partial<Settings>>(FILE, {}),
  };
  if (!isLanguage(settings.language)) settings.language = config.language;
  if (!speaks(settings.voice, settings.language)) changeLanguage(config, settings, settings.language);
  if (parseTime(settings.briefingTime) === null) settings.briefingTime = config.briefing.time;
  settings.briefingDays = Array.isArray(settings.briefingDays)
    ? cleanDays(settings.briefingDays)
    : config.briefing.days;
  return settings;
}

/**
 * The language and the briefing's time, days and voice are saved only when they differ from the config, so a change
 * in the config still counts.
 */
export function saveSettings(config: SavedConfig, store: JsonStore, settings: Settings): void {
  const defaults: Partial<Settings> = { language: config.language, ...fromConfig(config) };
  const saved = Object.fromEntries(
    Object.entries(settings).filter(([key, value]) => !(key in defaults) || !same(value, defaults[key]))
  );
  store.save(FILE, saved);
}

/** When the briefing comes: the window's time and days, the config's time zone and catch-up. */
export function briefingPlan(config: Pick<SentinelConfig, 'briefing'>, settings: Settings): BriefingPlan {
  return {
    enabled: settings.briefing !== false,
    time: parseTime(settings.briefingTime) === null ? config.briefing.time : settings.briefingTime!,
    days: Array.isArray(settings.briefingDays) ? cleanDays(settings.briefingDays) : config.briefing.days,
    timeZone: config.briefing.timeZone,
    catchUpHours: config.briefing.catchUpHours,
  };
}
