import { webText } from '@shared/locales';
import type { PushSubscriptionData, Toast } from '@shared/protocol';

import { $ } from '../dom';
import { IOS } from '../env';
import { fetchPushKey, removePushSubscription, savePushSubscription } from '../net/api';
import { clientLog } from '../net/socket';
import { closeSettings } from '../ui/controls';
import { setChip } from '../ui/header';
import { toast } from '../ui/toasts';
import { fromBase64Url, pushStatus, toBase64Url } from './push-status';
import type { PushStatus } from './push-status';

/** Set while the user wants notifications, so a subscription the browser lost is made again. */
const WANTED_KEY = 'sentinel.push';
const text = webText.phone.push;

const supported =
  isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const standalone = () =>
  matchMedia('(display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone;

let subscription: PushSubscription | null = null;
/** Fetched ahead: iOS lets a page subscribe only right after a tap, with no waiting for the network in between. */
let serverKey: string | null = null;
let busy = false;

const status = (): PushStatus =>
  pushStatus({
    supported,
    ios: IOS,
    standalone: standalone(),
    permission: supported ? Notification.permission : 'default',
    subscribed: !!subscription,
  });

function render() {
  const now = status();
  setChip('pushChip', now === 'on' ? 'on' : now === 'blocked' || now === 'install' ? 'warm' : '', text.status[now]);
}

/** The settings menu covers the toasts on a phone, so it closes first. */
function explain(message: Toast) {
  closeSettings();
  toast(message);
}

const save = (s: PushSubscription, confirm = false) =>
  savePushSubscription({ subscription: s.toJSON() as PushSubscriptionData, confirm });

async function subscribe(key: string): Promise<PushSubscription> {
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromBase64Url(key) });
}

/** A subscription made for another server key gets nothing (e.g. after data/ was lost). */
function isForKey(s: PushSubscription, key: string): boolean {
  const used = s.options.applicationServerKey;
  return !used || toBase64Url(used) === key;
}

/**
 * Brings the browser, the server and the switch in step. `updateViaCache: 'none'` and `update()` make the phone ask
 * for the service worker again instead of taking it from its cache.
 */
async function sync() {
  const registration = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
  void registration.update().catch(() => {});
  serverKey = (await fetchPushKey()).publicKey;
  subscription = await registration.pushManager.getSubscription();
  if (subscription && !isForKey(subscription, serverKey)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  if (!subscription && localStorage.getItem(WANTED_KEY) && Notification.permission === 'granted')
    subscription = await subscribe(serverKey);
  if (subscription) await save(subscription);
}

async function enable() {
  if ((await Notification.requestPermission()) !== 'granted') {
    if (Notification.permission === 'denied') explain({ ...text.blocked, tone: 'amber' });
    return;
  }
  serverKey ??= (await fetchPushKey()).publicKey;
  subscription = await subscribe(serverKey);
  localStorage.setItem(WANTED_KEY, '1');
  const { delivered } = await save(subscription, true);
  if (!delivered) explain({ ...text.failed(text.notDelivered), tone: 'loss' });
}

async function disable() {
  localStorage.removeItem(WANTED_KEY);
  const old = subscription!;
  subscription = null;
  await old.unsubscribe();
  await removePushSubscription({ endpoint: old.endpoint });
}

/** Runs one change at a time; a failure is logged on the Mac and, after a tap, shown. */
async function run(change: () => Promise<void>, tapped: boolean) {
  if (busy) return;
  busy = true;
  try {
    await change();
  } catch (e) {
    const message = (e as Error)?.message || String(e);
    clientLog('push: ' + message);
    if (tapped) explain({ ...text.failed(message), tone: 'loss' });
  } finally {
    busy = false;
    render();
  }
}

function onTap() {
  const now = status();
  if (now === 'install' || now === 'blocked') return explain({ ...text[now], tone: 'amber' });
  if (now === 'unsupported') return explain({ ...text.failed(text.unsupported), tone: 'amber' });
  void run(now === 'on' ? disable : enable, true);
}

/**
 * The notifications switch in the phone's settings menu. Coming back to the app checks everything again, since the
 * permission can be changed in the phone's own settings.
 */
export function setupPush(): void {
  const row = document.createElement('div');
  row.className = 'srow';
  row.innerHTML = `<span class="sl">${text.label}</span><button class="pill" id="pushChip"><span class="dot"></span><span></span></button>`;
  $('alertChip').closest('.srow')!.after(row);
  render();
  $('pushChip').onclick = onTap;
  if (!supported) return;
  void run(sync, false);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void run(sync, false);
  });
}
