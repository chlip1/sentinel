import { desktopText } from '@shared/locales';
import { touchIdMessage } from '@shared/protocol';
import type { DesktopTerminal, TerminalPass, TouchIdPurpose } from '@shared/protocol';

import type { TouchIdDevice } from './platform/touch-id';

const CHALLENGE = /^[\w-]{43}$/;
const ENCRYPTED_KEY = /^[A-Za-z0-9+/]{100,4000}={0,2}$/;

const MAX_NAME = 60;
/** The name comes from the page and goes into a system prompt. */
const oneLine = (name: string) =>
  name
    .replace(/[\p{C}\s]+/gu, ' ')
    .trim()
    .slice(0, MAX_NAME);

export interface TerminalHelpOptions {
  /** `null` where the system has no Secure Enclave. */
  device: TouchIdDevice | null;
  /** The server's origin, or `null` until it is known. */
  origin(): string | null;
  /** The owner is looking at the window, so a prompt is no surprise. */
  inFront(): boolean;
}

/**
 * The app's side of unlocking the terminal. The page only passes the challenge on: the origin in the signed message comes
 * from the app, and there is one prompt at a time, only over a window in front.
 */
export function terminalHelp({ device, origin, inFront }: TerminalHelpOptions): Required<DesktopTerminal> {
  let asking = false;
  let kept: { origin: string; pass: TerminalPass } | null = null;

  const ask = async <T>(
    purpose: TouchIdPurpose,
    challenge: unknown,
    run: (d: TouchIdDevice, m: string) => Promise<T>
  ) => {
    const home = origin();
    if (!device || !home) return { failure: 'unavailable' as const };
    if (asking || !inFront() || typeof challenge !== 'string' || !CHALLENGE.test(challenge))
      return { failure: 'failed' as const };
    asking = true;
    try {
      return await run(device, touchIdMessage(purpose, home, challenge));
    } finally {
      asking = false;
    }
  };

  const signWith = (purpose: TouchIdPurpose, key: string, challenge: string, reason: string) =>
    ask(purpose, challenge, async (d, message) =>
      ENCRYPTED_KEY.test(key) ? d.sign(key, message, reason) : { failure: 'failed' as const }
    );

  return {
    touchIdWorks: () => device?.works() ?? Promise.resolve(false),
    createKey: challenge => ask('enrol', challenge, (d, message) => d.create(message, desktopText.touchId.enrol)),
    sign: (key, challenge) => signWith('unlock', key, challenge, desktopText.touchId.unlock),
    approve: (key, challenge, name) =>
      signWith('approve', key, challenge, desktopText.touchId.approve(oneLine(String(name)))),
    remember: pass => {
      const home = origin();
      kept = pass && home ? { origin: home, pass } : null;
    },
    recall: () => Promise.resolve(kept && kept.origin === origin() && kept.pass.until > Date.now() ? kept.pass : null),
  };
}
