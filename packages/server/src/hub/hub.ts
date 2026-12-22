import type { ActivityItem, ActivityKind, ToastTone } from '@shared/protocol';

import type { Broadcast } from '../modules/types';
import { isOpen } from './client';
import type { Client } from './client';

const FEED_SIZE = 80;

/** Connected windows, broadcasting to all of them and the recent activity feed shown in the work log tab. */
export class Hub {
  readonly clients = new Set<Client>();
  readonly feed: ActivityItem[] = [];

  broadcast(msg: Broadcast): void {
    const data = JSON.stringify(msg);
    for (const ws of this.clients) if (isOpen(ws)) ws.send(data);
  }

  activity(kind: ActivityKind, text: string): void {
    const item: ActivityItem = { at: Date.now(), kind, text };
    this.feed.push(item);
    if (this.feed.length > FEED_SIZE) this.feed.shift();
    this.broadcast({ type: 'activity', item });
  }

  toast(title: string, text: string, tone: ToastTone = 'amber', agent?: string | null): void {
    this.broadcast(
      agent === undefined ? { type: 'toast', title, text, tone } : { type: 'toast', title, text, agent, tone }
    );
  }
}
