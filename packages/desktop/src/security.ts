/** `true` when the address belongs to the window's own server: same scheme, host and port. */
export function isOwnOrigin(address: string | undefined, origin: string | null): boolean {
  if (!address || !origin) return false;
  try {
    return new URL(address).origin === origin;
  } catch {
    return false;
  }
}

/** Addresses handed over to the system browser; everything else (file:, custom schemes) is dropped. */
export function isWebLink(address: string): boolean {
  try {
    return ['https:', 'http:'].includes(new URL(address).protocol);
  } catch {
    return false;
  }
}

export interface PermissionQuestion {
  permission: string;
  /** The page that asks. */
  from: string | undefined;
  mainFrame: boolean;
  /** For `media`: what it wants to capture. */
  media?: readonly (string | undefined)[];
}

/** The window may use the microphone (never the camera) and copy to the clipboard. Nobody else gets anything. */
export function isAllowed(q: PermissionQuestion, origin: string | null): boolean {
  if (!q.mainFrame || !isOwnOrigin(q.from, origin)) return false;
  if (q.permission === 'media') return !!q.media?.length && q.media.every(kind => kind === 'audio');
  return q.permission === 'clipboard-sanitized-write';
}
