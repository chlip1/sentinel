import { webText } from '@shared/locales';
import { byTurn, isActiveStatus, isPendingStatus } from '@shared/protocol';
import type { TaskStatus, TaskSummary } from '@shared/protocol';

import { $, esc, qs, setText } from '../dom';
import { clockOf, firstLine } from '../format';
import { MOBILE } from '../env';
import { fetchTask } from '../net/api';
import { reactor } from '../reactor/reactor';
import { S } from '../state';
import { setView } from '../mobile/nav';
import { openAgent } from './agent-modal';
import { waitText } from './queue';
import { setTab } from './tabs';

const DECK_KEEP_MS = 5 * 60_000;
const SELF_KEEP_MS = 12_000;
const MAX_CARDS = 5;
const text = webText.deck;
const HIDDEN_KEY = 'sentinel.deckHidden';

type CardClass = 'run' | 'queue' | 'wait' | 'block' | 'done' | 'err' | 'stop';

const CARD_CLASS: Record<TaskStatus, CardClass> = {
  running: 'run',
  queued: 'queue',
  waiting: 'wait',
  blocked: 'block',
  done: 'done',
  failed: 'err',
  stopped: 'stop',
  interrupted: 'stop',
};

/** A card on the deck: an agent's task or Sentinel's own work (`id: "self"`). */
type DeckTask = Pick<TaskSummary, 'id' | 'title' | 'status'> &
  Partial<Pick<TaskSummary, 'queued' | 'last' | 'result'>> & {
    agent: string | null;
    started: number | null;
    ended?: number | null;
  };

interface DeckLog {
  log: string[];
  last?: string | null;
  status?: TaskStatus;
  result?: string | null;
  busy?: boolean;
  again?: boolean;
}

const deckLogs: Record<string, DeckLog> = {};
const deckDismissed = new Set<string>(JSON.parse(sessionStorage.getItem(HIDDEN_KEY) || '[]') as string[]);
const SELF = { name: 'Sentinel', color: '#a6f0ff' };

let self: DeckTask | null = null;
let selfOff: ReturnType<typeof setTimeout> | undefined;

const RANK: Record<TaskStatus, number> = {
  running: 0,
  queued: 1,
  waiting: 2,
  blocked: 3,
  done: 4,
  failed: 4,
  stopped: 4,
  interrupted: 4,
};

/** Agents' tasks for the deck: working first, then waiting ones (dimmed), then those that ended a moment ago. */
function allAgentTasks(): TaskSummary[] {
  const now = Date.now();
  return S.tasks.own
    .filter(t => t.agent && S.agents[t.agent])
    .filter(
      t =>
        isActiveStatus(t.status) ||
        t.status === 'blocked' ||
        (t.ended && now - t.ended < DECK_KEEP_MS && !deckDismissed.has(t.id))
    )
    .sort(
      (a, b) =>
        RANK[a.status] - RANK[b.status] ||
        (isPendingStatus(a.status) ? byTurn(a, b) : (a.started || a.queued) - (b.started || b.queued))
    );
}

const agentTasks = (): TaskSummary[] => allAgentTasks().slice(0, MAX_CARDS);

/** The cards that fit, and how many tasks are left for the queue view. */
function deckTasks(): { list: DeckTask[]; more: number } {
  const all = allAgentTasks();
  const room = MAX_CARDS - (self ? 1 : 0);
  const fit = all.length > room ? all.slice(0, room - 1) : all;
  return { list: self ? [self, ...fit] : fit, more: all.length - fit.length };
}

/** The question above the reply, without the "you" label in front of it. */
function question(): string {
  const shown = $('you').textContent!;
  return shown.startsWith(webText.you) ? shown.slice(webText.you.length) : shown;
}

/** Sentinel's card gets a step for each tool call while it answers. */
export function selfStep(step: string): void {
  clearTimeout(selfOff);
  if (!self || self.status !== 'running') {
    self = {
      id: 'self',
      agent: 'self',
      title: question() || text.yourRequest,
      status: 'running',
      started: Date.now(),
    };
    deckLogs.self = { log: [] };
  }
  deckLogs.self!.log.push(step);
  renderDeck();
}

/** The reply ended: Sentinel's card shows "done" for a moment, then goes. */
export function selfDone(): void {
  if (!self || self.status !== 'running') return;
  self = { ...self, status: 'done', ended: Date.now() };
  renderDeck();
  selfOff = setTimeout(() => {
    self = null;
    renderDeck();
  }, SELF_KEEP_MS);
}

/** Fetches the steps of tasks whose last step or status changed; one request per task at a time. */
export function syncDeckLogs(): void {
  for (const t of agentTasks()) {
    const c = (deckLogs[t.id] ||= { log: [], last: undefined, busy: false, again: false });
    if (c.last === t.last && c.status === t.status) continue;
    if (c.busy) {
      c.again = true;
      continue;
    }
    c.busy = true;
    c.last = t.last;
    c.status = t.status;
    fetchTask(t.id)
      .then(d => {
        c.log = (d.log || []).filter(Boolean);
        c.result = d.result;
      })
      .catch(() => {})
      .finally(() => {
        c.busy = false;
        renderDeck();
        if (c.again) {
          c.again = false;
          c.last = undefined;
          syncDeckLogs();
        }
      });
  }
}

function dismiss(id: string) {
  deckDismissed.add(id);
  sessionStorage.setItem(HIDDEN_KEY, JSON.stringify([...deckDismissed].slice(-40)));
  renderDeck();
}

