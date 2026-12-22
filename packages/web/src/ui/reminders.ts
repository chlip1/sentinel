import { language } from '@shared/locales';
import type { Reminder } from '@shared/protocol';

import { $, esc } from '../dom';
import { sameDay } from '../format';

const TODAY: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };
const LATER: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };

/** Pending reminders under the to-do list, soonest first. */
export function renderReminders(list: Reminder[]): void {
  $('reminders').innerHTML = list
    .sort((a, b) => a.at - b.at)
    .map(
      r =>
        `<div><time>${new Date(r.at).toLocaleString(language.tag, sameDay(r.at) ? TODAY : LATER)}</time><span>${esc(r.text)}</span></div>`
    )
    .join('');
}
