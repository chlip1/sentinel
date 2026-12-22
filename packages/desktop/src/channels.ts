/** IPC between the app and the window. */
export const CHANNEL = {
  toggleTalk: 'sentinel:toggle-talk',
  talking: 'sentinel:talking',
  language: 'sentinel:language',
  touchIdWorks: 'sentinel:touch-id-works',
  createKey: 'sentinel:touch-id-create',
  sign: 'sentinel:touch-id-sign',
  approve: 'sentinel:touch-id-approve',
  remember: 'sentinel:terminal-remember',
  recall: 'sentinel:terminal-recall',
} as const;
