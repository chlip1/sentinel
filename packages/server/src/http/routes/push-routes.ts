import { serverText } from '@shared/locales';
import type { PushKey, PushSubscribed, PushSubscribeRequest, PushUnsubscribeRequest } from '@shared/protocol';

import type { Services } from '../../app/services';
import { enabledNotice } from '../../push/notices';
import type { Route } from '../router';

const DEVICES = '/api/push/subscriptions';

/** Turning phone notifications on and off. Like the rest of the API, only for callers the guard lets in. */
export function pushRoutes(s: Services): Route[] {
  return [
    {
      method: 'GET',
      path: '/api/push',
      handle: ({ send }) => send(200, { publicKey: s.push.publicKey } satisfies PushKey),
    },
    {
      method: 'POST',
      path: DEVICES,
      handle: async ({ req, send, body }) => {
        const { subscription, confirm } = await body<Partial<PushSubscribeRequest>>();
        const { remote, login } = s.guard.who(req.headers);
        if (s.push.add(subscription, remote ? login : null)) s.hub.activity('system', serverText.activity.pushOn);
        const delivered = confirm ? await s.push.confirm(subscription!.endpoint, enabledNotice()) : null;
        send(200, { delivered } satisfies PushSubscribed);
      },
    },
    {
      method: 'DELETE',
      path: DEVICES,
      handle: async ({ send, url, body }) => {
        if (url.searchParams.get('all') === '1') s.push.clear();
        else s.push.remove((await body<PushUnsubscribeRequest>()).endpoint);
        s.hub.activity('system', serverText.activity.pushOff);
        send(200, 'ok');
      },
    },
  ];
}
