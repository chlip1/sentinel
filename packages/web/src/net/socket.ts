import type { ClientMessage, ServerMessage } from '@shared/protocol';

export interface SocketHooks {
  onMessage(msg: ServerMessage): void;
  onAudio(frame: ArrayBuffer): void;
  onOpen(): void;
  onClose(): void;
}

const RECONNECT_MS = 1200;

let ws: WebSocket | undefined;

/** Connects to the server and reconnects after a drop. Over HTTPS (Tailscale Serve) it must be wss://. */
export function connect(hooks: SocketHooks): void {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
  ws.binaryType = 'arraybuffer';
  ws.onmessage = e =>
    typeof e.data === 'string'
      ? hooks.onMessage(JSON.parse(e.data) as ServerMessage)
      : hooks.onAudio(e.data as ArrayBuffer);
  ws.onclose = () => {
    hooks.onClose();
    setTimeout(() => connect(hooks), RECONNECT_MS);
  };
  ws.onopen = () => hooks.onOpen();
}

/** Sends a message when connected; dropped otherwise. */
export const send = (msg: ClientMessage): void => {
  if (ws?.readyState === 1) ws.send(JSON.stringify(msg));
};

/** Sends a recorded utterance (16 kHz float PCM). */
export const sendBinary = (data: ArrayBuffer): void => ws?.send(data);

/** A line in the server log (data/sentinel.log), for debugging the microphone on a phone. */
export const clientLog = (text: unknown): void => send({ type: 'clientLog', text: String(text).slice(0, 500) });
