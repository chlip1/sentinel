export type PushStatus = 'unsupported' | 'install' | 'off' | 'on' | 'blocked';

export interface PushFacts {
  /** Service workers, Push and Notification are there; on iOS only in an app added to the Home Screen. */
  supported: boolean;
  ios: boolean;
  /** Opened from the Home Screen icon. */
  standalone: boolean;
  permission: NotificationPermission;
  subscribed: boolean;
}

/** What the notifications switch shows. */
export function pushStatus({ supported, ios, standalone, permission, subscribed }: PushFacts): PushStatus {
  if (!supported) return ios && !standalone ? 'install' : 'unsupported';
  if (permission === 'denied') return 'blocked';
  return subscribed && permission === 'granted' ? 'on' : 'off';
}

/** Bytes as base64url without padding, the form the server's VAPID key comes in. */
export const toBase64Url = (bytes: ArrayBuffer): string =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

export const fromBase64Url = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
