import type { AuthenticationResponseJSON } from '@simplewebauthn/server';

import { serverText } from '@shared/locales';
import type { ApprovalRequest, ApprovalStart } from '@shared/protocol';

import type { Approvals } from '../../approvals/approvals';
import type { TerminalCaller } from '../../terminal/access';
import type { Route } from '../router';

const PATH = '/api/approvals';
/** How much of the output the brain reads. */
const TOLD_CHARS = 8000;

/** Asking and looking, for the brain's tools. Nothing here can approve. */
export function approvalRequestRoutes(approvals: Approvals): Route[] {
  return [
    {
      method: 'GET',
      path: PATH,
      handle: ({ send }) => {
        const a = approvals.current();
        if (!a) return send(200, serverText.approvals.none);
        const { name, state, error, code, steps, output } = a;
        send(200, {
          ...{ name, state, meaning: serverText.approvals.states[state], error, code, steps },
          output: output.slice(-TOLD_CHARS),
        });
      },
    },
    {
      method: 'POST',
      path: PATH,
      handle: async ({ send, body }) => {
        const { name } = approvals.request((await body<Partial<ApprovalRequest>>()).action);
        send(200, serverText.approvals.requested(name));
      },
    },
  ];
}

/** The owner's side. Always a POST from a page of this server, checked like the terminal's: no `Origin`, no approval. */
export function approvalRoutes(approvals: Approvals): Route[] {
  const route = <Body>(path: string, handle: (caller: TerminalCaller, body: Body) => unknown): Route => ({
    method: 'POST',
    path: `${PATH}/${path}`,
    handle: async ({ req, send, body }) => {
      const caller = approvals.access(req.headers);
      if ('denied' in caller) {
        approvals.refused(req, caller.denied);
        return send(403, caller.appOnly ? serverText.terminal.errors.onlyInApp : 'forbidden');
      }
      send(200, (await handle(caller, await body<Body>())) ?? {});
    },
  });
  return [
    route<ApprovalStart>('passkey/start', (caller, { digest }) => approvals.startPasskey(caller, digest)),
    route<{ id: string; response: AuthenticationResponseJSON }>('passkey/finish', (caller, { id, response }) =>
      approvals.finishPasskey(caller, id, response)
    ),
    route<ApprovalStart>('touch-id/start', (caller, { digest }) => approvals.startTouchId(caller, digest)),
    route<{ challenge: string; signature: string }>('touch-id/finish', (caller, { challenge, signature }) =>
      approvals.finishTouchId(caller, challenge, signature)
    ),
    route<{ id: string }>('decline', (caller, { id }) => approvals.decline(caller, id)),
    route<{ id: string }>('stop', (caller, { id }) => approvals.stop(caller, id)),
  ];
}
