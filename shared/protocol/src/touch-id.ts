/** Stands in the list of passkeys where a passkey of the browser has the name of its address. */
export const TOUCH_ID = 'touch-id';

/** `approve`: one action from the configuration; it opens no terminal, and an unlock approves nothing. */
export type TouchIdPurpose = 'enrol' | 'unlock' | 'approve';

/**
 * What the Touch ID key signs. The app fills in the origin, not the page, so an answer is worth nothing at another
 * address, and one made for one purpose does not work for another.
 */
export const touchIdMessage = (purpose: TouchIdPurpose, origin: string, challenge: string): string =>
  ['sentinel-terminal-v1', purpose, origin, challenge].join('\n');
