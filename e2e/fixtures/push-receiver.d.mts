export interface Receiver {
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } };
  decrypt(body: Buffer): { title: string; body: string; tag: string };
}
export function createReceiver(endpoint?: string): Receiver;
export function readVapid(authorization: string): { key: string; aud: string; sub: string; exp: number };
