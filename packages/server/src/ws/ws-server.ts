import type { IncomingMessage, Server } from 'node:http';

import { WebSocketServer } from 'ws';
import type { RawData, WebSocket } from 'ws';

import { serverText } from '@shared/locales';

import type { Services } from '../app/services';
import type { Client } from '../hub/client';
import { TERMINAL_SOCKET } from '../terminal/terminal';
import type { Terminal } from '../terminal/terminal';
import { coreHandlers, toModules } from './handlers';
import { buildHello } from './hello';
import { parseClientMessage } from './validate';

const stamp = () => new Date().toISOString();
const hasLetters = (text: string) => text.replace(/[^\p{L}]/gu, '').length > 1;

/** Recognises a recorded utterance (a binary frame of 16 kHz float PCM) and passes it on as speech. */
async function onAudio(s: Services, ws: Client, data: RawData) {
  const via = ws.nextVia || 'ptt';
  ws.nextVia = null;
  s.hub.broadcast({ type: 'hearing' });
  try {
    const r = await s.speech.transcribe(data as Buffer);
    s.hub.broadcast({ type: 'stt', text: r.text, ms: r.ms });
    if (r.text && hasLetters(r.text)) s.conversation.userSay(r.text, via, ws);
  } catch (e) {
    s.hub.activity('system', serverText.activity.recognitionFailed((e as Error).message));
  }
}

/**
 * The window's live channel. The guard checks the handshake; a window from outside (Tailscale Serve) is logged.
 * Each connection gets the hello and the speech status, then sends JSON messages and binary audio. The terminal has a
 * socket of its own under another path, with stricter checks; nothing of it goes through this one.
 */
export function attachWebSocket(server: Server, s: Services, terminal: Terminal | null): WebSocketServer {
  const handlers = coreHandlers(s);
  const wss = new WebSocketServer({
    noServer: true,
    verifyClient: ({ req }: { req: IncomingMessage }) => {
      const denied = s.guard(req.headers);
      if (denied) console.warn(stamp(), `[guard] refused WebSocket: ${denied}`);
      return !denied;
    },
  });
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {});
    if (terminal && req.url === TERMINAL_SOCKET) return terminal.upgrade(req, socket, head);
    wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
  });
  wss.on('connection', (socket: WebSocket, req) => {
    const ws = socket as Client;
    s.hub.clients.add(ws);
    ws.wantsAudio = true;
    ws.nextVia = null;
    const from = s.guard.who(req.headers);
    ws.remote = from.remote;
    if (from.remote) {
      const who = `${from.login}${from.ip ? ` (${from.ip})` : ''}`;
      console.log(stamp(), `[remote] outside connection: ${who}, ${req.headers['user-agent'] || '?'}`);
      s.hub.activity('system', serverText.activity.remoteConnection(who));
    }
    ws.on('close', () => {
      s.hub.clients.delete(ws);
      if (from.remote) console.log(stamp(), `[remote] disconnected: ${from.login}`);
    });
    ws.send(JSON.stringify(buildHello(s)));
    void s.limits.tick();
    void s.speech.health().then(h => h && ws.send(JSON.stringify({ type: 'speech', ready: true, ...h })));
    ws.on('message', (data, isBinary) => {
      // One bad message must not take the server down: every failure is logged and the connection goes on.
      handleMessage(data, isBinary).catch((e: unknown) => {
        const reason = e instanceof Error ? e.message : String(e);
        console.error(stamp(), `[ws] message failed: ${reason}`);
        s.hub.activity('system', reason);
      });
    });
    async function handleMessage(data: RawData, isBinary: boolean) {
      if (isBinary) return onAudio(s, ws, data);
      const parsed = parseClientMessage(data.toString());
      if (!parsed.ok) {
        console.warn(stamp(), `[ws] dropped a message: ${parsed.reason}`);
        return;
      }
      const msg = parsed.msg;
      const handle = Object.hasOwn(handlers, msg.type)
        ? (handlers[msg.type as keyof typeof handlers] as (m: unknown, ws: Client) => unknown)
        : undefined;
      if (handle) await handle(msg, ws);
      else await toModules(s, msg, ws);
    }
  });
  return wss;
}
