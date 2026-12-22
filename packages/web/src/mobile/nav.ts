import { webText } from '@shared/locales';
import { isPendingStatus } from '@shared/protocol';

import { $, $maybe, esc, qs, qsa, setHtml } from '../dom';
import { MOBILE } from '../env';
import { S } from '../state';
import { lastPortfolio, renderPortfolio } from '../ui/portfolio';
import { pullRequestsWaiting } from '../ui/pull-requests';
import { CHEVRON, icon } from './icons';
import type { MobileItem } from './icons';

const MAX_TABS = 5;
const LABELS = webText.views;
const PANEL_TABS = ['todo', 'queue', 'habits', 'proj', 'work', 'notes', 'prs'];

/**
 * The current tab bar position: `talk`, `worth`, `prs`, or a tab of the right panel (todo, queue, habits, proj, work, notes)
 * while the panel view is open.
 */
export function mCurrent(): string {
  const view = document.body.dataset.mview!;
  if (view !== 'panel') return view;
  return $('tabs').querySelector<HTMLElement>('button.on')?.dataset.tab || 'todo';
}

/**
 * Phone views: "talk" (agent cards and the conversation), "worth" (the portfolio in the left panel), "prs" (the pull
 * requests tab of the left panel on its own) or "panel" (the right panel).
 */
export function setView(v: string, prev = mCurrent()): void {
  if (!MOBILE) return;
  document.body.dataset.mview = v;
  if (v === 'talk') S.unread = false;
  $('mmore').hidden = true;
  syncMnav();
  const cur = mCurrent();
  if (cur !== prev) {
    qsa('.side').forEach(s => (s.scrollTop = 0));
    if (cur === 'worth' && lastPortfolio) requestAnimationFrame(() => renderPortfolio(lastPortfolio!));
  }
}

function mItems(): MobileItem[] {
  const tab = (k: string) => $('tabs').querySelector<HTMLElement>(`[data-tab="${k}"]`);
  const items: MobileItem[] = ['talk', 'todo', 'queue'];
  if (!document.body.classList.contains('noWorth')) items.push('worth');
  if (!tab('habits')?.hidden) items.push('habits');
  if (!qs('#ltabs [data-ltab="prs"]').hidden) items.push('prs');
  for (const k of ['proj', 'work', 'notes'] as const) if (!tab(k)?.hidden) items.push(k);
  return items;
}

/** Draws the tab bar (at most five items, the rest under "more") and the "more" sheet. */
export function syncMnav(): void {
  const nav = $maybe('mnav');
  if (!nav) return;
  const cur = mCurrent();
  const items = mItems();
  const main = items.length > MAX_TABS ? items.slice(0, MAX_TABS - 1) : items;
  const rest = items.length > MAX_TABS ? items.slice(MAX_TABS - 1) : [];
  const btn = (k: MobileItem, on: boolean) => {
    const dot = k === 'talk' && S.unread;
    return `<button data-m="${k}" class="${on ? 'on' : ''}" aria-label="${LABELS[k]}"${on ? ' aria-current="page"' : ''}><span class="mi">${icon(k)}${dot ? '<i class="mdot"></i>' : ''}</span><span class="ml">${LABELS[k]}</span></button>`;
  };
  setHtml(
    nav,
    main.map(k => btn(k, k === cur)).join('') + (rest.length ? btn('more', rest.includes(cur as MobileItem)) : '')
  );
  const more = rest
    .map(
      k =>
        `<button data-m="${k}" class="${k === cur ? 'on' : ''}"><span class="mi">${icon(k)}</span><span class="ml">${LABELS[k]}</span>${CHEVRON}</button>`
    )
    .join('');
  setHtml(qs('.mmoreList', $('mmore')), more);
  syncMhead(cur);
}

/** The panel's big title (like iOS) with a short summary under it. */
export function syncMhead(cur: string): void {
  const head = $maybe(cur === 'prs' ? 'mheadPrs' : 'mhead');
  if (!head || !PANEL_TABS.includes(cur)) return;
  const open = S.todos.filter(t => !t.done).length;
  const h = S.habits;
  const left = h?.habits ? (h.due ?? 0) - (h.done ?? 0) : 0;
  const text = webText.phone.summary;
  const summaries: Record<string, string> = {
    todo: open ? text.todosOpen(open) : S.todos.length ? text.todosDone : '',
    habits: h?.habits ? (h.due ? (left ? text.habitsLeft(left, h.due) : text.habitsDone) : text.habitsFree) : '',
    proj: S.projects.length > 1 ? text.projects(S.projects.length) : '',
    work: text.work,
    notes: '',
    prs: text.prs(pullRequestsWaiting()),
    queue: text.queue(
      S.tasks.own.filter(t => t.status === 'running').length,
      S.tasks.own.filter(t => isPendingStatus(t.status)).length
    ),
  };
  const summary = summaries[cur];
  setHtml(head, `<h2>${LABELS[cur as MobileItem]}</h2>${summary ? `<span>${esc(summary)}</span>` : ''}`);
}

/** An empty conversation: a short hint and a few ready questions. */
export function syncMhello(): void {
  const box = $maybe('mhello');
  if (!box) return;
  const { asks, phone } = webText;
  const chips = [
    { label: phone.chips.dayPlan, ask: asks.dayPlan },
    { label: phone.chips.briefing, ask: asks.briefing },
    ...(Object.keys(S.agents).length ? [{ label: phone.chips.team, ask: asks.team }] : []),
    ...(S.ui.commands || []).filter(c => c?.label && c.ask).slice(0, 2),
  ];
  setHtml(
    qs('.mchips', box),
    chips.map(c => `<button type="button" data-ask="${esc(c.ask)}">${esc(c.label)}</button>`).join('')
  );
}

/** Keeps the newest reply in view; a reply arriving in another view marks the conversation unread. */
export function mobileReply(live: boolean): void {
  const talk = qs('.talk');
  talk.scrollTop = talk.scrollHeight;
  if (live && document.body.dataset.mview !== 'talk' && S.reply.trim() && !S.unread) {
    S.unread = true;
    syncMnav();
  }
}
