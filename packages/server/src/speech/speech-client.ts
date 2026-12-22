import { language } from '@shared/locales';
import type { SpeechHealth } from '@shared/protocol';

export interface SpeechClient {
  /** The service's health, or `null` when it does not answer. */
  health(): Promise<SpeechHealth | null>;
  /** A WAV for the text, or `null` (nothing to say, or the service is down). */
  synth(text: string, voice: string, pace: number): Promise<ArrayBuffer | null>;
  transcribe(pcm: Buffer | ArrayBuffer | Buffer[]): Promise<{ text: string; ms: number; total: number }>;
  /** Wakes the recognition model when the user starts talking; at most every 4 seconds. */
  warm(): void;
}

const WARM_EVERY_MS = 4000;

/** HTTP client of the local speech service (speech/service.py); every request names the current language. */
export function createSpeechClient(port: number): SpeechClient {
  const base = `http://127.0.0.1:${port}`;
  let lastWarm = 0;
  return {
    async health() {
      try {
        const r = await fetch(base + '/health', { signal: AbortSignal.timeout(1500) });
        return r.ok ? ((await r.json()) as SpeechHealth) : null;
      } catch {
        return null;
      }
    },
    synth(text, voice, pace) {
      return fetch(base + '/tts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text, voice, pace, language: language.code }),
      })
        .then(r => (r.status === 200 ? r.arrayBuffer() : null))
        .catch(() => null);
    },
    async transcribe(pcm) {
      const t = Date.now();
      const r = await fetch(`${base}/stt?language=${language.code}`, {
        method: 'POST',
        body: pcm as RequestInit['body'],
        headers: { 'content-type': 'application/octet-stream' },
      });
      const j = (await r.json()) as { text: string; ms: number };
      return { ...j, total: Date.now() - t };
    },
    warm() {
      if (Date.now() - lastWarm <= WARM_EVERY_MS) return;
      lastWarm = Date.now();
      fetch(base + '/warm', { method: 'POST' }).catch(() => {});
    },
  };
}
