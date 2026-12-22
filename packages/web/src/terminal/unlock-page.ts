import { webText } from '@shared/locales';

import { $ } from '../dom';
import { unlock, wasCancelled } from './api';

const text = webText.terminal;
const id = location.hash.slice(1);
const note = (s: string) => ($('unlockNote').textContent = s);

/** The page the desktop app opens in the browser: the code from the app's window and a passkey unlock that window. */
$<HTMLFormElement>('unlockForm').onsubmit = async e => {
  e.preventDefault();
  const button = $<HTMLButtonElement>('unlockButton');
  button.disabled = true;
  note('');
  try {
    await unlock({ handoff: { id, code: $<HTMLInputElement>('unlockCode').value } });
    $('unlockForm').hidden = true;
    note(text.unlockPage.done);
  } catch (error) {
    note(wasCancelled(error) ? text.cancelled : (error as Error).message);
  } finally {
    button.disabled = false;
  }
};

if (!id) {
  $('unlockForm').hidden = true;
  note(text.unlockPage.wrongLink);
}
