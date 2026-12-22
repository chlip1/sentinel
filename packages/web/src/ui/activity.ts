import { language } from '@shared/locales';
import type { ActivityItem } from '@shared/protocol';

import { $, esc } from '../dom';

const MAX_ROWS = 150;

/** A row at the top of the work log. */
export function addActivity(item: Partial<ActivityItem> & { text: string; kind: string }): void {
  const box = $('worklog');
  const el = document.createElement('li');
  el.className = item.kind;
  const time = new Date(item.at || Date.now()).toLocaleTimeString(language.tag, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  el.innerHTML = `<time>${time}</time><b>${esc(item.who || 'Sentinel')}</b><span>${esc(item.text)}</span>`;
  box.prepend(el);
  while (box.children.length > MAX_ROWS) box.lastChild!.remove();
}