function deckCard(t: DeckTask): HTMLElement {
  const el = document.createElement('div');
  el.className = 'acard';
  el.dataset.id = t.id;
  el.setAttribute('role', 'button');
  el.tabIndex = 0;
  el.innerHTML = `<span class="acRing"><svg viewBox="0 0 36 36" aria-hidden="true"><circle class="trk" cx="18" cy="18" r="16"/><circle class="sec" cx="18" cy="18" r="16" pathLength="60"/></svg><b></b></span>
    <span class="acWho"><b class="acName"></b><span class="acState"></span></span>
    <span class="acTime" title="${text.workTime}"></span>
    <button class="acX" title="${text.hide}" aria-label="${text.hide}">×</button>
    <span class="acTitle"></span>
    <span class="acNow"></span>
    <ol class="acSteps"></ol>
    <i class="acBar"></i>`;
  const open = () => {
    if (t.id === 'self') {
      setTab('work');
      if (MOBILE) setView('panel');
    } else void openAgent(t.agent!, t.id);
  };
  el.onclick = e => {
    if ((e.target as Element).closest('.acX')) {
      e.stopPropagation();
      dismiss(t.id);
      return;
    }
    open();
  };
  el.onkeydown = e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    open();
  };
  el.onmouseenter = () => reactor.focus(t.agent);
  el.onmouseleave = () => reactor.focus(null);
  return el;
}

/** The last card when more tasks wait than fit: opens the queue view. */
function moreCard(): HTMLElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'acard acMore';
  el.dataset.id = 'more';
  el.title = text.openQueue;
  el.onclick = () => {
    setTab('queue');
    if (MOBILE) setView('panel');
  };
  return el;
}

function deckTime(t: DeckTask) {
  const now = Date.now();
  if (t.status === 'running')
    return { text: clockOf(now - t.started!), sec: Math.floor((now - t.started!) / 1000) % 60, title: text.workTime };
  if (isPendingStatus(t.status)) return { text: clockOf(now - t.queued!), sec: 0, title: webText.team.waiting };
  return { text: t.started && t.ended ? clockOf(t.ended - t.started) : '—', sec: 60, title: text.totalWorkTime };
}

function nowLine(cls: CardClass, log: string[], c: DeckLog, t: DeckTask, label: string): string {
  if (cls === 'queue' || cls === 'wait' || cls === 'block')
    return (t.id !== 'self' && waitText(t as TaskSummary)) || text.waitsForAgent;
  if (cls === 'run') return log.at(-1) || text.starting;
  if (cls === 'done') return firstLine(c.result || t.result) || text.finished;
  return log.at(-1) || label;
}

/**
 * Agent cards above the conversation: one card per task, queued or working, and for a while after it ends
 * its result or error; steps come from /api/tasks/:id and Sentinel's own card shows its tool calls during a reply.
 * Drawn in place (no flicker): cards are added, reordered, updated and removed when gone.
 */
export function renderDeck(): void {
  const deck = $('agentDeck');
  const { list, more } = deckTasks();
  const ids = new Set(list.map(t => t.id));
  if (more) ids.add('more');
  for (const el of [...deck.children] as HTMLElement[]) if (!ids.has(el.dataset.id!)) el.remove();
  list.forEach((t, i) => {
    const a = t.id === 'self' ? SELF : S.agents[t.agent!]!;
    const el = deck.querySelector<HTMLElement>(`[data-id="${t.id}"]`) ?? deckCard(t);
    if (deck.children[i] !== el) deck.insertBefore(el, deck.children[i] || null);
    const cls = CARD_CLASS[t.status] || 'stop';
    const label = webText.taskStatus[t.status] || t.status;
    el.className = `acard ${cls}`;
    el.style.setProperty('--c', a.color);
    const c = deckLogs[t.id] || { log: [] };
    const log = c.log.length ? c.log : t.last ? [t.last] : [];
    const time = deckTime(t);
    setText(qs('.acRing b', el), a.name[0]!);
    setText(qs('.acName', el), a.name);
    setText(qs('.acState', el), label);
    setText(qs('.acTime', el), time.text);
    qs('.acTime', el).title = time.title;
    qs<SVGElement>('.sec', el).style.strokeDasharray = `${time.sec} 60`;
    setText(qs('.acTitle', el), t.title);
    qs('.acTitle', el).title = t.title;
    const now = nowLine(cls, log, c, t, label);
    setText(qs('.acNow', el), now);
    qs('.acNow', el).title = now;
    const prev =
      cls === 'done'
        ? log.slice(-2).reverse()
        : ['queue', 'wait', 'block'].includes(cls)
          ? []
          : log.slice(-3, -1).reverse();
    const steps = prev.map(s => `<li>${esc(s)}</li>`).join('');
    const ol = qs('.acSteps', el);
    if (ol.dataset.k !== steps) {
      ol.dataset.k = steps;
      ol.innerHTML = steps;
    }
    qs('.acX', el).hidden = t.id === 'self' || cls === 'run' || cls === 'queue' || cls === 'wait' || cls === 'block';
    el.title = text.details(a.name, t.title);
  });
  if (more) {
    const el = deck.querySelector<HTMLElement>('[data-id="more"]') ?? moreCard();
    if (deck.lastElementChild !== el) deck.appendChild(el);
    setText(el, text.more(more));
  }
  const cards = list.length + (more ? 1 : 0);
  deck.classList.toggle('many', cards > 3);
  const show = cards > 0;
  if (deck.hidden === show) {
    deck.hidden = !show;
    document.body.classList.toggle('hasDeck', show);
    requestAnimationFrame(placeScene);
  }
}

/** Moves the planet up by the height the cards take. */
export function placeScene(): void {
  const deck = $('agentDeck');
  reactor.setInset(deck.hidden ? 0 : innerHeight - deck.getBoundingClientRect().top + 14);
}

export function initDeck(): void {
  addEventListener('resize', () => requestAnimationFrame(placeScene));
}
