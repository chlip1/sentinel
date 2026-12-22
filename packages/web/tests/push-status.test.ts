import { describe, expect, it } from 'vitest';

import { fromBase64Url, pushStatus, toBase64Url } from '../src/mobile/push-status';
import type { PushFacts } from '../src/mobile/push-status';

const facts = (extra: Partial<PushFacts>): PushFacts => ({
  supported: true,
  ios: true,
  standalone: true,
  permission: 'default',
  subscribed: false,
  ...extra,
});

describe('pushStatus', () => {
  it('asks for the Home Screen first in Safari on iOS', () => {
    expect(pushStatus(facts({ supported: false, standalone: false }))).toBe('install');
    expect(pushStatus(facts({ supported: false }))).toBe('unsupported');
    expect(pushStatus(facts({ supported: false, ios: false, standalone: false }))).toBe('unsupported');
  });

  it('follows the permission and the subscription', () => {
    expect(pushStatus(facts({}))).toBe('off');
    expect(pushStatus(facts({ permission: 'granted' }))).toBe('off');
    expect(pushStatus(facts({ permission: 'granted', subscribed: true }))).toBe('on');
    expect(pushStatus(facts({ permission: 'denied', subscribed: true }))).toBe('blocked');
  });
});

it('converts keys to base64url and back', () => {
  const bytes = new Uint8Array([4, 251, 255, 190, 0]);
  expect(toBase64Url(bytes.buffer)).toBe('BPv_vgA');
  expect(fromBase64Url('BPv_vgA')).toEqual(bytes);
});
