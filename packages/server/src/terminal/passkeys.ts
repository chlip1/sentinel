import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import type {
  AuthenticationResponseJSON,
  AuthenticatorTransport,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/server';

import { serverText } from '@shared/locales';
import type { Ceremony, EnrolCeremony } from '@shared/protocol';

import type { TerminalCaller } from './access';
import type { StoredPasskey } from './host';
import type { KeyStore } from './key-store';
import { OneTime, randomCode } from './one-time';

const CEREMONY_MS = 120_000;
/** ES256, EdDSA and RS256: what phones, computers and security keys make today, in every version of Node. */
const ALGORITHMS = [-7, -8, -257];

interface Pending {
  kind: 'enrol' | 'unlock';
  challenge: string;
  origin: string;
  rpId: string;
  login: string | null;
  code: string;
  /** What the signature is for, when it is more than this window: another window, or an action to approve. */
  subject: string | null;
}

/**
 * Passkeys that open the terminal: WebAuthn verified here, with a challenge used once, the exact origin of the page and
 * the user verified by the device (Face ID, Touch ID or its passcode). A new passkey counts only after the administrator
 * agrees in a system prompt, which is outside the reach of the page and of any agent.
 */
export class Passkeys {
  private readonly pending = new OneTime<Pending>(CEREMONY_MS);
  private readonly counters = new Map<string, number>();

  constructor(private readonly keys: KeyStore) {}

  private needRpId(caller: TerminalCaller): string {
    if (!caller.rpId) throw new Error(serverText.terminal.errors.address);
    return caller.rpId;
  }

  private take(kind: Pending['kind'], caller: TerminalCaller, id: unknown): Pending {
    const p = this.pending.take(id);
    if (!p || p.kind !== kind || p.origin !== caller.origin || p.login !== caller.login)
      throw new Error(serverText.terminal.errors.tooLate);
    return p;
  }

  async startEnrol(caller: TerminalCaller): Promise<EnrolCeremony<PublicKeyCredentialCreationOptionsJSON>> {
    const rpId = this.needRpId(caller);
    const options = await generateRegistrationOptions({
      rpName: 'Sentinel',
      rpID: rpId,
      userName: `Sentinel · ${rpId}`,
      excludeCredentials: this.keys.at(rpId).map(({ id }) => ({ id })),
      supportedAlgorithmIDs: ALGORITHMS,
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
    });
    const code = randomCode();
    const { challenge } = options;
    const { origin, login } = caller;
    const id = this.pending.add({ kind: 'enrol', challenge, origin, rpId, login, code, subject: null });
    return { id, code, options };
  }

  async finishEnrol(caller: TerminalCaller, id: unknown, response: RegistrationResponseJSON): Promise<StoredPasskey> {
    const p = this.take('enrol', caller, id);
    const { verified, registrationInfo } = await verifyRegistrationResponse({
      response,
      expectedChallenge: p.challenge,
      expectedOrigin: p.origin,
      expectedRPID: p.rpId,
      requireUserVerification: true,
      supportedAlgorithmIDs: ALGORITHMS,
    });
    if (!verified) throw new Error(serverText.terminal.errors.refused);
    const { credential, credentialBackedUp } = registrationInfo;
    const passkey: StoredPasskey = {
      id: credential.id,
      publicKey: Buffer.from(credential.publicKey).toString('base64url'),
      rpId: p.rpId,
      added: Date.now(),
      synced: credentialBackedUp,
      transports: credential.transports,
    };
    await this.keys.add(passkey, p.code);
    return passkey;
  }

  async startUnlock(
    caller: TerminalCaller,
    subject: string | null
  ): Promise<Ceremony<PublicKeyCredentialRequestOptionsJSON>> {
    const rpId = this.needRpId(caller);
    const known = this.keys.at(rpId);
    if (!known.length) throw new Error(serverText.terminal.errors.noPasskey);
    const options = await generateAuthenticationOptions({
      rpID: rpId,
      userVerification: 'required',
      allowCredentials: known.map(({ id, transports }) => ({ id, transports: transports as AuthenticatorTransport[] })),
    });
    const { challenge } = options;
    const { origin, login } = caller;
    return { id: this.pending.add({ kind: 'unlock', challenge, origin, rpId, login, code: '', subject }), options };
  }

  async finishUnlock(
    caller: TerminalCaller,
    id: unknown,
    response: AuthenticationResponseJSON
  ): Promise<{ passkey: StoredPasskey; subject: string | null }> {
    const p = this.take('unlock', caller, id);
    const passkey = this.keys.at(p.rpId).find(k => k.id === response?.id);
    if (!passkey) throw new Error(serverText.terminal.errors.unknownPasskey);
    const { verified, authenticationInfo } = await verifyAuthenticationResponse({
      response,
      expectedChallenge: p.challenge,
      expectedOrigin: p.origin,
      expectedRPID: p.rpId,
      requireUserVerification: true,
      credential: {
        id: passkey.id,
        publicKey: new Uint8Array(Buffer.from(passkey.publicKey, 'base64url')),
        counter: this.counters.get(passkey.id) ?? 0,
      },
    });
    if (!verified) throw new Error(serverText.terminal.errors.refused);
    this.counters.set(passkey.id, authenticationInfo.newCounter);
    return { passkey, subject: p.subject };
  }
}
