import { webText } from '@shared/locales';
import type { Habit } from '@shared/protocol';

import { $, esc, qsa } from '../dom';
import { send } from '../net/socket';
import { S } from '../state';
import { groupHead } from './todos';

const text = webText.habits;

const cell = (c: Habit['history'][number]) =>
  `<i class="${c.na ? 'na' : c.done ? 'ok' : c.due ? 'miss' : 'rest'}" title="${c.date}"></i>`;

const card = (x: Habit) => `<div class="habit ${x.done ? 'done' : ''} ${x.due ? '' : 'off'}">
      <button class="hcheck" data-hid="${x.id}" data-done="${x.done ? 1 : 0}" ${x.due ? '' : 'disabled'} aria-label="${text.markDone}"></button>
      <div class="hbody">
        <div class="hname">${esc(x.name)}</div>
        <div class="hmeta"><span>${esc(x.days)}</span>${x.streak ? `<span class="streak">${text.streak(x.streak)}</span>` : ''}${x.consistency30 != null ? `<span>${text.consistency(x.consistency30)}</span>` : ''}</div>
        <div class="hcells">${x.history.map(cell).join('')}</div>
      </div>
    </div>`;

/** The habits tab: today's ring, habits due today with streaks and the last 14 days, and a field for a new habit. */
export function renderHabits(): void {
  const h = S.habits;
  if (S.tab !== 'habits') return;
  const pane = $('habitPane');
  if (!h || !h.connected) {
    const hu = S.ui.habits || {};
    pane.innerHTML = `<div class="tempty"><b>${esc(hu.connectTitle || text.connectTitle)}</b><span>${hu.connectHtml || text.connectText}</span></div>`;
    return;
  }
  if (h.error || !h.habits) {
    pane.innerHTML = `<div class="tempty"><b>${esc(S.ui.habits?.errorTitle || text.errorTitle)}</b><span>${esc(h.error || text.loading)}</span></div>`;
    return;
  }
  const dueCount = h.due ?? 0;
  const doneCount = h.done ?? 0;
  const pctDone = dueCount ? Math.round((doneCount / dueCount) * 100) : 100;
  const due = h.habits.filter(x => x.due);
  const rest = h.habits.filter(x => !x.due);
  const headline = dueCount === doneCount ? (dueCount ? text.allDone : text.freeDay) : text.left(dueCount - doneCount);
  const perfect = h.perfectDays ? text.perfectDays(h.perfectDays) : text.startStreak;
  pane.innerHTML = `
    <div class="hsum">
      <div class="ring" style="--p:${pctDone}"><span>${h.done}/${h.due}</span></div>
      <div><b>${headline}</b><i>${perfect}</i></div>
    </div>
    <form class="todoAdd" id="habitForm" autocomplete="off"><span class="plus">+</span><input id="habitInput" placeholder="${text.placeholder}"></form>
    ${groupHead('div', text.today, due.length)}
    ${due.map(card).join('') || `<div class="empty">${text.nothingToday}</div>`}
    ${rest.length ? groupHead('div', text.notToday, rest.length) + rest.map(card).join('') : ''}`;
  qsa<HTMLButtonElement>('.hcheck', pane).forEach(
    b =>
      (b.onclick = () => {
        b.closest('.habit')!.classList.toggle('done');
        send({ type: 'habit', op: 'check', id: b.dataset.hid!, done: b.dataset.done !== '1' });
      })
  );
  $<HTMLFormElement>('habitForm').onsubmit = e => {
    e.preventDefault();
    const input = $<HTMLInputElement>('habitInput');
    const [name, days] = input.value.split('·').map(x => x.trim());
    if (name) send({ type: 'habit', op: 'add', name, days });
    input.value = '';
  };
}
