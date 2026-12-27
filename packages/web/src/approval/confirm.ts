import type { PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import { startAuthentication } from '@simplewebauthn/browser';

import type { Ceremony, TouchIdRequest } from '@shared/protocol';

import { fetchStatus, TouchIdError, wasCancelled } from '../terminal/api';

/** Always a POST, so the browser sends the `Origin` the server requires. */
async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`/api/approvals/${path}`, { method: 'POST', body: JSON.stringify(body) });
  if (!res.ok) throw new Error(await res.text());
  return res.json() as Promise<T>;
}

export type Way =
  | 'touchId'
  | 'passkey'
  /** This window cannot use a key: the desktop app without Touch ID, or 127.0.0.1. The address is in `url`. */
  | 'browser'
  /** There is no key for this window yet. */
  | 'addKey';

/** How the owner can approve in this window. */
export async function findWay(): Promise<{ way: Way; url: string }> {
  const app = window.sentinelDesktop;
  const [status, touchIdWorks] = await Promise.all([
    fetchStatus(),
    app?.terminal?.touchIdWorks().catch(() => false) ?? false,
  ]);
  const url = `${status.localUrl}/?preview`;
  if (touchIdWorks && status.touchId && app?.terminal?.approve) return { way: 'touchId', url };
  if (!status.enrolled || status.appOnly) return { way: 'addKey', url };
  return { way: app || !status.rpId ? 'browser' : 'passkey', url };
}

export async function approveWithPasskey(digest: string): Promise<void> {
  const { id, options } = await post<Ceremony<PublicKeyCredentialRequestOptionsJSON>>('passkey/start', { digest });
  await post('passkey/finish', { id, response: await startAuthentication({ optionsJSON: options }) });
}

export async function approveWithTouchId(digest: string, name: string): Promise<void> {
  const { challenge, key } = await post<TouchIdRequest>('touch-id/start', { digest });
  const answer = await window.sentinelDesktop!.terminal!.approve!(key, challenge, name);
  if ('failure' in answer) throw new TouchIdError(answer.failure);
  await post('touch-id/finish', { challenge, signature: answer.signature });
}

export const decline = (id: string): Promise<unknown> => post('decline', { id });
export const stop = (id: string): Promise<unknown> => post('stop', { id });

export const whatHappened = (e: unknown): 'cancelled' | 'touchId' | string =>
  wasCancelled(e) ? 'cancelled' : e instanceof TouchIdError ? 'touchId' : (e as Error).message;
