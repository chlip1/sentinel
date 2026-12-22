import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';

import { touchIdMessage } from '@shared/protocol';
import type { TouchIdKey, TouchIdPurpose } from '@shared/protocol';

/** A stand-in for the Secure Enclave: a plain key, like one a program without the owner's finger could make. */
export function createTouchIdKey() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const key = randomBytes(300).toString('base64');
  const signed = (purpose: TouchIdPurpose, origin: string, challenge: string) =>
    sign('sha256', Buffer.from(touchIdMessage(purpose, origin, challenge)), privateKey).toString('base64');
  return {
    key,
    signed,
    create: (origin: string, challenge: string): TouchIdKey => ({
      publicKey: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
      key,
      signature: signed('enrol', origin, challenge),
    }),
  };
}
