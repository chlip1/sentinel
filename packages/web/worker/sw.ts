import type { PushNotice, PushSubscribeRequest, PushSubscriptionData } from '@shared/protocol';

declare const self: ServiceWorkerGlobalScope;

interface SubscriptionChange extends ExtendableEvent {
  oldSubscription?: PushSubscription | null;
  newSubscription?: PushSubscription | null;
}

const ICON = '/icons/icon-192.png';

/**
 * The service worker only shows notifications. It has no `fetch` handler and stores nothing, so it can never serve an
 * old page, and a new version takes over at once instead of waiting for every window to close.
 */
self.addEventListener('install', () => void self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

function readNotice(data: PushMessageData | null): PushNotice {
  try {
    const { title, body, tag } = data?.json() as Partial<PushNotice>;
    return { title: title || 'Sentinel', body: body || '', tag: tag || 'sentinel' };
  } catch {
    return { title: 'Sentinel', body: '', tag: 'sentinel' };
  }
}

/** Every push shows something, even an unreadable one: iOS takes the permission away after silent ones. */
self.addEventListener('push', e => {
  const { title, body, tag } = readNotice(e.data);
  e.waitUntil(self.registration.showNotification(title, { body, tag, icon: ICON }));
});

async function openWindow() {
  const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  await (open ? open.focus() : self.clients.openWindow('/'));
}

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(openWindow());
});

/** The browser replaced the subscription on its own; the server drops the old one when it stops working. */
async function resubscribe(e: SubscriptionChange) {
  const options = e.oldSubscription?.options;
  const subscription =
    e.newSubscription ??
    (options?.applicationServerKey
      ? await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: options.applicationServerKey,
        })
      : null);
  if (!subscription) return;
  const request: PushSubscribeRequest = { subscription: subscription.toJSON() as PushSubscriptionData };
  await fetch('/api/push/subscriptions', { method: 'POST', body: JSON.stringify(request) });
}

self.addEventListener('pushsubscriptionchange', e =>
  (e as SubscriptionChange).waitUntil(resubscribe(e as SubscriptionChange))
);
