import { language, webText } from '@shared/locales';
import type { TranscriptEntry } from '@shared/protocol';

import { $, esc } from '../dom';
import { MOBILE } from '../env';
import { send } from '../net/socket';
import { md } from '../render/markdown';
import { S } from '../state';
import { mobileReply } from '../mobile/nav';

/** Separates text blocks of one reply (the server sends "\n\n" between them). */
export const BLOCK = '\u0001';

/** The reply under the question, one bubble per text block, with a caret while it streams. */
export function renderReply(live: boolean): void {
  const text = S.reply.trim();
  const reply = $('reply');
  reply.innerHTML = text
    ? text
        .split(BLOCK)
        .map(s => s.trim())
        .filter(Boolean)
        .map(s => `<div class="msg">${md(s)}</div>`)
        .join('') + (live ? '<span class="caret"></span>' : '')
    : live && S.thinking
      ? '<span class="caret"></span>'
      : '';
  const last = reply.lastElementChild;
  if (live && last && last.classList?.contains('caret')) {
    const p = reply.querySelector('p:last-of-type');
    if (p) p.appendChild(last);
  }
  if (MOBILE) mobileReply(live);
}

/** The question as the window shows it, above the reply. */
export function showQuestion(text: string): void {
  $('attached').hidden = true;
  $('attached').textContent = '';
  $('you').innerHTML = `<b>${webText.you}</b>${esc(text)}`;
}

export function toggleHistory(): void {
  const d = $('drawer');
  d.hidden = !d.hidden;
  if (!d.hidden) send({ type: 'history' });
}

const WHEN: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };

export function renderHistory(list: TranscriptEntry[]): void {
  $('historyBody').innerHTML = list.length
    ? list
        .map(
          m =>
            `<div class="msg ${m.role}"><div class="who">${m.role === 'user' ? webText.you : 'Sentinel'} · ${new Date(m.at).toLocaleString(language.tag, WHEN)}</div><div class="txt">${m.role === 'user' ? esc(m.text) : md(m.text)}</div></div>`
        )
        .join('')
    : `<p class="empty">${webText.conversation.empty}</p>`;
  $('historyBody').scrollTop = 1e9;
}

export function initHistory(): void {
  $('drawerClose').onclick = () => ($('drawer').hidden = true);
}
