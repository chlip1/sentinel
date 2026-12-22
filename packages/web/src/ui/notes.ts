import { language, webText } from '@shared/locales';

import { $, esc } from '../dom';
import { fetchNotes } from '../net/api';
import { showHud } from './hud';

/** The notes tab: notes newest first; a click opens the note as the screen card. */
export async function renderNotes(): Promise<void> {
  const list = await fetchNotes().catch(() => []);
  const box = $('notes');
  box.textContent = list.length ? '' : webText.notes.empty;
  for (const n of list) {
    const li = document.createElement('li');
    li.innerHTML = `<b>${esc(n.title)}</b><span>${new Date(n.at).toLocaleDateString(language.tag)}</span>`;
    li.onclick = () => showHud({ title: n.title, kind: 'markdown', markdown: n.text.replace(/^#\s+.+\n+/, '') }, true);
    box.appendChild(li);
  }
}
