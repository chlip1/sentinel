import { language, webText } from '@shared/locales';
import { byTurn, isEndedStatus, isPendingStatus } from '@shared/protocol';
import type { QueueOp, TaskStatus, TaskSummary } from '@shared/protocol';

import { $maybe, esc, qs, qsa, setHtml, setText } from '../dom';
import { clockOf } from '../format';
import { send } from '../net/socket';
import { S } from '../state';
import { openAgent } from './agent-modal';

type Lane = 'running' | 'queued' | 'waiting' | 'blocked' | 'done';

const LANES: Lane[] = ['running', 'queued', 'waiting', 'blocked', 'done'];
const text = webText.queue;
/** The core's own tasks (a review of a pull request) have no agent. */
const CORE = { name: 'Sentinel', color: '#a6f0ff' };
const SVG = 'http://www.w3.org/2000/svg';

const CARD_CLASS: Record<TaskStatus, string> = {
  running: 'run',
  queued: 'queue',
  waiting: 'wait',
  blocked: 'block',
  done: 'done',
  failed: 'err',
  interrupted: 'err',
  stopped: 'stop',
};

const hm = (ms: number) => new Date(ms).toLocaleTimeString(language.tag, { hour: '2-digit', minute: '2-digit' });
const byId = (id: string) => S.tasks.own.find(t => t.id === id);
const titleOf = (id: string) => byId(id)?.title ?? '…';

/** The tasks of each lane, in the order they will run (or ran). */
export function queueLanes(): Record<Lane, TaskSummary[]> {
  const own = S.tasks.own;
  const pending = own.filter(t => isPendingStatus(t.status)).sort(byTurn);
  const today = new Date().setHours(0, 0, 0, 0);
  return {
    running: own.filter(t => t.status === 'running').sort((a, b) => (a.started ?? 0) - (b.started ?? 0)),
    queued: pending.filter(t => t.status === 'queued'),
    waiting: pending.filter(t => t.status === 'waiting'),
    blocked: pending.filter(t => t.status === 'blocked'),
    done: own.filter(t => isEndedStatus(t.status) && (t.ended ?? 0) >= today).sort((a, b) => b.ended! - a.ended!),
  };
}

/** Why a task waits, in words; for an ended one its state. */
export const waitText = (t: TaskSummary): string =>
  t.wait ? text.why(t.wait, titleOf, hm) : isEndedStatus(t.status) ? webText.taskStatus[t.status] : '';

const button = (act: string, label: string, glyph: string) =>
  `<button type="button" data-act="${act}" title="${label}" aria-label="${label}">${glyph}</button>`;

function actions(t: TaskSummary, list: TaskSummary[], i: number): string {
  const a = text.actions;
  if (t.status === 'running') return button('cancel', a.cancel, '×');
  if (isEndedStatus(t.status)) return t.status === 'done' ? '' : button('retry', a.retry, '↻');
  return [
    i > 0 && button('up', a.up, '↑'),
    i < list.length - 1 && button('down', a.down, '↓'),
    button('bump', a.bump, '+'),
    t.status === 'blocked' && button('force', a.force, '▶'),
    button('cancel', a.cancel, '×'),
  ]
    .filter(Boolean)
    .join('');
}

function card(t: TaskSummary, list: TaskSummary[], i: number): string {
  const who = (t.agent && S.agents[t.agent]) || CORE;
  const deps = (t.after ?? []).map(id => {
    const d = byId(id);
    return `<span class="qdep ${CARD_CLASS[d?.status ?? 'done']}" data-dep="${id}">${esc(d?.title ?? '…')}</span>`;
  });
  const meta = [
    t.planTitle && text.plan(t.planTitle),
    t.priority ? text.priority(t.priority) : '',
    (t.attempt ?? 1) > 1 ? text.attempt(t.attempt!) : '',
  ].filter(Boolean);
  const why = waitText(t) || (t.status === 'running' ? t.last || '' : '');
  const pending = isPendingStatus(t.status);
  return `<li class="qcard ${CARD_CLASS[t.status]}" data-id="${t.id}" style="--c:${who.color}" tabindex="0"${pending ? ` draggable="true" title="${text.drag}"` : ''}>
<span class="qav">${esc(who.name[0])}</span><span class="qwho">${esc(who.name)}</span><span class="qtime"></span>
<span class="qtitle">${esc(t.title)}</span>
${why ? `<span class="qwhy">${esc(why)}</span>` : ''}
${deps.length ? `<span class="qafter"><i>${text.after}</i>${deps.join('')}</span>` : ''}
${meta.length ? `<span class="qmeta">${meta.map(m => `<span>${esc(m)}</span>`).join('')}</span>` : ''}
<span class="qacts">${actions(t, list, i)}</span></li>`;
}

