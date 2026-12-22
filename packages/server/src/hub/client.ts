import type { WebSocket } from 'ws';

import type { Via } from '@shared/protocol';

/** A connected window: the socket plus what the server tracks about it. */
export type Client = WebSocket & {
  /** False while a phone has the page in the background; nothing is spoken to it then. */
  wantsAudio: boolean;
  /** Came in from outside (Tailscale Serve), not from this Mac. */
  remote: boolean;
  /** How the next binary audio frame was recorded (`audioMeta`). */
  nextVia: Via | null;
};

export const isOpen = (ws: WebSocket): boolean => ws.readyState === 1;
