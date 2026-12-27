import { language, serverText } from '@shared/locales';
import type { Approval } from '@shared/protocol';

import type { Services } from '../app/services';
import { approvalNotice } from '../push/notices';
import type { TerminalAccess } from '../terminal/access';
import type { TerminalHost } from '../terminal/host';
import { Approvals } from './approvals';

const TOAST = { done: 'gain', failed: 'loss', interrupted: 'loss' } as const;

type NotifyMac = (title: string, text: string) => void;

/** A ready plan and the end are announced everywhere, also on the phone; the steps in between only in the work log. */
function announce(s: Services, notifyMac: NotifyMac, a: Approval): void {
  const text = serverText.approvals;
  const label = text.states[a.state];
  s.hub.activity('task', `${a.name} · ${label}${a.error ? ` · ${a.error}` : ''}`);
  if (a.state === 'preparing' || a.state === 'running') return;
  s.conversation.note(text.note(a.name, label));
  if (a.state === 'declined' || a.state === 'expired') return;
  if (!s.brain.busy) s.speaker.say(text.spoken(a.name, label));
  const until =
    a.expires && new Date(a.expires).toLocaleTimeString(language.tag, { hour: '2-digit', minute: '2-digit' });
  const line = until ? text.notice.waiting(a.name, until) : text.notice.ended(a.name, label);
  if (!until) s.hub.toast(a.name, label, TOAST[a.state as keyof typeof TOAST] ?? 'amber');
  notifyMac(text.notice.title, line);
  void s.push.send(approvalNotice(line));
}

/**
 * Approvals, or `null` when nothing needs them (no actions in the configuration and no pull requests panel) or there is
 * no terminal: its keys are the only ones the owner can approve with. `ended` hears of every request that has ended.
 */
export function createApprovals(
  s: Services,
  dataDir: string,
  host: TerminalHost | null,
  notifyMac: NotifyMac,
  access: TerminalAccess,
  ended: (approval: Approval) => void = () => {}
): Approvals | null {
  const forPullRequests = s.config.pullRequests.enabled !== false;
  const configured = Object.keys(s.config.approvals.actions).length > 0;
  if (!configured && !forPullRequests) return null;
  if (!host) {
    if (configured) console.warn('[approvals] off: they need the keys of the terminal (terminal.enabled)');
    return null;
  }
  const approvals = new Approvals({
    config: s.config.approvals,
    guard: s.guard,
    access,
    host,
    store: s.store,
    dataDir,
    hooks: {
      changed: approval => s.hub.broadcast({ type: 'approval', approval }),
      output: (id, text) => s.hub.broadcast({ type: 'approvalOutput', id, text }),
      moved: approval => {
        announce(s, notifyMac, approval);
        if (!['preparing', 'waiting', 'running'].includes(approval.state)) ended(approval);
      },
      interrupted: name => {
        const text = serverText.approvals.notice.interrupted(name);
        s.hub.activity('system', text);
        s.conversation.note(text);
        notifyMac(serverText.approvals.notice.title, text);
        void s.push.send(approvalNotice(text));
      },
    },
  });
  return approvals.actions.size || forPullRequests ? approvals : null;
}