/** The time on a card: how long it works, how long it waits, or when it ended. */
function timeOf(t: TaskSummary, now: number): string {
  if (t.status === 'running') return text.workingFor(clockOf(now - (t.started ?? now)));
  if (isEndedStatus(t.status)) return text.endedAt(hm(t.ended ?? now));
  return text.waitingFor(clockOf(now - t.queued));
}

/** A reason that holds back every ready task (memory, processor, limit), shown once above the lanes. */
function heldBy(queued: TaskSummary[]): string {
  const w = queued.find(t => t.wait && t.wait.kind !== 'slot')?.wait;
  return w ? text.why(w, titleOf, hm) : '';
}

/**
 * The queue view: lanes Working, Queued, Waiting for…, Blocked and Done today. Drawn again only when a task changes;
 * the clocks on the cards are updated in place.
 */
export function renderQueue(): void {
  const pane = $maybe('queuePane');
  if (!pane || pane.closest<HTMLElement>('[hidden]')) return;
  const lanes = queueLanes();
  const slots = S.tasks.slots;
  const total = LANES.reduce((n, l) => n + lanes[l].length, 0);
  const held = heldBy(lanes.queued);
  const head = `<div class="qhead">${slots ? `<span class="qslots">${text.slots(slots.running, slots.limit)}</span>` : ''}${held ? `<span class="qheld">${esc(held)}</span>` : ''}</div>`;
  const body = total
    ? `<div class="qwrap"><svg class="qlinks" aria-hidden="true"></svg><div class="qlanes">${LANES.map(l => {
        const list = lanes[l];
        const cards = list.map((t, i) => card(t, list, i)).join('');
        return `<section class="qlane ${l}${list.length ? '' : ' empty'}" data-lane="${l}"><h4>${text.lanes[l]}<i>${list.length}</i></h4><ol>${cards || `<li class="qnone">${text.emptyLane[l]}</li>`}</ol></section>`;
      }).join('')}</div></div>`
    : `<p class="qempty">${text.empty}</p>`;
  setHtml(pane, head + body);
  const now = Date.now();
  for (const el of qsa('.qcard', pane)) {
    const t = byId(el.dataset.id!);
    if (t) setText(qs('.qtime', el), timeOf(t, now));
  }
  if (focused) link(focused);
}

let focused: string | null = null;

/** The tasks a card runs after and the tasks that run after it. */
function related(id: string): { from: string; to: string }[] {
  const pairs = (byId(id)?.after ?? []).map(dep => ({ from: dep, to: id }));
  for (const t of S.tasks.own) if (t.after?.includes(id)) pairs.push({ from: id, to: t.id });
  return pairs;
}

/** Lights up a card with its dependencies and draws the lines between them. */
function link(id: string | null) {
  focused = id;
  const pane = $maybe('queuePane');
  const wrap = pane && qs<HTMLElement>('.qwrap', pane);
  const svg = wrap && qs<SVGSVGElement>('.qlinks', wrap);
  if (!pane || !wrap || !svg) return;
  const pairs = id ? related(id) : [];
  const near = new Set(pairs.flatMap(p => [p.from, p.to]));
  wrap.classList.toggle('linking', !!id && pairs.length > 0);
  qsa('.qcard', wrap).forEach(el => {
    el.classList.toggle('rel', near.has(el.dataset.id!) && el.dataset.id !== id);
    el.classList.toggle('focus', el.dataset.id === id);
  });
  svg.replaceChildren();
  const box = wrap.getBoundingClientRect();
  svg.setAttribute('width', String(wrap.scrollWidth));
  svg.setAttribute('height', String(wrap.scrollHeight));
  for (const { from, to } of pairs) {
    const a = qs<HTMLElement>(`.qcard[data-id="${from}"]`, wrap)?.getBoundingClientRect();
    const b = qs<HTMLElement>(`.qcard[data-id="${to}"]`, wrap)?.getBoundingClientRect();
    if (!a || !b) continue;
    const ox = wrap.scrollLeft - box.left;
    const oy = wrap.scrollTop - box.top;
    const side = Math.abs(a.left - b.left) > 60;
    const [x1, y1] = side
      ? [(a.left < b.left ? a.right : a.left) + ox, a.top + a.height / 2 + oy]
      : [a.left + ox, a.top + a.height / 2 + oy];
    const [x2, y2] = side
      ? [(a.left < b.left ? b.left : b.right) + ox, b.top + b.height / 2 + oy]
      : [b.left + ox, b.top + b.height / 2 + oy];
    const bend = side ? (x2 - x1) / 2 : -Math.max(22, Math.abs(y2 - y1) / 5);
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute(
      'd',
      side
        ? `M${x1},${y1} C${x1 + bend},${y1} ${x2 - bend},${y2} ${x2},${y2}`
        : `M${x1},${y1} C${x1 + bend},${y1} ${x2 + bend},${y2} ${x2},${y2}`
    );
    const dot = document.createElementNS(SVG, 'circle');
    dot.setAttribute('cx', String(x2));
    dot.setAttribute('cy', String(y2));
    dot.setAttribute('r', '2.6');
    svg.append(path, dot);
  }
}

