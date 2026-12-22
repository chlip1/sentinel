import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';

import { webText } from '@shared/locales';
import type { TerminalClientMessage, TerminalLock, TerminalServerMessage } from '@shared/protocol';

import { MOBILE } from '../env';
import { clientLog } from '../net/socket';
import { EXTRA_KEYS, inParts, keySequence, REPEATED, withCtrl } from './keys';
import type { ExtraKey } from './keys';

const REPEAT_AFTER_MS = 400;
const REPEAT_EVERY_MS = 60;
const text = webText.terminal;

export type TerminalEnd = TerminalLock | 'disconnected' | 'ended' | 'failed';

const THEME = {
  background: '#070612',
  foreground: '#e8f4ff',
  cursor: '#a6f0ff',
  selectionBackground: '#a6f0ff44',
  black: '#141228',
  red: '#ff6b8a',
  green: '#5cf2b0',
  yellow: '#ffc46b',
  blue: '#7fa6ff',
  magenta: '#ff5ad6',
  cyan: '#a6f0ff',
  white: '#d6e6ff',
  brightBlack: '#6f7a9c',
};

export interface LiveTerminal {
  /** Locks and closes it. */
  lock(): void;
  /** Closes it and leaves it unlocked. */
  leave(): void;
}

/** The extra keys. Ctrl stays pressed for the next key; a held arrow repeats. */
function keyRow(row: HTMLElement, term: Terminal, sendKeys: (data: string) => void) {
  let ctrl = false;
  const buttons = new Map<ExtraKey, HTMLButtonElement>();
  const setCtrl = (on: boolean) => {
    ctrl = on;
    buttons.get('ctrl')!.classList.toggle('on', on);
    buttons.get('ctrl')!.setAttribute('aria-pressed', String(on));
  };
  const paste = () =>
    navigator.clipboard.readText().then(
      t => term.paste(t),
      (e: Error) => clientLog('terminal paste: ' + e.message)
    );
  const press = (key: ExtraKey) => {
    if (key === 'ctrl') setCtrl(!ctrl);
    else if (key === 'paste') void paste();
    else {
      sendKeys(keySequence(key, { ctrl, appMode: term.modes.applicationCursorKeysMode }));
      setCtrl(false);
    }
  };
  for (const { key, label } of [...EXTRA_KEYS, { key: 'paste' as const, label: text.keys.paste }]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    if (key in text.keys) b.setAttribute('aria-label', text.keys[key as keyof typeof text.keys]);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let repeated = false;
    const repeat = () => {
      repeated = true;
      press(key);
      timer = setTimeout(repeat, REPEAT_EVERY_MS);
    };
    const stop = () => clearTimeout(timer);
    b.onmousedown = e => e.preventDefault();
    b.onpointerdown = () => {
      repeated = false;
      if (REPEATED.includes(key)) timer = setTimeout(repeat, REPEAT_AFTER_MS);
    };
    b.onpointerup = b.onpointercancel = b.onpointerleave = stop;
    b.oncontextmenu = e => e.preventDefault();
    b.onclick = () => {
      if (!repeated) press(key);
      term.focus();
    };
    buttons.set(key, b);
    row.append(b);
  }
  setCtrl(false);
  /** Ctrl from the row applies to the next typed character. */
  return (data: string) => {
    if (!ctrl) return data;
    setCtrl(false);
    return withCtrl(data);
  };
}

/** Connects xterm.js with the shell over the terminal's own socket. The ticket works once, so there is no reconnecting. */
export function openTerminal(
  screen: HTMLElement,
  row: HTMLElement,
  ticket: string,
  hooks: { ready(): void; ended(why: TerminalEnd): void }
): LiveTerminal {
  const term = new Terminal({
    cursorBlink: true,
    fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
    fontSize: MOBILE ? 12 : 13,
    scrollback: 5000,
    theme: THEME,
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  term.open(screen);
  fit.fit();

  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/terminal`);
  const send = (msg: TerminalClientMessage) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(msg));
  const sendInput = (data: string) => inParts(data).forEach(part => send({ type: 'input', data: part }));
  const applyCtrl = keyRow(row, term, sendInput);
  /** Output replayed from before may hold questions to the terminal; answering them again would type into the shell. */
  let replaying = false;
  term.onData(data => replaying || sendInput(applyCtrl(data)));
  term.onResize(({ cols, rows }) => send({ type: 'resize', cols, rows }));
  const resizes = new ResizeObserver(() => screen.clientHeight && fit.fit());
  resizes.observe(screen);

  let over = false;
  const end = (why: TerminalEnd) => {
    if (over) return;
    over = true;
    resizes.disconnect();
    ws.close();
    term.dispose();
    screen.replaceChildren();
    row.replaceChildren();
    hooks.ended(why);
  };

  ws.onopen = () => send({ type: 'open', ticket, cols: term.cols, rows: term.rows });
  ws.onclose = () => end('disconnected');
  ws.onmessage = e => {
    const msg = JSON.parse(String(e.data)) as TerminalServerMessage;
    if (msg.type === 'ready') {
      if (msg.replay) {
        replaying = true;
        term.write(msg.replay, () => (replaying = false));
      }
      hooks.ready();
      term.focus();
    } else if (msg.type === 'output') term.write(msg.data);
    else if (msg.type === 'locked') end(msg.reason);
    else if (msg.type === 'exit') end(msg.code === -1 ? 'failed' : 'ended');
  };

  return {
    lock: () => {
      send({ type: 'lock' });
      end('user');
    },
    leave: () => end('disconnected'),
  };
}
