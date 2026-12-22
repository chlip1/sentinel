import { clientLog } from '../net/socket';

let wakeLock: WakeLockSentinel | null = null;

/** Keeps the screen on while the page is visible (iOS stops audio and the socket in the background). */
export async function keepAwake(): Promise<void> {
  if (!('wakeLock' in navigator) || document.hidden || (wakeLock && !wakeLock.released)) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
  } catch (e) {
    clientLog('wakeLock: ' + ((e as Error)?.message || e));
  }
}

/** iOS 17+: a play-and-record session, so the voice plays with the mute switch on and the microphone stays open. */
export function mobileAwake(): void {
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'play-and-record';
  } catch {}
  void keepAwake();
}
