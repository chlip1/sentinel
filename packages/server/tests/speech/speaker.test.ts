import { describe, expect, it } from 'vitest';

import { serverText } from '@shared/locales';

import type { Client } from '../../src/hub/client';
import { Speaker } from '../../src/speech/speaker';

function setup(maxChars = 260) {
  const sent: string[] = [];
  const ws = {
    readyState: 1,
    wantsAudio: true,
    send: (packet: Buffer) => {
      const len = packet.readUInt32LE(0);
      sent.push((JSON.parse(packet.subarray(4, 4 + len).toString()) as { text: string }).text);
    },
  } as unknown as Client;
  const spoken: string[] = [];
  const speaker = new Speaker({
    enabled: () => true,
    maxChars,
    targets: () => [ws],
    synth: async text => {
      spoken.push(text);
      return new ArrayBuffer(4);
    },
  });
  const settle = () => new Promise(r => setTimeout(r, 10));
  return { speaker, spoken, sent, settle };
}

describe('Speaker', () => {
  it('speaks sentence by sentence and skips code and tables', async () => {
    const { speaker, spoken, sent, settle } = setup();
    speaker.feed('The first sentence is here. The second');
    speaker.feed(' one as well.\n```\ncode();\n```\n| a | b |\n');
    speaker.flush();
    await settle();
    expect(spoken).toEqual(['The first sentence is here.', 'The second one as well.']);
    expect(sent).toEqual(spoken);
  });

  it('cuts a long reply off with a pointer to the screen', async () => {
    const { speaker, spoken, settle } = setup(40);
    speaker.feed('This is quite a long first sentence. And a second one that no longer fits. ');
    speaker.feed('Nor does the third.\n');
    await settle();
    expect(spoken).toEqual(['This is quite a long first sentence.', serverText.restOnScreen]);
  });

  it('drops queued speech after cancel', async () => {
    const { speaker, sent, settle } = setup();
    speaker.say('Something to say.');
    speaker.cancel();
    await settle();
    expect(sent).toEqual([]);
  });
});
