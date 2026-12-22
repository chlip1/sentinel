import { mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createReceiver, readVapid } from '../../../../e2e/fixtures/push-receiver.mjs';
import { isPushService } from '../../src/push/deliver';
import type { PushRequest } from '../../src/push/deliver';
import { PushService } from '../../src/push/push-service';
import { createStore } from '../../src/store/json-store';
import { memoryStore } from '../helpers';

const NOTICE = { title: 'Coder', body: 'A fix', tag: 'task-1' };

/** A service with a scripted push service: each delivery takes the next status (an Error is thrown). */
function setup({ statuses = [] as (number | Error)[], store = memoryStore(), allowLogins = ['me@example.com'] } = {}) {
  const sent: PushRequest[] = [];
  const push = new PushService({
    store,
    contact: 'mailto:sentinel@example.com',
    allowLogins,
    retryMs: [1, 1],
    deliver: async request => {
      sent.push(request);
      const next = statuses.shift() ?? 201;
      if (next instanceof Error) throw next;
      return next;
    },
  });
  return { push, sent, store };
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => void vi.restoreAllMocks());

describe('PushService', () => {
  it('encrypts for the phone and signs with the VAPID key', async () => {
    const { push, sent } = setup();
    const phone = createReceiver();
    push.add(phone.subscription, null);
    await push.send(NOTICE);
    expect(sent).toHaveLength(1);
    const { endpoint, headers, body } = sent[0]!;
    expect(endpoint).toBe(phone.subscription.endpoint);
    expect(body.toString('latin1')).not.toContain('Coder');
    expect(phone.decrypt(body)).toEqual(NOTICE);
    expect(headers).toMatchObject({ 'Content-Encoding': 'aes128gcm', Urgency: 'high', TTL: '43200' });
    const vapid = readVapid(headers.Authorization!);
    expect(vapid).toMatchObject({
      key: push.publicKey,
      aud: 'https://web.push.apple.com',
      sub: 'mailto:sentinel@example.com',
    });
  });

  it('keeps its keys and phones across restarts, readable only by the owner', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sentinel-push-'));
    const options = { store: createStore(dir) as never, allowLogins: ['me@example.com'] };
    const first = setup(options).push;
    first.add(createReceiver().subscription, 'me@example.com');
    const second = setup(options).push;
    expect([second.publicKey, second.count]).toEqual([first.publicKey, 1]);
    for (const f of ['push-keys.json', 'push.json']) expect(statSync(join(dir, f)).mode & 0o777).toBe(0o600);
  });

  it('forgets phones when the keys are lost, and those whose login is no longer allowed', () => {
    const { push, store } = setup();
    push.add(createReceiver().subscription, 'me@example.com');
    push.add(createReceiver().subscription, null);
    expect(setup({ store, allowLogins: [] }).push.count).toBe(1);
    delete store.files['push-keys.json'];
    expect(setup({ store }).push.count).toBe(0);
  });

  it('knows a phone it already has and keeps at most ten', () => {
    const { push } = setup();
    const { subscription } = createReceiver();
    expect([push.add(subscription, null), push.add(subscription, null), push.count]).toEqual([true, false, 1]);
    for (let i = 0; i < 12; i++) push.add(createReceiver().subscription, null);
    expect(push.count).toBe(10);
  });

  it.each([404, 410])('drops a subscription that is gone (%i)', async status => {
    const { push, sent } = setup({ statuses: [status] });
    push.add(createReceiver().subscription, null);
    await push.send(NOTICE);
    expect([sent.length, push.count]).toEqual([1, 0]);
  });

  it('tries again after a passing failure, not after a refusal', async () => {
    const passing = setup({ statuses: [new Error('offline'), 503, 201] });
    passing.push.add(createReceiver().subscription, null);
    await passing.push.send(NOTICE);
    expect(passing.sent).toHaveLength(3);

    const refused = setup({ statuses: [403] });
    refused.push.add(createReceiver().subscription, null);
    await refused.push.send(NOTICE);
    expect([refused.sent.length, refused.push.count]).toEqual([1, 1]);
  });

  it('confirms with one attempt', async () => {
    const { push, sent } = setup({ statuses: [503] });
    const { subscription } = createReceiver();
    push.add(subscription, null);
    expect(await push.confirm(subscription.endpoint, NOTICE)).toBe(false);
    expect(await push.confirm(subscription.endpoint, NOTICE)).toBe(true);
    expect(sent).toHaveLength(2);
  });

  it('refuses malformed subscriptions', () => {
    const { push } = setup();
    const { subscription } = createReceiver();
    const bad = [
      undefined,
      {},
      { ...subscription, endpoint: 'http://127.0.0.1:7770/api/tasks' },
      { ...subscription, keys: { p256dh: 'x', auth: 'y' } },
    ];
    for (const raw of bad) expect(() => push.add(raw as never, null)).toThrow();
    expect(push.count).toBe(0);
  });
});

describe('isPushService', () => {
  it('knows the push services and nothing else', () => {
    for (const url of [
      'https://web.push.apple.com/abc',
      'https://fcm.googleapis.com/fcm/send/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://db5p.notify.windows.com/w/?token=abc',
    ])
      expect(isPushService(url)).toBe(true);
    for (const url of [
      'http://web.push.apple.com/abc',
      'https://web.push.apple.com:8443/abc',
      'https://web.push.apple.com.evil.example/abc',
      'https://evilpush.apple.com/abc',
      'https://web.push.apple.com@evil.example/abc',
      'https://127.0.0.1/',
      'nonsense',
    ])
      expect(isPushService(url)).toBe(false);
  });
});
