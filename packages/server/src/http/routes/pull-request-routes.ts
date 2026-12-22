import { serverText } from '@shared/locales';
import type { PullRequestActRequest, PullRequestReviewRequest } from '@shared/protocol';

import type { PullRequests } from '../../pull-requests/pull-requests';
import type { TerminalAccess } from '../../terminal/access';
import type { Route } from '../router';

const PATH = '/api/pull-requests';

/**
 * Reading for anybody the guard lets in. Starting a review or asking for an approval only from a page of this server,
 * checked like the terminal: the brain's tools and `curl` send no `Origin`.
 */
export function pullRequestRoutes(prs: PullRequests, access: TerminalAccess): Route[] {
  const fromWindow = <Body>(path: string, handle: (body: Partial<Body>) => Promise<unknown>): Route => ({
    method: 'POST',
    path: `${PATH}/${path}`,
    handle: async ({ req, send, body }) => {
      const caller = access(req.headers);
      if ('denied' in caller) {
        console.warn(new Date().toISOString(), `[pull-requests] refused ${req.url}: ${caller.denied}`);
        return send(403, 'forbidden');
      }
      send(200, await handle(await body<Partial<Body>>()));
    },
  });
  return [
    { method: 'GET', path: PATH, handle: ({ send }) => send(200, prs.visible()) },
    {
      method: 'GET',
      path: `${PATH}/detail`,
      handle: async ({ url, send }) =>
        send(200, await prs.detail(url.searchParams.get('repo'), Number(url.searchParams.get('number')))),
    },
    {
      method: 'POST',
      path: `${PATH}/refresh`,
      handle: async ({ send }) => {
        await prs.refreshSoon();
        send(200, prs.visible());
      },
    },
    {
      method: 'GET',
      path: `${PATH}/reviews`,
      handle: ({ url, send }) =>
        send(200, prs.reviews(url.searchParams.get('repo'), Number(url.searchParams.get('number')))),
    },
    fromWindow<PullRequestReviewRequest>('review', async ({ repo, number, kind }) => {
      const tasks = await prs.review(repo, number, kind);
      return { tasks: tasks.map(t => t.id), message: serverText.pullRequests.reviewsStarted(tasks.length) };
    }),
    fromWindow<PullRequestActRequest>('act', body => prs.act(body)),
  ];
}
