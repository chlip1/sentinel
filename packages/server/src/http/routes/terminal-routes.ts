import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';

import { serverText } from '@shared/locales';
import type { TouchIdKey, UnlockStart } from '@shared/protocol';

import type { TerminalCaller } from '../../terminal/access';
import type { Terminal } from '../../terminal/terminal';
import type { Route } from '../router';

interface Finish<Response> {
  id: string;
  response: Response;
}

/**
 * Passkeys, Touch ID and unlocking the terminal. Everything is a POST, because browsers always send an `Origin` with it, also to
 * their own server, and the terminal answers nobody without one.
 */
export function terminalRoutes(terminal: Terminal): Route[] {
  const route = <Body>(path: string, handle: (caller: TerminalCaller, body: Body) => unknown): Route => ({
    method: 'POST',
    path: `/api/terminal/${path}`,
    handle: async ({ req, send, body }) => {
      const caller = terminal.access(req.headers);
      if ('denied' in caller) {
        terminal.refused(req, caller.denied);
        return send(403, caller.appOnly ? serverText.terminal.errors.onlyInApp : 'forbidden');
      }
      send(200, (await handle(caller, await body<Body>())) ?? {});
    },
  });
  return [
    route('status', caller => terminal.status(caller)),
    route('enrol/start', caller => terminal.startEnrol(caller)),
    route<Finish<RegistrationResponseJSON>>('enrol/finish', (caller, { id, response }) =>
      terminal.finishEnrol(caller, id, response)
    ),
    route<{ id: string }>('passkeys/remove', (caller, { id }) => terminal.removePasskey(caller, id)),
    route<UnlockStart>('unlock/start', (caller, body) => terminal.startUnlock(caller, body)),
    route<Finish<AuthenticationResponseJSON>>('unlock/finish', (caller, { id, response }) =>
      terminal.finishUnlock(caller, id, response)
    ),
    route('touch-id/enrol/start', caller => terminal.startTouchIdEnrol(caller)),
    route<{ challenge: string; key: TouchIdKey }>('touch-id/enrol/finish', (caller, { challenge, key }) =>
      terminal.finishTouchIdEnrol(caller, challenge, key)
    ),
    route('touch-id/unlock/start', caller => terminal.startTouchIdUnlock(caller)),
    route<{ challenge: string; signature: string }>('touch-id/unlock/finish', (caller, { challenge, signature }) =>
      terminal.finishTouchIdUnlock(caller, challenge, signature)
    ),
    route<{ token: string }>('reopen', (caller, { token }) => terminal.reopen(caller, token)),
    route('handoff/start', caller => terminal.startHandoff(caller)),
    route<{ secret: string }>('handoff/claim', (caller, { secret }) => terminal.claimHandoff(caller, secret)),
  ];
}
