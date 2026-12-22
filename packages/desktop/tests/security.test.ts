import { describe, expect, it } from 'vitest';

import { isAllowed, isOwnOrigin, isWebLink } from '../src/security';

const OWN = 'http://127.0.0.1:7770';
const mic = { permission: 'media', from: `${OWN}/`, mainFrame: true, media: ['audio'] };

describe('isOwnOrigin', () => {
  it('compares scheme, host and port', () => {
    expect(isOwnOrigin(`${OWN}/?preview`, OWN)).toBe(true);
    for (const other of [
      'http://127.0.0.1:7771/',
      'https://127.0.0.1:7770/',
      'http://localhost:7770/',
      'http://127.0.0.1:7770.evil.example/',
      'http://127.0.0.1:7770@evil.example/',
      'data:text/html,x',
      'nonsense',
      '',
      undefined,
    ])
      expect(isOwnOrigin(other, OWN)).toBe(false);
  });

  it('trusts nobody until the server is known', () => {
    expect(isOwnOrigin(OWN, null)).toBe(false);
  });
});

describe('isAllowed', () => {
  it('gives the microphone and copying to the window', () => {
    expect(isAllowed(mic, OWN)).toBe(true);
    expect(isAllowed({ ...mic, permission: 'clipboard-sanitized-write', media: undefined }, OWN)).toBe(true);
  });

  it('refuses the camera, other permissions, frames and foreign pages', () => {
    expect(isAllowed({ ...mic, media: ['audio', 'video'] }, OWN)).toBe(false);
    expect(isAllowed({ ...mic, media: ['unknown'] }, OWN)).toBe(false);
    expect(isAllowed({ ...mic, media: [] }, OWN)).toBe(false);
    expect(isAllowed({ ...mic, media: undefined }, OWN)).toBe(false);
    for (const permission of ['geolocation', 'notifications', 'display-capture', 'clipboard-read', 'openExternal'])
      expect(isAllowed({ ...mic, permission }, OWN)).toBe(false);
    expect(isAllowed({ ...mic, mainFrame: false }, OWN)).toBe(false);
    expect(isAllowed({ ...mic, from: 'https://evil.example/' }, OWN)).toBe(false);
    expect(isAllowed(mic, null)).toBe(false);
  });
});

it('opens only web links outside', () => {
  expect(isWebLink('https://example.com')).toBe(true);
  for (const address of ['file:///etc/passwd', 'javascript:alert(1)', 'ssh://host', 'nonsense'])
    expect(isWebLink(address)).toBe(false);
});
