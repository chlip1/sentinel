import { posix } from './posix';
import type { Platform } from './types';

/** Systems without an adapter: the server and the window work, notifications go to the log. See docs/platforms.md. */
export const unsupported: Platform = {
  ...posix,
  computer: 'other',
  terminal: null,
  autostart: () => null,
  notify: (title, text) => console.log(`[notification] ${title}: ${text}`),
};
