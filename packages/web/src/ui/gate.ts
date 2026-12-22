import { webText } from '@shared/locales';

import { pickMic, startFallbackMic, startMic, mic } from '../audio/mic';
import { startAudio } from '../audio/playback';
import { $ } from '../dom';
import { MOBILE } from '../env';
import { clientLog, send } from '../net/socket';
import { mobileAwake } from '../mobile/lifecycle';
import { addActivity } from './activity';

/**
 * Waking up: audio starts (it needs this gesture), the gate fades out, the server hears it may read today's briefing
 * aloud (once, if it has one and the settings allow) and the microphone starts. The
 * phone uses the simple microphone path without the VAD model (Silero in WASM heats it up and drains the battery).
 */
async function wake() {
  startAudio();
  send({ type: 'audioOut', on: true });
  $('gate').classList.add('leaving');
  setTimeout(() => ($('gate').hidden = true), 900);
  document.body.classList.add('awake');
  send({ type: 'briefingSeen' });
  if (MOBILE) mobileAwake();
  try {
    await pickMic().catch(e => clientLog('pickMic: ' + ((e as Error)?.message || e)));
    await (MOBILE ? startFallbackMic() : startMic());
    clientLog('mic ok');
  } catch (e) {
    clientLog('mic: ' + ((e as Error)?.message || e));
    try {
      await startFallbackMic();
      mic.vad = mic.vad || {};
    } catch (err) {
      addActivity({ kind: 'system', text: webText.mic.failed((err as Error)?.message || err) });
    }
  }
}

export function initGate(): void {
  $('wake').onclick = () => void wake();
}
