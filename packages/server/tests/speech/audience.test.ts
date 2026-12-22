import { describe, expect, it, vi } from 'vitest';

import type { Client } from '../../src/hub/client';
import { Audience } from '../../src/speech/audience';

const client = (remote = false) => ({ readyState: 1, remote, wantsAudio: true, nextVia: null }) as unknown as Client;

describe('Audience', () => {
  it('speaks to every window before anyone asked', () => {
    const a = client();
    const b = client();
    expect(new Audience(new Set([a, b])).targets(false)).toEqual([a, b]);
  });

  it('sends a reply only to the window that asked', () => {
    const mac = client();
    const phone = client(true);
    const audience = new Audience(new Set([mac, phone]));
    audience.asked(phone);
    expect(audience.targets(true)).toEqual([phone]);
    expect(audience.targets(false)).toEqual([phone]);
  });

  it('stays silent when a phone that asked has gone, and speaks everywhere after 15 minutes', () => {
    vi.useFakeTimers();
    const mac = client();
    const phone = client(true);
    const clients = new Set([mac, phone]);
    const audience = new Audience(clients);
    audience.asked(phone);
    clients.delete(phone);
    expect(audience.targets(true)).toEqual([]);
    expect(audience.targets(false)).toEqual([]);
    vi.advanceTimersByTime(15 * 60_000 + 1);
    expect(audience.targets(false)).toEqual([mac]);
    vi.useRealTimers();
  });

  it('falls back to every window when the Mac window that asked has gone', () => {
    const mac = client();
    const other = client();
    const clients = new Set([mac, other]);
    const audience = new Audience(clients);
    audience.asked(mac);
    clients.delete(mac);
    expect(audience.targets(false)).toEqual([other]);
  });
});
