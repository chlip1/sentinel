import type { AudioHeader } from '@shared/protocol';

import { send } from '../net/socket';
import { S } from '../state';
import { updateState } from '../ui/header';

/** The audio graph, created by the wake button (browsers need a gesture to start audio). */
export const audio = {
  ctx: null as AudioContext | null,
  analyser: null as AnalyserNode | null,
  /** The wake button was pressed: the window may receive and play speech. */
  ready: false,
};

let playHead = 0;
let dropEpoch = -1;
const sources = new Set<AudioBufferSourceNode>();

/** Starts the audio context and the analyser that drives the reactor's level. */
export function startAudio(): void {
  audio.ctx = new AudioContext();
  audio.analyser = audio.ctx.createAnalyser();
  audio.analyser.fftSize = 1024;
  audio.analyser.connect(audio.ctx.destination);
  audio.ready = true;
}

/** Plays a speech frame (`[u32 header length][header JSON][WAV]`) right after what is already queued. */
export async function onAudio(buf: ArrayBuffer): Promise<void> {
  const ctx = audio.ctx;
  if (!ctx) return;
  const view = new DataView(buf);
  const len = view.getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))) as AudioHeader;
  if (head.epoch <= dropEpoch) return;
  const decoded = await ctx.decodeAudioData(buf.slice(4 + len));
  if (head.epoch <= dropEpoch) return;
  const src = ctx.createBufferSource();
  src.buffer = decoded;
  src.connect(audio.analyser!);
  const start = Math.max(ctx.currentTime + 0.03, playHead);
  src.start(start);
  playHead = start + decoded.duration;
  sources.add(src);
  S.speaking = true;
  updateState();
  src.onended = () => {
    sources.delete(src);
    if (!sources.size) {
      S.speaking = false;
      updateState();
    }
  };
}

/** Cuts the voice off at once and tells the server to drop what it is still synthesising. */
export function stopSpeech(): void {
  if (!sources.size) return;
  dropEpoch = Infinity;
  for (const s of sources) {
    try {
      s.stop();
    } catch {}
  }
  sources.clear();
  playHead = 0;
  S.speaking = false;
  send({ type: 'stopSpeech' });
  setTimeout(() => (dropEpoch = -1), 150);
  updateState();
}

export const resumeAudio = (): void => {
  if (audio.ctx && audio.ctx.state !== 'running') audio.ctx.resume().catch(() => {});
};
