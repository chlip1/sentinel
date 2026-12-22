import { generateRequestDetails, generateVAPIDKeys } from 'web-push';

import type { PushNotice, PushSubscriptionData } from '@shared/protocol';

import type { JsonStore } from '../store/json-store';
import { sleep } from '../util/text';
import { isPushService } from './deliver';
import type { Deliver } from './deliver';

const KEYS_FILE = 'push-keys.json';
const DEVICES_FILE = 'push.json';
const OWNER_ONLY = 0o600;
const MAX_DEVICES = 10;
/** How long the push service keeps a message for a phone that is off. */
const TTL_S = 12 * 3600;
const RETRY_MS = [5_000, 30_000];

interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

interface Device extends PushSubscriptionData {
  /** The Tailscale login it was added with; `null` for a window on this Mac. */
  login: string | null;
  added: number;
}

export interface PushOptions {
  store: JsonStore;
  /** Contact address push services require in every request (`mailto:` or `https:`). */
  contact: string;
  /** Logins let in from outside; a device added with any other login gets nothing. */
  allowLogins: string[];
  deliver: Deliver;
  retryMs?: number[];
}

const byteLength = (base64url: unknown) =>
  typeof base64url === 'string' && /^[\w-]+=*$/.test(base64url) ? Buffer.from(base64url, 'base64url').length : 0;

function parseSubscription(raw: Partial<PushSubscriptionData> | undefined): PushSubscriptionData {
  const { endpoint, keys } = raw ?? {};
  if (typeof endpoint !== 'string' || !isPushService(endpoint)) throw new Error('unknown push service');
  if (!keys || byteLength(keys.p256dh) !== 65 || byteLength(keys.auth) !== 16) throw new Error('invalid push keys');
  return { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

const host = (d: Device) => new URL(d.endpoint).host;

/**
 * Web Push to the phones that turned notifications on. The VAPID key pair is made here on the first start and never
 * leaves data/; subscriptions belong to that pair, so a new pair starts with no devices.
 */
export class PushService {
  private readonly keys: VapidKeys;
  private devices: Device[];

  constructor(private readonly options: PushOptions) {
    const { store } = options;
    const saved = store.load<Partial<VapidKeys> | null>(KEYS_FILE, null);
    if (saved?.publicKey && saved.privateKey) {
      this.keys = { publicKey: saved.publicKey, privateKey: saved.privateKey };
      this.devices = store.load<Device[]>(DEVICES_FILE, []);
    } else {
      this.keys = generateVAPIDKeys();
      store.save(KEYS_FILE, this.keys, OWNER_ONLY);
      this.devices = [];
    }
    const logins = new Set(options.allowLogins.map(l => l.trim().toLowerCase()));
    this.keep(d => d.login === null || logins.has(d.login));
  }

  get publicKey(): string {
    return this.keys.publicKey;
  }

  get count(): number {
    return this.devices.length;
  }

  private save() {
    this.options.store.save(DEVICES_FILE, this.devices, OWNER_ONLY);
  }

  private keep(wanted: (d: Device) => boolean): boolean {
    const left = this.devices.filter(wanted);
    if (left.length === this.devices.length) return false;
    this.devices = left;
    this.save();
    return true;
  }

  /** Remembers a phone; `true` when it is new. Throws when the subscription is not one of a known push service. */
  add(raw: Partial<PushSubscriptionData> | undefined, login: string | null): boolean {
    const subscription = parseSubscription(raw);
    const known = this.devices.find(d => d.endpoint === subscription.endpoint);
    const device: Device = { ...subscription, login, added: known?.added ?? Date.now() };
    this.devices = [...this.devices.filter(d => d !== known), device].slice(-MAX_DEVICES);
    this.save();
    return !known;
  }

  remove(endpoint: string): boolean {
    return this.keep(d => d.endpoint !== endpoint);
  }

  clear(): void {
    this.keep(() => false);
  }

  /** Sends to every phone and tries again after a passing failure; resolves when all of them are settled. */
  async send(notice: PushNotice): Promise<void> {
    await Promise.all(this.devices.map(d => this.sendTo(d, notice, this.options.retryMs ?? RETRY_MS)));
  }

  /** One attempt to one phone, for the confirmation after turning notifications on. */
  async confirm(endpoint: string, notice: PushNotice): Promise<boolean> {
    const device = this.devices.find(d => d.endpoint === endpoint);
    return !!device && this.sendTo(device, notice, []);
  }

  private async sendTo(device: Device, notice: PushNotice, retryMs: number[]): Promise<boolean> {
    for (const wait of [0, ...retryMs]) {
      if (wait) await sleep(wait);
      if (!this.devices.some(d => d.endpoint === device.endpoint)) return false;
      const result = await this.attempt(device, notice);
      if (typeof result === 'number') {
        if (result >= 200 && result < 300) return true;
        if (result === 404 || result === 410) {
          this.remove(device.endpoint);
          console.log(new Date().toISOString(), `[push] ${host(device)}: the subscription is gone, removed`);
          return false;
        }
      }
      console.warn(new Date().toISOString(), `[push] ${host(device)}: ${result}`);
      if (typeof result === 'number' && result < 500 && result !== 429) return false;
    }
    return false;
  }

  /** The HTTP status, or the message of a network error. */
  private async attempt(device: Device, notice: PushNotice): Promise<number | string> {
    try {
      const { headers, body } = generateRequestDetails(device, JSON.stringify(notice), {
        vapidDetails: { subject: this.options.contact, ...this.keys },
        TTL: TTL_S,
        urgency: 'high',
      });
      const names = Object.entries(headers).filter(([name]) => name.toLowerCase() !== 'content-length');
      return await this.options.deliver({
        endpoint: device.endpoint,
        headers: Object.fromEntries(names.map(([name, value]) => [name, String(value)])),
        body,
      });
    } catch (e) {
      return (e as Error).message;
    }
  }
}
