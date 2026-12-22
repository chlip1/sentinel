import { language, webText } from '@shared/locales';
import type { UsageLimit, UsageLimits } from '@shared/protocol';

import { $, $maybe, esc, qs, setHtml } from '../dom';
import { MOBILE } from '../env';
import { sameDay, timeLeft } from '../format';

const text = webText.limits;
const REFRESH_MS = 30_000;
/** The limits shown all the time; the panel lists every one Claude Code reports. */
const MAIN = ['session', 'weekly_all'];

const TIME: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };
const WEEKDAY: Intl.DateTimeFormatOptions = { weekday: 'short', ...TIME };
const DATE: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short', ...TIME };

let last: UsageLimits | null = null;

const when = (at: number, later: Intl.DateTimeFormatOptions) =>
  new Date(at).toLocaleString(language.tag, sameDay(at) ? TIME : later);

const nameOf = (l: UsageLimit) => [text.names[l.kind] ?? l.kind, l.scope].filter(Boolean).join(' · ');

/** The window has renewed since the reading, so its percentage no longer applies. */
const renewed = (l: UsageLimit) => l.resetsAt !== null && l.resetsAt <= Date.now();

const percent = (l: UsageLimit) => (renewed(l) ? '—' : `${Math.round(l.percent)}%`);

const bar = (l: UsageLimit) =>
  `<span class="limBar"><i style="width:${renewed(l) ? 0 : Math.min(100, Math.max(0, l.percent))}%"></i></span>`;

const tone = (l: UsageLimit) => (renewed(l) ? 'renewed' : l.severity);

const meter = (l: UsageLimit) =>
  `<span class="lim ${tone(l)}"><span class="limName">${esc(text.short[l.kind] ?? l.kind)}</span>${bar(l)}<b>${percent(l)}</b><time>${l.resetsAt && !renewed(l) ? when(l.resetsAt, WEEKDAY) : ''}</time></span>`;

function renewal(l: UsageLimit): string {
  if (l.resetsAt === null) return text.noTime;
  if (renewed(l)) return text.renewed;
  return text.renews(when(l.resetsAt, DATE), timeLeft(l.resetsAt - Date.now()));
}

const row = (l: UsageLimit) =>
  `<div class="limRow ${tone(l)}"><div><span class="limName">${esc(nameOf(l))}</span><b>${percent(l)}</b></div>${bar(l)}<small>${esc(renewal(l))}</small></div>`;

export function closeLimits(): void {
  const panel = $maybe('limitsPanel');
  if (panel) panel.hidden = true;
  $maybe('limits')?.classList.remove('open');
}

/** Created with the first reading: in the header on desktop, a strip under it on the phone. */
function create() {
  const button = document.createElement('button');
  button.id = 'limits';
  const panel = document.createElement('div');
  panel.id = 'limitsPanel';
  panel.className = 'settings';
  panel.hidden = true;
  const header = qs('.top');
  header.append(panel);
  if (MOBILE) header.after(button);
  else {
    const sep = document.createElement('span');
    sep.className = 'sep';
    $('stateBtn').before(button, sep);
  }
  button.onclick = () => {
    panel.hidden = !panel.hidden;
    button.classList.toggle('open', !panel.hidden);
    if (!MOBILE) panel.style.right = `${header.getBoundingClientRect().right - button.getBoundingClientRect().right}px`;
    button.blur();
  };
  addEventListener(
    'click',
    e => {
      if (!panel.contains(e.target as Node) && !button.contains(e.target as Node)) closeLimits();
    },
    true
  );
  setInterval(() => renderLimits(last), REFRESH_MS);
}

/** How much of the Claude subscription is used and when it renews; nothing is shown without real numbers. */
export function renderLimits(limits: UsageLimits | null | undefined): void {
  if (!limits) return;
  last = limits;
  if (!$maybe('limits')) create();
  const main = limits.limits.filter(l => MAIN.includes(l.kind));
  const button = $('limits');
  button.hidden = !main.length;
  button.title = text.title;
  setHtml(button, main.map(meter).join(''));
  const corners = ['tl', 'tr', 'bl', 'br'].map(c => `<i class="c ${c}"></i>`).join('');
  const readAt = `<div class="limNote">${esc(text.readAt(when(limits.at, WEEKDAY)))}</div>`;
  setHtml(
    $('limitsPanel'),
    `${corners}<div class="limTitle">${text.title}</div>${limits.limits.map(row).join('')}${readAt}`
  );
}
