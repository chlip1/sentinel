import { LOCALES } from '@shared/locales';
import type { LanguageCode } from '@shared/protocol';

import type { SentinelConfig } from '../config';

type VoiceConfig = Pick<SentinelConfig, 'language' | 'voice' | 'voices'>;

const PIPER_VOICE = /^([a-z]{2,3})_[A-Z]{2}-[\w]+-[a-z_]+$/;

/** A Piper voice speaks the language in its name; `null` for other voices (a clone, `vox:<name>`, speaks any). */
export const voiceLanguage = (voice: string): string | null => voice.match(PIPER_VOICE)?.[1] ?? null;

export const speaks = (voice: string, code: LanguageCode): boolean =>
  [null, code].includes(voiceLanguage(voice) as LanguageCode | null);

/** The voices to choose from: the configured ones that speak the language, with its own ones when no Piper voice does. */
export function voicesFor(config: VoiceConfig, code: LanguageCode): string[] {
  const fitting = config.voices.filter(v => speaks(v, code));
  const complete = fitting.length === config.voices.length || fitting.some(v => voiceLanguage(v) === code);
  return complete ? fitting : [...fitting, ...LOCALES[code].language.voices];
}

/** `config.voice` in the language of the config, a Piper voice in the other one. */
export function defaultVoice(config: VoiceConfig, code: LanguageCode): string {
  if (code === config.language && speaks(config.voice, code)) return config.voice;
  const voices = voicesFor(config, code);
  return voices.find(v => voiceLanguage(v) === code) ?? voices[0] ?? LOCALES[code].language.voices[0]!;
}
