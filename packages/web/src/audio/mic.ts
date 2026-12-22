import { language, webText } from '@shared/locales';

import { $, esc } from '../dom';
import { IOS, MOBILE, params } from '../env';
import { clientLog, send } from '../net/socket';
import { S } from '../state';
import { addActivity } from '../ui/activity';
import { updateState } from '../ui/header';
import { toast } from '../ui/toasts';
import { audio } from './playback';
import { concat, sendAudio } from './ptt';

const MIC_KEY = 'sentinel.mic';
const AUDIO_BASE: MediaTrackConstraints = {
  channelCount: 1,
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};
/** On the Mac a microphone named "iPhone…" is Continuity (the phone in a pocket), so it is skipped. On the iPhone itself it is the built-in one and the system picks. */
const BAD_MIC = IOS ? null : /iphone|ipad|continuity/i;
/** The simple path's loudness threshold and the silence that ends an utterance. */
const LOUD_RMS = 0.02;
const SPEECH_START_MS = 120;
const SILENCE_END_MS = 2200;

/** The microphone path in use: the VAD model, or the simple path (`vad` is then `{}`, only a "ready" mark). */
export const mic = {
  vad: null as Partial<MicVADInstance> | null,
  device: '',
  stream: null as MediaStream | null,
  proc: null as ScriptProcessorNode | null,
};

const constraints = (): MediaTrackConstraints =>
  mic.device ? { ...AUDIO_BASE, deviceId: { exact: mic.device } } : AUDIO_BASE;

/** Chooses the input (saved choice, built-in, anything but Continuity) and fills the settings list. */
export async function pickMic(): Promise<MediaDeviceInfo | null | undefined> {
  const list = () => navigator.mediaDevices.enumerateDevices();
  if (!(await list()).some(d => d.kind === 'audioinput' && d.label)) {
    const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
    probe.getTracks().forEach(t => t.stop());
  }
  const inputs = (await list()).filter(
    d => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications'
  );
  const saved = localStorage.getItem(MIC_KEY) || '';
  const chosen = IOS
    ? inputs.find(d => d.deviceId === saved) || null
    : inputs.find(d => d.deviceId === saved) ||
      inputs.find(d => language.builtInMic.test(d.label)) ||
      inputs.find(d => !BAD_MIC!.test(d.label)) ||
      inputs[0];
  mic.device = chosen?.deviceId || '';
  const sel = $<HTMLSelectElement>('micSelect');
  sel.innerHTML =
    (IOS ? `<option value="">${webText.mic.automatic}</option>` : '') +
    inputs.map(d => `<option value="${d.deviceId}">${esc(d.label || webText.mic.unnamed)}</option>`).join('');
  sel.value = mic.device;
  clientLog(`microphone: ${chosen?.label || 'default'} (of ${inputs.length})`);
  return chosen;
}

async function stopMic() {
  try {
    await mic.vad?.destroy?.();
  } catch {}
  mic.vad = null;
  mic.stream?.getTracks().forEach(t => t.stop());
  mic.stream = null;
  try {
    mic.proc?.disconnect();
  } catch {}
  mic.proc = null;
  S.lastFrame = 0;
}

export async function restartMic(reason: string): Promise<void> {
  clientLog('microphone restart: ' + reason);
  await stopMic();
  await pickMic().catch(() => {});
  try {
    await (MOBILE ? startFallbackMic() : startMic());
  } catch (e) {
    clientLog('mic: ' + ((e as Error)?.message || e));
    await startFallbackMic().catch((err: Error) =>
      addActivity({ kind: 'system', text: webText.mic.failed(err?.message || err) })
    );
  }
}

function debugFrame(isSpeech: number) {
  S.dbg = S.dbg || { n: 0, p: 0, l: 0, at: Date.now() };
  S.dbg.n++;
  S.dbg.p = Math.max(S.dbg.p, isSpeech);
  S.dbg.l = Math.max(S.dbg.l, S.micLevel);
  if (Date.now() - S.dbg.at > 2000) {
    clientLog(`vad frames=${S.dbg.n} maxP=${S.dbg.p.toFixed(2)} maxL=${S.dbg.l.toFixed(2)}`);
    S.dbg = null;
  }
}

