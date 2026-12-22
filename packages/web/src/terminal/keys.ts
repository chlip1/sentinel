export type ExtraKey = 'esc' | 'tab' | 'ctrl' | 'left' | 'up' | 'down' | 'right' | 'interrupt' | 'paste' | Symbol;
type Symbol = '|' | '/' | '~' | '-';

/** The row above the phone's keyboard; the first seven fit on every screen, the rest scrolls. */
export const EXTRA_KEYS: { key: ExtraKey; label: string }[] = [
  { key: 'esc', label: 'esc' },
  { key: 'tab', label: 'tab' },
  { key: 'ctrl', label: 'ctrl' },
  { key: 'left', label: '←' },
  { key: 'up', label: '↑' },
  { key: 'down', label: '↓' },
  { key: 'right', label: '→' },
  { key: 'interrupt', label: '^C' },
  { key: '|', label: '|' },
  { key: '/', label: '/' },
  { key: '~', label: '~' },
  { key: '-', label: '-' },
];

export const REPEATED: ExtraKey[] = ['left', 'up', 'down', 'right'];

const ARROWS: Partial<Record<ExtraKey, string>> = { up: 'A', down: 'B', right: 'C', left: 'D' };
const CTRL_ARROW = '\x1b[1;5';

/** What a key sends. `appMode`: programs like vim ask for the other form of the arrows. */
export function keySequence(key: ExtraKey, { ctrl = false, appMode = false } = {}): string {
  const arrow = ARROWS[key];
  if (arrow) return ctrl ? CTRL_ARROW + arrow : (appMode ? '\x1bO' : '\x1b[') + arrow;
  if (key === 'esc') return '\x1b';
  if (key === 'tab') return '\t';
  if (key === 'interrupt') return '\x03';
  if (key === 'ctrl' || key === 'paste') return '';
  return ctrl ? withCtrl(key) : key;
}

/** One typed character with Ctrl held: `c` becomes ^C. Anything longer or without such a code stays as it is. */
export function withCtrl(data: string): string {
  if (data === ' ') return '\x00';
  if (data === '?') return '\x7f';
  return /^[@-_a-z]$/.test(data) ? String.fromCharCode(data.toUpperCase().charCodeAt(0) & 0x1f) : data;
}

/** A long paste goes in parts, never cutting a character in half. */
export const inParts = (data: string): string[] => data.match(/[^]{1,16000}/gu) ?? [];
