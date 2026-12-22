import { reactor } from '../reactor/reactor';
import { S } from '../state';
import { audio } from './playback';

const levelBuf = new Uint8Array(1024);

/** Every frame: the output level from the analyser, and the reactor's level from speaking or listening. */
export function tick(): void {
  if (audio.analyser) {
    audio.analyser.getByteTimeDomainData(levelBuf);
    let sum = 0;
    for (const v of levelBuf) sum += ((v - 128) / 128) ** 2;
    S.outLevel = Math.min(1, Math.sqrt(sum / levelBuf.length) * 5);
  }
  reactor.level = reactor.state === 'speaking' ? S.outLevel : reactor.state === 'listening' ? S.micLevel : 0;
  requestAnimationFrame(tick);
}