/** Desktop: the Silero voice detector (WASM). Without frames after 4 s it falls back to the simple path. */
export async function startMic(): Promise<void> {
  const ctx = audio.ctx!;
  const vad = await window.vad.MicVAD.new({
    model: 'v5',
    audioContext: ctx,
    processorType: params.get('processor') || 'auto',
    baseAssetPath: '/vendor/vad/',
    onnxWASMBasePath: '/vendor/ort/',
    positiveSpeechThreshold: 0.6,
    negativeSpeechThreshold: 0.4,
    redemptionMs: 2200,
    minSpeechMs: 250,
    preSpeechPadMs: 300,
    getStream: () => navigator.mediaDevices.getUserMedia({ audio: constraints() }),
    onFrameProcessed: (probs, frame) => {
      S.lastFrame = Date.now();
      let sum = 0;
      for (let i = 0; i < frame.length; i++) sum += frame[i]! * frame[i]!;
      S.micLevel = Math.min(1, Math.sqrt(sum / frame.length) * 9);
      if (params.has('debug')) debugFrame(probs.isSpeech);
      if (S.ptt) S.frames.push(frame.slice());
    },
    onSpeechStart: () => {
      if (S.continuous) send({ type: 'warm' });
      if (S.continuous && !S.speaking) {
        S.vadActive = true;
        updateState();
      }
    },
    onVADMisfire: () => {
      S.vadActive = false;
      updateState();
    },
    onSpeechEnd: speech => {
      S.vadActive = false;
      if (!S.continuous || S.ptt || S.speaking) return updateState();
      sendAudio(speech, 'vad');
    },
  });
  mic.vad = vad;
  await vad.start();
  try {
    const sink = ctx.createGain();
    sink.gain.value = 0;
    vad._vadNode?.connect(sink).connect(ctx.destination);
  } catch {}
  clientLog(`vad listening=${vad.listening} errored=${vad.errored} ctx=${ctx.state}`);
  setTimeout(() => {
    if (S.lastFrame) return;
    clientLog('vad: no frames, switching to the simple path');
    vad.pause().catch(() => {});
    void startFallbackMic();
  }, 4000);
}

/**
 * The simple path (phone, or when the detector fails): a ScriptProcessor resampled to 16 kHz, a loudness
 * threshold for continuous listening, and frames for push-to-talk.
 */
export async function startFallbackMic(): Promise<void> {
  const ctx = audio.ctx!;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: constraints() });
  mic.stream = stream;
  const src = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  mic.proc = proc;
  S.micPeak = 0;
  stream
    .getAudioTracks()[0]
    ?.addEventListener(
      'ended',
      () => !(MOBILE && document.hidden) && mic.stream === stream && void restartMic('audio track ended')
    );
  setTimeout(() => {
    if (mic.proc === proc && !S.micPeak) toast(webText.mic.silent);
  }, 3000);
  const ratio = ctx.sampleRate / 16000;
  let seg: Float32Array[] | null = null;
  let loud = 0;
  let quiet = 0;
  proc.onaudioprocess = e => {
    const input = e.inputBuffer.getChannelData(0);
    const out = new Float32Array(Math.floor(input.length / ratio));
    for (let i = 0; i < out.length; i++) out[i] = input[Math.floor(i * ratio)]!;
    let sum = 0;
    for (const v of out) sum += v * v;
    const rms = Math.sqrt(sum / out.length);
    S.lastFrame = Date.now();
    S.micPeak = Math.max(S.micPeak || 0, rms);
    S.micLevel = Math.min(1, rms * 9);
    if (S.ptt) S.frames.push(out);
    if (!S.continuous || S.ptt) return;
    const ms = (out.length / 16000) * 1000;
    if (rms > LOUD_RMS) {
      loud += ms;
      quiet = 0;
      if (!seg && loud > SPEECH_START_MS) {
        seg = [];
        S.vadActive = true;
        send({ type: 'warm' });
        updateState();
      }
    } else {
      loud = 0;
      if (seg) quiet += ms;
    }
    if (seg) {
      seg.push(out);
      if (quiet > SILENCE_END_MS) {
        const all = concat(seg);
        seg = null;
        quiet = 0;
        S.vadActive = false;
        if (!S.speaking) sendAudio(all, 'vad');
        updateState();
      }
    }
  };
  const mute = ctx.createGain();
  mute.gain.value = 0;
  src.connect(proc);
  proc.connect(mute).connect(ctx.destination);
  mic.vad = mic.vad || {};
}

/** The input chooser in the settings, and a fallback when the microphone in use disappears. */
export function initMic(): void {
  $<HTMLSelectElement>('micSelect').onchange = () => {
    localStorage.setItem(MIC_KEY, $<HTMLSelectElement>('micSelect').value);
    void restartMic('changed in the settings');
  };
  navigator.mediaDevices?.addEventListener?.('devicechange', async () => {
    if (!audio.ready) return;
    const ids = (await navigator.mediaDevices.enumerateDevices())
      .filter(d => d.kind === 'audioinput')
      .map(d => d.deviceId);
    if (mic.device && !ids.includes(mic.device)) {
      toast(webText.mic.disconnected);
      localStorage.removeItem(MIC_KEY);
      void restartMic('device disappeared');
    }
  });
}
