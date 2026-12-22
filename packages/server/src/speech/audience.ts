import type { Client } from '../hub/client';
import { isOpen } from '../hub/client';

const ASKER_FRESH_MS = 15 * 60_000;

/**
 * Who hears the voice. A reply goes only to the window that asked, so a question from the phone does not speak
 * from the Mac's speakers at home and the other way round. Messages nobody asked for (reminders, finished tasks,
 * alerts) go to the window that asked within the last 15 minutes if it is still connected; when that was a
 * window from outside that has gone, to nobody (the message stays on screen); otherwise to every window.
 */
export class Audience {
  private asker: { ws: Client; at: number } | null = null;

  constructor(private readonly clients: Set<Client>) {}

  asked(ws: Client): void {
    this.asker = { ws, at: Date.now() };
  }

  targets(reply: boolean): Client[] {
    const all = [...this.clients];
    if (!this.asker) return all;
    const alive = this.clients.has(this.asker.ws) && isOpen(this.asker.ws);
    if (reply) return alive ? [this.asker.ws] : [];
    if (Date.now() - this.asker.at > ASKER_FRESH_MS) return all;
    if (alive) return [this.asker.ws];
    return this.asker.ws.remote ? [] : all;
  }
}
