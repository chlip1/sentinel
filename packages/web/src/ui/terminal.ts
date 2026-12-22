import { $ } from '../dom';
import { params } from '../env';
import { S } from '../state';
import { closeSettings } from './controls';

/** The panel, xterm.js and the passkey code are a separate file, loaded when the terminal is opened. */
export const openTerminalPanel = (): void => void import('../terminal/panel').then(panel => panel.open());

let asked = params.has('terminal');

/** The button shows only when the server has the terminal turned on. `?terminal` opens it once, without the gate. */
export function followTerminal(on: boolean): void {
  S.terminal = on;
  $('terminalBtn').hidden = $('terminalLink').hidden = !on;
  if (!on || !asked) return;
  asked = false;
  openTerminalPanel();
}

export function initTerminal(): void {
  $('terminalBtn').onclick = openTerminalPanel;
  $('terminalLink').onclick = () => {
    closeSettings();
    openTerminalPanel();
  };
}
