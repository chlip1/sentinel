import { webText } from '@shared/locales';
import type { Via } from '@shared/protocol';

import { clientLog, send, sendBinary } from '../net/socket';
import { S } from '../state';
import { toast } from '../ui/toasts';
import { renderVoice, updateState } from '../ui/header';
import { mic } from './mic';
import { audio, stopSpeech } from './playback';

/** Shorter recordings (a quarter of a second at 16 kHz) are noise, not speech. */
const MIN_SAMPLES = 4000;

let listener: (on: boolean) => void = () => {};

/** Calls `fn` whenever push-to-talk starts or ends, however it was triggered. */
export const onPtt = (fn: typeof listener): void => {
  listener = fn;
};

function setPtt(on: boolean) {
  S.ptt = on;
  listener(on);
}

/** Joins recorded frames into one buffer. */
export function concat(frames: Float32Array[]): Float32Array {
  const total = frames.reduce((n, f) => n + f.length, 0);
  const out = new Float32Array(total);
  let o = 0;
  for (const f of frames) {
    out.set(f, o);
    o += f.length;
  }
  return out;
}

/** Sends a recorded utterance for recognition; `via` says how it was recorded. */
export function sendAudio(f32: Float32Array, via: Via = 'ptt'): void {
  if (f32.length < MIN_SAMPLES) return;
  send({ type: 'audioMeta', via });
  sendBinary(f32.buffer.slice(f32.byteOffset, f32.byteOffset + f32.byteLength) as ArrayBuffer);
  S.hearing = true;
  updateState();
}

export function pttDown(): void {
  clientLog(
    `ptt down: vad=${!!mic.vad} frameAge=${S.lastFrame ? Date.now() - S.lastFrame : 'none'}ms level=${(S.micLevel || 0).toFixed(2)} ctx=${audio.ctx?.state}`
  );
  if (S.ptt || !mic.vad) return;
  stopSpeech();
  send({ type: 'warm' });
  setPtt(true);
  S.frames = [];
  updateState();
}

/** A short tap instead of holding the button: nothing is sent. */
export function pttCancel(): void {
  if (!S.ptt) return;
  setPtt(false);
  S.frames = [];
  updateState();
}

export function pttUp(): void {
  if (!S.ptt) return;
  setPtt(false);
  const out = concat(S.frames);
  S.frames = [];
  clientLog(`ptt up: ${S.frames.length} -> ${out.length} samples (${(out.length / 16000).toFixed(1)} s)`);
  if (!out.length) toast(webText.mic.nothingHeard);
  sendAudio(out);
  updateState();
}

/** Continuous listening on or off (V); remembered between visits. */
export function toggleContinuous(): void {
  S.continuous = !S.continuous;
  localStorage.setItem('sentinel.continuous', S.continuous ? '1' : '0');
  renderVoice();
  updateState();
}
