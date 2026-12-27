import { serverText } from '@shared/locales';
import type { Settings, Via } from '@shared/protocol';

import type { BrowserLog } from '../activity/browser-log';
import { describeTool } from '../activity/describe-tool';
import type { Brain } from '../brain/brain';
import type { Client } from '../hub/client';
import type { Hub } from '../hub/hub';
import type { Audience } from '../speech/audience';
import type { Speaker } from '../speech/speaker';
import type { Attachments } from './attachments';
import type { Transcript } from './transcript';
import { hasWakeWord, stripWakeWord } from './wake-word';

export interface ConversationDeps {
  settings: Settings;
  hub: Hub;
  brain: Brain;
  speaker: Speaker;
  audience: Audience;
  transcript: Transcript;
  attachments: Attachments;
  /** Names what the brain does in the browser, with the site. */
  browser: BrowserLog;
}

/**
 * The spoken conversation: what the user says goes to the brain (with pending notes and attachments), and the
 * brain's streamed reply goes to every window as text and to the asking window as voice.
 */
export class Conversation {
  private replyText = '';
  private acked = false;
  private readonly notes: string[] = [];

  constructor(private readonly d: ConversationDeps) {}

  /** Subscribes to the brain's stream. A tool call before any text is acknowledged aloud, so nobody waits in silence. */
  attach(): void {
    const { brain, hub, speaker, settings } = this.d;
    brain.on('textStart', () => {
      if (this.replyText && !this.replyText.endsWith('\n')) {
        this.replyText += '\n\n';
        hub.broadcast({ type: 'reply', delta: '\n\n' });
      }
    });
    brain.on('text', delta => {
      this.replyText += delta;
      hub.broadcast({ type: 'reply', delta });
      speaker.feed(delta);
    });
    brain.on('blockEnd', () => speaker.flush());
    brain.on('tool', ({ name, input }) => {
      if (!this.replyText.trim() && !this.acked && settings.speak) {
        this.acked = true;
        const ack = serverText.acks[Math.floor(Math.random() * serverText.acks.length)]!;
        this.replyText += ack;
        hub.broadcast({ type: 'reply', delta: ack });
        speaker.say(ack, true);
      }
      hub.activity('tool', this.d.browser.describe(name, input) ?? describeTool(name, input));
    });
    brain.on('done', r => {
      speaker.flush();
      if (this.replyText.trim()) this.d.transcript.remember('sentinel', this.replyText.trim());
      hub.broadcast({ type: 'replyEnd', ...r });
      this.replyText = '';
      this.acked = false;
    });
    brain.on('status', status => hub.broadcast({ type: 'brain', status }));
    brain.on('log', text => hub.activity('system', text));
  }

  /** Something to mention with the next message, e.g. a finished task. */
  note(text: string): void {
    this.notes.push(text);
  }

  /** An utterance from a window: typed, push-to-talk or continuous listening (which may require the wake word). */
  userSay(text: string, via: Via, ws: Client | null = null): void {
    const { settings, hub, speaker, brain } = this.d;
    let clean = text.trim();
    if (!clean) return;
    if (via === 'vad' && settings.wake && !hasWakeWord(clean)) {
      hub.activity('system', serverText.activity.skipped(clean.slice(0, 60)));
      return;
    }
    clean = stripWakeWord(clean);
    this.d.transcript.remember('user', clean);
    speaker.cancel();
    if (ws) this.d.audience.asked(ws);
    hub.broadcast({ type: 'user', text: clean, via });
    const prefix = this.notes.length ? serverText.context.sinceLast(this.notes.splice(0).join('; ')) + '\n' : '';
    const files = this.d.attachments.take();
    const attached = files.length ? '\n' + serverText.context.images(files.join(', ')) : '';
    brain.send(prefix + clean + attached);
  }
}
