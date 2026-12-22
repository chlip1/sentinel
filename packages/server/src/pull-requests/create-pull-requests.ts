import { serverText } from '@shared/locales';
import type { PullRequestItem } from '@shared/protocol';

import type { Services } from '../app/services';
import type { Approvals } from '../approvals/approvals';
import { pullRequestNotice } from '../push/notices';
import { runGh } from './gh';
import type { GhRunner } from './gh';
import { PullRequests } from './pull-requests';

type NotifyMac = (title: string, text: string) => void;

/**
 * The work log, a toast, macOS and the phones learn that a review is wanted or the checks failed. Which pull request,
 * never what it changes; the phones not even its title.
 */
function announce(s: Services, notifyMac: NotifyMac, kind: 'review' | 'ci', item: PullRequestItem): void {
  const text = serverText.pullRequests.notice;
  const line = text[kind](item.repo, item.number, item.author);
  s.hub.activity('task', `${line} · ${item.title}`);
  s.hub.toast(text.title, `${line} · ${item.title}`, kind === 'ci' ? 'loss' : 'amber');
  notifyMac(text.title, `${line}: ${item.title}`);
  void s.push.send(pullRequestNotice(line, `${item.repo}#${item.number}-${kind}`));
}

/**
 * The panel, or `null` when `pullRequests.enabled` is `false`. On by default: it shows once `gh` turns out to be there
 * and signed in, and reads the configured repositories, or without them searches everything the account can reach.
 */
export function createPullRequests(
  s: Services,
  dataDir: string,
  approvals: Approvals | null,
  notifyMac: NotifyMac,
  gh: GhRunner = runGh
): PullRequests | null {
  const { pullRequests: config } = s.config;
  if (config.enabled === false) return null;
  const prs = new PullRequests({
    config,
    agents: s.config.agents,
    brainModel: s.config.brain.deep.model,
    store: s.store,
    dataDir,
    gh,
    startTask: ({ prompt, title, agent, model, dir, label, quiet }) =>
      s.workers.start(
        { prompt, title, ...(agent && { agent }), ...(model && { model }) },
        { dir, label, readOnly: true, quiet }
      ),
    offer: approvals && (action => approvals.offer(action)),
    hooks: {
      changed: data => s.hub.broadcast({ type: 'pullRequests', data }),
      notify: (kind, item) => announce(s, notifyMac, kind, item),
      log: line => console.log(new Date().toISOString(), line),
    },
  });
  s.workers.on('finished', w => prs.finished(w));
  return prs;
}