const op = (o: QueueOp) => send({ type: 'taskQueue', ...o });

function act(el: HTMLElement, action: string) {
  const id = el.dataset.id!;
  const lane = el.closest<HTMLElement>('.qlane')!.dataset.lane as Lane;
  const list = queueLanes()[lane];
  const i = list.findIndex(t => t.id === id);
  if (action === 'up' && i > 0) op({ op: 'move', id, before: list[i - 1]!.id });
  if (action === 'down' && i >= 0 && i < list.length - 1) op({ op: 'move', id: list[i + 1]!.id, before: id });
  if (action === 'bump') op({ op: 'bump', id });
  if (action === 'cancel') op({ op: 'cancel', id });
  if (action === 'retry') op({ op: 'retry', id });
  if (action === 'force') op({ op: 'force', id });
}

/** Clicks, keys, hover and dragging on the queue view; set once, the cards are drawn again inside. */
export function initQueue(): void {
  const pane = $maybe('queuePane');
  if (!pane) return;
  let dragged: string | null = null;
  pane.addEventListener('click', e => {
    const target = e.target as HTMLElement;
    const el = target.closest<HTMLElement>('.qcard');
    if (!el) return;
    const btn = target.closest<HTMLElement>('[data-act]');
    if (btn) return act(el, btn.dataset.act!);
    const agent = byId(el.dataset.id!)?.agent;
    if (agent && S.agents[agent]) void openAgent(agent, el.dataset.id);
  });
  pane.addEventListener('keydown', e => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.qcard');
    if (!el || e.target !== el) return;
    if (e.key === 'Enter') el.click();
    if (e.altKey && e.key === 'ArrowUp') act(el, 'up');
    if (e.altKey && e.key === 'ArrowDown') act(el, 'down');
  });
  const hover = (e: Event) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('.qcard')?.dataset.id ?? null;
    if (id !== focused) link(id);
  };
  pane.addEventListener('pointerover', hover);
  pane.addEventListener('focusin', hover);
  pane.addEventListener('pointerleave', () => link(null));
  pane.addEventListener('dragstart', e => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.qcard[draggable]');
    if (!el) return;
    dragged = el.dataset.id!;
    el.classList.add('dragging');
    e.dataTransfer?.setData('text/plain', dragged);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  });
  const clear = () =>
    qsa('.dropBefore, .dropEnd, .dragging', pane).forEach(x => x.classList.remove('dropBefore', 'dropEnd', 'dragging'));
  pane.addEventListener('dragend', () => {
    dragged = null;
    clear();
  });
  const target = (e: DragEvent) => {
    const t = e.target as HTMLElement;
    const lane = t.closest<HTMLElement>('.qlane');
    if (!dragged || !lane || !['queued', 'waiting', 'blocked'].includes(lane.dataset.lane!)) return null;
    const card = t.closest<HTMLElement>('.qcard[draggable]');
    return card && card.dataset.id !== dragged ? { el: card, before: card.dataset.id! } : { el: lane, before: null };
  };
  pane.addEventListener('dragover', e => {
    const to = target(e);
    if (!to) return;
    e.preventDefault();
    clear();
    qs(`.qcard[data-id="${dragged}"]`, pane)?.classList.add('dragging');
    to.el.classList.add(to.before ? 'dropBefore' : 'dropEnd');
  });
  pane.addEventListener('drop', e => {
    const to = target(e);
    if (!to || !dragged) return;
    e.preventDefault();
    op({ op: 'move', id: dragged, before: to.before });
    dragged = null;
    clear();
  });
  addEventListener('resize', () => focused && link(focused));
}
