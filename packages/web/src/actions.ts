import { stopSpeech } from './audio/playback';
import { send } from './net/socket';

/** Asks Sentinel something as if it was said: cuts off the current speech first. */
export function ask(text: string): void {
  stopSpeech();
  send({ type: 'say', text });
}
