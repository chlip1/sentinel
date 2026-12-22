export interface PushRequest {
  /** The address the browser vendor gave the phone. */
  endpoint: string;
  headers: Record<string, string>;
  body: Buffer;
}

/** Sends one encrypted message and resolves to the HTTP status of the push service. */
export type Deliver = (request: PushRequest) => Promise<number>;

const TIMEOUT_MS = 10_000;

/**
 * The push services of Apple, Google, Mozilla and Microsoft. The address comes from the window, so without this list
 * the server could be told to call any host.
 */
const SERVICES = [
  /^([\w-]+\.)*push\.apple\.com$/,
  /^fcm\.googleapis\.com$/,
  /^([\w-]+\.)*push\.services\.mozilla\.com$/,
  /^([\w-]+\.)*notify\.windows\.com$/,
];

export function isPushService(endpoint: string): boolean {
  if (!URL.canParse(endpoint)) return false;
  const { protocol, hostname, port, username } = new URL(endpoint);
  return protocol === 'https:' && !port && !username && SERVICES.some(s => s.test(hostname));
}

/** Delivery over HTTPS. With a `relay` (test instances) everything goes there and nothing reaches a real device. */
export const httpDeliver =
  (relay?: string | null): Deliver =>
  async ({ endpoint, headers, body }) => {
    const res = await fetch(relay || endpoint, {
      method: 'POST',
      headers: relay ? { ...headers, 'x-push-endpoint': endpoint } : headers,
      body: new Uint8Array(body),
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    await res.body?.cancel();
    return res.status;
  };
