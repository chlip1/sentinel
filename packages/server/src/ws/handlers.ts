import { isLanguage, serverText } from '@shared/locales';
import type { CoreClientMessage } from '@shared/protocol';

import type { Services } from '../app/services';
import type { Client } from '../hub/client';
import type { ModuleMessage } from '../modules/types';

type Handlers = {
  [K in CoreClientMessage['type']]: (msg: Extract<CoreClientMessage, { type: K }>, ws: Client) => unknown;
};

const stamp = () => new Date().toISOString();

/** What each core message from the window does. Anything not listed here is offered to the modules. */
export function coreHandlers(s: Services): Handlers {
  return {
    image: msg => {
      s.attachments
        .save(msg.mime, msg.data)
        .then(path => {
          if (!path) return;
          s.hub.activity('system', serverText.activity.imageAttached(path));
          s.hub.toast(serverText.image.title, serverText.image.text, 'gain');
        })
        .catch((e: Error) => s.hub.activity('system', serverText.activity.imageFailed(e.message)));
    },
    say: (msg, ws) => s.conversation.userSay(msg.text, 'text', ws),
    audioMeta: (msg, ws) => {
      ws.nextVia = msg.via;
    },
    history: (_msg, ws) => ws.send(JSON.stringify({ type: 'history', list: s.transcript.recent() })),
    taskStart: msg => {
      try {
        s.workers.start({
          agent: msg.agent,
          title: msg.title || msg.prompt.slice(0, 50),
          prompt: msg.prompt,
        });
      } catch (e) {
        s.hub.activity('system', (e as Error).message);
      }
    },
    clientLog: msg => console.log(stamp(), '[client]', msg.text),
    stopSpeech: () => s.speaker.cancel(),
    warm: () => s.speech.warm(),
    interrupt: () => {
      s.speaker.cancel();
      s.brain.interrupt();
    },
    mode: msg => s.brain.restart({ mode: msg.mode === 'deep' ? 'deep' : 'fast' }),
    newSession: () => {
      s.speaker.cancel();
      s.brain.newSession();
      s.hub.activity('system', serverText.activity.newConversation);
    },
    settings: msg => {
      const { language, ...settings } = msg.settings;
      Object.assign(s.settings, settings);
      if (isLanguage(language) && language !== s.settings.language) s.setLanguage(language);
      s.saveSettings();
      if (settings.maxParallel !== undefined) s.workers.pump();
      s.hub.broadcast({ type: 'settings', settings: s.settings });
      if (settings.voice || language) void s.voiceModels.ensure(s.settings.voice);
    },
    audioOut: (msg, ws) => {
      ws.wantsAudio = !!msg.on;
    },
    todo: async msg => {
      try {
        if (msg.op === 'add') await s.todos.add({ text: msg.text });
        if (msg.op === 'done') await s.todos.done(msg.id, msg.done !== false);
        if (msg.op === 'remove') await s.todos.remove(msg.id);
      } catch (e) {
        s.hub.activity('system', (e as Error).message);
      }
    },
    taskStop: msg => s.workers.stop(msg.id),
    taskQueue: msg => {
      try {
        if (msg.op === 'cancel') s.workers.cancel(msg.id);
        if (msg.op === 'bump') s.workers.bump(msg.id);
        if (msg.op === 'move') s.workers.move(msg.id, msg.before);
        if (msg.op === 'retry') s.workers.retry(msg.id);
        if (msg.op === 'force') s.workers.force(msg.id);
      } catch (e) {
        s.hub.activity('system', (e as Error).message);
      }
    },
    briefingSeen: (_msg, ws) => s.briefing.seen(ws),
    refresh: () => {
      for (const mod of s.modules) mod.refresh?.();
    },
  };
}

/** Offers a message to the modules in order until one handles it. */
export async function toModules(s: Services, msg: ModuleMessage, ws: Client): Promise<void> {
  for (const mod of s.modules) {
    try {
      if (mod.onMessage && (await mod.onMessage(msg, ws))) break;
    } catch (e) {
      s.hub.activity('system', (e as Error).message);
    }
  }
}
