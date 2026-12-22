import { createHash, createPublicKey, verify } from 'node:crypto';
import type { KeyObject } from 'node:crypto';

import { serverText } from '@shared/locales';
import { TOUCH_ID, touchIdMessage } from '@shared/protocol';
import type { TouchIdEnrolment, TouchIdKey, TouchIdPurpose, TouchIdRequest } from '@shared/protocol';

import type { TerminalCaller } from './access';
import type { StoredPasskey } from './host';
import type { KeyStore } from './key-store';
import { OneTime, randomCode } from './one-time';

const CEREMONY_MS = 120_000;
/** The Secure Enclave makes about 400 bytes. */
const ENCRYPTED_KEY = /^[A-Za-z0-9+/]{100,4000}={0,2}$/;

interface Pending {
  purpose: TouchIdPurpose;
  origin: string;
  code: string;
  /** The action to approve. */
  subject: string | null;
}

/** What the key signs besides its own enrolment. */
type Signed = Exclude<TouchIdPurpose, 'enrol'>;

function readPublicKey(base64: unknown): KeyObject {
  try {
    const key = createPublicKey({ key: Buffer.from(String(base64), 'base64'), format: 'der', type: 'spki' });
    if (key.asymmetricKeyDetails?.namedCurve === 'prime256v1') return key;
  } catch {}
  throw new Error(serverText.terminal.errors.refused);
}

/**
 * The key of the desktop app, which cannot use passkeys. It is made in the Secure Enclave, which signs only after Touch
 * ID or the password of the Mac, so neither the app nor a program that copied the encrypted key can sign alone. Here is
 * the other side: a challenge used once, tied to the origin, and a public key the administrator agreed to.
 */
export class TouchId {
  private readonly pending = new OneTime<Pending>(CEREMONY_MS);

  constructor(private readonly keys: KeyStore) {}

  private take(purpose: TouchIdPurpose, caller: TerminalCaller, challenge: unknown): Pending {
    const p = this.pending.take(challenge);
    if (!p || p.purpose !== purpose || p.origin !== caller.origin) throw new Error(serverText.terminal.errors.tooLate);
    return p;
  }

  private check(purpose: TouchIdPurpose, origin: string, challenge: string, publicKey: string, signature: unknown) {
    const message = Buffer.from(touchIdMessage(purpose, origin, challenge));
    if (!verify('sha256', message, readPublicKey(publicKey), Buffer.from(String(signature), 'base64')))
      throw new Error(serverText.terminal.errors.refused);
  }

  startEnrol({ origin }: TerminalCaller): TouchIdEnrolment {
    const code = randomCode();
    return { challenge: this.pending.add({ purpose: 'enrol', origin, code, subject: null }), code };
  }

  async finishEnrol(caller: TerminalCaller, challenge: string, made: TouchIdKey): Promise<StoredPasskey> {
    const p = this.take('enrol', caller, challenge);
    if (!ENCRYPTED_KEY.test(String(made?.key))) throw new Error(serverText.terminal.errors.refused);
    this.check('enrol', p.origin, challenge, made.publicKey, made.signature);
    const { publicKey, key: encryptedKey } = made;
    const id = createHash('sha256').update(Buffer.from(publicKey, 'base64')).digest('base64url');
    const key = { id, publicKey, encryptedKey, rpId: TOUCH_ID, added: Date.now(), synced: false };
    await this.keys.add(key, p.code);
    return key;
  }

  start({ origin }: TerminalCaller, purpose: Signed, subject: string | null = null): TouchIdRequest {
    const [key] = this.keys.at(TOUCH_ID);
    if (!key?.encryptedKey) throw new Error(serverText.terminal.errors.noTouchId);
    return { challenge: this.pending.add({ purpose, origin, code: '', subject }), key: key.encryptedKey };
  }

  finish(
    caller: TerminalCaller,
    purpose: Signed,
    challenge: string,
    signature: unknown
  ): { passkey: StoredPasskey; subject: string | null } {
    const p = this.take(purpose, caller, challenge);
    const [key] = this.keys.at(TOUCH_ID);
    if (!key) throw new Error(serverText.terminal.errors.noTouchId);
    this.check(purpose, p.origin, challenge, key.publicKey, signature);
    return { passkey: key, subject: p.subject };
  }
}
