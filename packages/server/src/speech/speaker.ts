import { serverText } from '@shared/locales';
import type { AudioHeader } from '@shared/protocol';

import type { Client } from '../hub/client';
import { isOpen } from '../hub/client';
import { isUnspeakable, sentenceEnd } from './sentences';

export interface SpeakerOptions {
  enabled: () => boolean;
  maxChars: number;
  targets: (reply: boolean) => Client[];
  synth: (text: string) => Promise<ArrayBuffer | null>;
}

/**
 * Turns the streamed reply into speech sentence by sentence: synthesis runs ahead, playback order is kept, code
 * blocks and tables are skipped and a long reply is cut off with "the rest is on screen". `cancel()` drops
 * everything queued (a new question, Esc).
 */
export class Speaker {
  private epoch = 0;
  private chain: Promise<void> = Promise.resolve();
  private buf = '';
  private fence = false;
  private spoken = 0;
  private capped = false;
  private seq = 0;

  constructor(private readonly o: SpeakerOptions) {}

  private reset() {
    this.buf = '';
    this.fence = false;
    this.spoken = 0;
    this.capped = false;
    this.seq = 0;
  }

  cancel(): void {
    this.epoch++;
    this.reset();
  }

  feed(delta: string): void {
    this.buf += delta;
    let cut;
    while ((cut = sentenceEnd(this.buf)) > 0) {
      const piece = this.buf.slice(0, cut);
      this.buf = this.buf.slice(cut);
      this.consider(piece);
    }
  }

  flush(): void {
    if (this.buf.trim()) this.consider(this.buf);
    this.buf = '';
  }

  private consider(piece: string) {
    const line = piece.trim();
    if (line.startsWith('```')) {
      this.fence = !this.fence;
      return;
    }
    if (this.fence || isUnspeakable(line)) return;
    if (!this.o.enabled() || this.capped) return;
    if (this.spoken + line.length > this.o.maxChars && this.spoken > 0) {
      this.capped = true;
      this.say(serverText.restOnScreen, true);
      return;
    }
    this.spoken += line.length;
    this.say(line, true);
  }

  /**
   * `reply`: part of the answer to a question, so it plays only in the window that asked. `only`: these windows
   * instead of the usual audience.
   */
  say(text: string, reply = false, only?: Client[]): void {
    const epoch = this.epoch;
    const seq = this.seq++;
    const to = only ?? this.o.targets(reply);
    if (!to.length) return;
    const job = this.o.synth(text);
    this.chain = this.chain.then(async () => {
      const wav = await job;
      if (!wav || epoch !== this.epoch) return;
      const header: AudioHeader = { seq, epoch, text };
      const head = Buffer.from(JSON.stringify(header));
      const len = Buffer.alloc(4);
      len.writeUInt32LE(head.length);
      const packet = Buffer.concat([len, head, Buffer.from(wav)]);
      for (const ws of to) if (isOpen(ws) && ws.wantsAudio) ws.send(packet);
    });
  }
}
