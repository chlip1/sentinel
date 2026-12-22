import { webText } from '@shared/locales';

import { ask } from '../actions';
import { $, esc, qsa } from '../dom';
import { send } from '../net/socket';
import { S } from '../state';
import { toggleContinuous } from '../audio/ptt';
import { openAgent } from './agent-modal';
import { toggleHistory } from './conversation';
import { openTerminalPanel } from './terminal';

interface Command {
  label: string;
  /** The hint on the right: a key, a category or the agent's role. */
  k: string;
  run(): void;
}

const text = webText.palette;

let palSel = 0;
let palItems: Command[] = [];

/** The ⌘K list: briefing, the owner's commands (`ui.commands`), agents, settings and the conversation. */
function commands(): Command[] {
  const agents = Object.entries(S.agents);
  return [
    { label: text.briefing, k: text.kinds.conversation, run: () => ask(webText.asks.briefing) },
    ...(S.ui.commands || [])
      .filter(c => c?.label && c.ask)
      .map(c => ({ label: c.label, k: c.k || text.kinds.conversation, run: () => ask(c.ask) })),
    ...(agents.length ? [{ label: text.team, k: text.kinds.conversation, run: () => ask(webText.asks.team) }] : []),
    { label: text.dayPlan, k: text.kinds.conversation, run: () => ask(webText.asks.dayPlan) },
    ...agents.map(([id, a]) => ({ label: text.delegate(a.name), k: a.role, run: () => void openAgent(id) })),
    {
      label: S.brain.mode === 'deep' ? text.switchToFast : text.switchToDeep,
      k: text.kinds.settings,
      run: () => send({ type: 'mode', mode: S.brain.mode === 'deep' ? 'fast' : 'deep' }),
    },
    { label: S.continuous ? text.continuousOff : text.continuousOn, k: 'V', run: () => toggleContinuous() },
    {
      label: S.settings.speak ? text.mute : text.unmute,
      k: 'M',
      run: () => send({ type: 'settings', settings: { speak: !S.settings.speak } }),
    },
    { label: text.history, k: 'H', run: () => toggleHistory() },
    ...(S.terminal ? [{ label: text.terminal, k: text.kinds.screen, run: openTerminalPanel }] : []),
    { label: text.closeCard, k: text.kinds.screen, run: () => ($('hud').hidden = true) },
    { label: text.newConversation, k: text.kinds.session, run: () => $('newSession').click() },
  ];
}

const highlight = () => qsa('li', $('paletteList')).forEach((x, j) => x.classList.toggle('sel', j === palSel));

/** Filters by the query; a query also offers: ask Sentinel, add to the list, remind me. */
function renderPalette() {
  const q = $<HTMLInputElement>('paletteInput').value.trim();
  const ql = q.toLowerCase();
  let items = commands().filter(c => !ql || c.label.toLowerCase().includes(ql) || c.k.toLowerCase().includes(ql));
  if (q) {
    items = [
      ...items,
      { label: text.ask(q), k: 'Enter', run: () => ask(q) },
      { label: text.addTodo(q), k: text.kinds.todo, run: () => send({ type: 'todo', op: 'add', text: q }) },
      { label: text.remind(q), k: text.kinds.reminder, run: () => ask(webText.asks.reminder(q)) },
    ];
  }
  palSel = Math.min(palSel, items.length - 1);
  $('paletteList').innerHTML = items
    .map(
      (c, i) =>
        `<li class="${i === palSel ? 'sel' : ''}" data-i="${i}"><span>${esc(c.label)}</span><span class="k">${esc(c.k)}</span></li>`
    )
    .join('');
  qsa('li', $('paletteList')).forEach(li => {
    li.onclick = () => runPalette(items[+li.dataset.i!]);
    li.onmouseenter = () => {
      palSel = +li.dataset.i!;
      highlight();
    };
  });
  palItems = items;
}

function runPalette(item: Command | undefined) {
  closePalette();
  item?.run();
}

export function openPalette(): void {
  $('palette').hidden = false;
  $<HTMLInputElement>('paletteInput').value = '';
  palSel = 0;
  renderPalette();
  $('paletteInput').focus();
}

export function closePalette(): void {
  $('palette').hidden = true;
}

export function initPalette(): void {
  const input = $<HTMLInputElement>('paletteInput');
  input.oninput = () => {
    palSel = 0;
    renderPalette();
  };
  input.onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = palItems.length;
      palSel = (palSel + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
      highlight();
      $('paletteList').children[palSel]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const q = input.value.trim();
      const filtered = palItems;
      const asksFreely = q && !commands().some(c => c.label.toLowerCase().includes(q.toLowerCase()));
      runPalette(asksFreely ? filtered.find(c => c.k === 'Enter') : filtered[palSel]);
    } else if (e.key === 'Escape') closePalette();
  };
  $('palette').onclick = e => {
    if (e.target === $('palette')) closePalette();
  };
}
