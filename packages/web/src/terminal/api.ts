import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';

import type {
  Ceremony,
  EnrolCeremony,
  Handoff,
  HandoffClaim,
  TerminalPass,
  TerminalStatus,
  TouchIdEnrolment,
  TouchIdFailure,
  TouchIdRequest,
  Unlocked,
  UnlockStart,
} from '@shared/protocol';

/** Always a POST: with it the browser sends the `Origin`, which the terminal requires. */
async function post<T>(path: string, body: unknown = {}): Promise<T> {
  const res = await fetch(`/api/terminal/${path}`, { method: 'POST', body: JSON.stringify(body) });
  if (!res.ok) throw new Error(await res.text());
  return res.json() as Promise<T>;
}

export const fetchStatus = (): Promise<TerminalStatus> => post('status');

export const startHandoff = (): Promise<Handoff> => post('handoff/start');

export const claimHandoff = (secret: string): Promise<HandoffClaim> => post('handoff/claim', { secret });

export const removePasskey = (id: string): Promise<unknown> => post('passkeys/remove', { id });

/** Another way in within an unlock that still holds. */
export const reopen = ({ token }: TerminalPass): Promise<Unlocked> => post('reopen', { token });

/** Asks for a passkey; there is no ticket when another window was unlocked. */
export async function unlock(request: UnlockStart = {}): Promise<Unlocked> {
  const { id, options } = await post<Ceremony<PublicKeyCredentialRequestOptionsJSON>>('unlock/start', request);
  const response = await startAuthentication({ optionsJSON: options });
  return post('unlock/finish', { id, response });
}

/** `confirm` gets the code to compare once the browser is done and the system prompt is about to show. */
export async function enrol(confirm: (code: string) => void): Promise<void> {
  const { id, code, options } = await post<EnrolCeremony<PublicKeyCredentialCreationOptionsJSON>>('enrol/start');
  const response = await startRegistration({ optionsJSON: options });
  confirm(code);
  await post('enrol/finish', { id, response });
}

export class TouchIdError extends Error {
  constructor(readonly failure: TouchIdFailure) {
    super(`Touch ID: ${failure}`);
  }
}

function made<T extends object>(answer: T | { failure: TouchIdFailure }): T {
  if ('failure' in answer) throw new TouchIdError(answer.failure);
  return answer;
}

const app = () => window.sentinelDesktop!.terminal!;

export async function unlockWithTouchId(): Promise<Unlocked> {
  const { challenge, key } = await post<TouchIdRequest>('touch-id/unlock/start');
  const { signature } = made(await app().sign(key, challenge));
  return post('touch-id/unlock/finish', { challenge, signature });
}

/** Like `enrol`: after `confirm` the system prompt is about to show. */
export async function enrolTouchId(confirm: (code: string) => void): Promise<void> {
  const { challenge, code } = await post<TouchIdEnrolment>('touch-id/enrol/start');
  const key = made(await app().createKey(challenge));
  confirm(code);
  await post('touch-id/enrol/finish', { challenge, key });
}

/** Refusing, waiting too long and having no matching passkey look the same in the browser. */
export const wasCancelled = (e: unknown): boolean =>
  e instanceof TouchIdError
    ? e.failure === 'cancelled'
    : e instanceof Error && ['NotAllowedError', 'AbortError'].includes(e.name);

export const readableCode = (code: string): string => code.replace(/^\d{3}/, '$& ');
