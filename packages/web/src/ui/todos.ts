import { language, webText } from '@shared/locales';
import type { Todo } from '@shared/protocol';

import { $, esc, qsa } from '../dom';
import { send } from '../net/socket';
import { S } from '../state';
import { renderProject } from './projects';

const DAY_MS = 86_400_000;
const text = webText.todos;
const GROUP_CLASS = ['late', 'today', 'soon', 'later', 'none'];

/** A date-only due date counts until the end of that day. */
const dueDate = (due: string) => new Date(due + (due.length <= 10 ? 'T23:59' : ''));

/** Whole days from today to the due date (negative when late), or `null` without a valid date. */
function daysUntil(due: string): number | null {
  const d = dueDate(due);
  if (isNaN(d.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.floor((d.getTime() - today.getTime()) / DAY_MS);
}

/** 0 late, 1 today, 2 tomorrow, 3 later, 4 no date. */
export function dueGroup(t: Pick<Todo, 'due'>): number {
  if (!t.due) return 4;
  const days = daysUntil(t.due);
  if (days === null) return 4;
  return days < 0 ? 0 : days === 0 ? 1 : days === 1 ? 2 : 3;
}

export function dueBadge(t: Pick<Todo, 'due' | 'done'>): string {
  if (!t.due) return '';
  const days = daysUntil(t.due);
  if (days === null) return `<span class="due">${esc(t.due)}</span>`;
  const d = dueDate(t.due);
  const short = d.toLocaleDateString(language.tag, { day: 'numeric', month: 'short' });
  if (t.done) return `<span class="due">${short}</span>`;
  if (days < 0) return `<span class="due late">${short}</span>`;
  if (days === 0) return `<span class="due today">${text.today}</span>`;
  if (days === 1) return `<span class="due soon">${text.tomorrow}</span>`;
  return `<span class="due">${d.toLocaleDateString(language.tag, { weekday: 'short', day: 'numeric', month: 'short' })}</span>`;
}

/** A group heading: the name, which may wrap, and the number of items kept on its own at the end of the line. */
export const groupHead = (tag: 'li' | 'div', label: string, count: number, cls = ''): string =>
  `<${tag} class="tgroup${cls ? ` ${cls}` : ''}"><span class="tlabel">${label}</span><span class="tnum">${count}</span></${tag}>`;

const item = (t: Todo) =>
  `<li class="titem ${t.done ? 'done' : ''} g-${GROUP_CLASS[dueGroup(t)]}"><button class="box" data-done="${t.id}" aria-label="${text.markDone}"></button><div class="tbody"><div class="ttext">${esc(t.text)}</div>${
    t.project || t.due
      ? `<div class="tmeta">${t.project ? `<span class="chipp">${esc(t.project)}</span>` : ''}${dueBadge(t)}</div>`
      : ''
  }</div><button class="rm" data-rm="${t.id}" aria-label="${text.remove}">×</button></li>`;

/** The to-do list grouped by due date, with today's finished items at the end. */
export function renderTodos(list: Todo[]): void {
  S.todos = list;
  if (S.tab && S.tab !== 'todo') void renderProject();
  const open = list.filter(t => !t.done);
  let html = '';
  if (!open.length) html += `<li class="tempty"><b>${text.empty.title}</b><span>${text.empty.text}</span></li>`;
  for (let g = 0; g < text.groups.length; g++) {
    const items = open.filter(t => dueGroup(t) === g);
    if (items.length)
      html += groupHead('li', text.groups[g]!, items.length, `g-${GROUP_CLASS[g]}`) + items.map(item).join('');
  }
  const done = list.filter(t => t.done);
  if (done.length) html += groupHead('li', text.doneToday, done.length) + done.map(item).join('');
  const box = $('todos');
  box.innerHTML = html;
  qsa('[data-done]', box).forEach(
    b =>
      (b.onclick = () =>
        send({
          type: 'todo',
          op: 'done',
          id: b.dataset.done!,
          done: !S.todos.find(t => t.id === b.dataset.done)?.done,
        }))
  );
  qsa('[data-rm]', box).forEach(b => (b.onclick = () => send({ type: 'todo', op: 'remove', id: b.dataset.rm! })));
}

export function initTodos(): void {
  $<HTMLFormElement>('todoForm').onsubmit = e => {
    e.preventDefault();
    const input = $<HTMLInputElement>('todoInput');
    const v = input.value.trim();
    if (v) send({ type: 'todo', op: 'add', text: v });
    input.value = '';
  };
}
