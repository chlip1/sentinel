import { language, webText } from '@shared/locales';
import { isActiveStatus } from '@shared/protocol';
import type { WorkerTask } from '@shared/protocol';

import { $, $maybe, esc, qsa } from '../dom';
import { fetchTask } from '../net/api';
import { send } from '../net/socket';
import { md } from '../render/markdown';
import { S } from '../state';

const text = webText.agent;
const SHOWN_TASKS = 5;
const LOG_LINES = 14;

function taskDetails(t: WorkerTask, color: string): string {
  return `<div style="--c:${color};margin-bottom:18px"><h3 style="color:${color}">${esc(t.title)} <span style="color:var(--dim);font-weight:400">· ${esc(webText.taskStatus[t.status] || t.status)} · ${new Date(t.started || t.queued).toLocaleString(language.tag)}${t.worktree ? ' · worktree' : ''}</span></h3>
        ${isActiveStatus(t.status) || t.status === 'blocked' ? `<button class="chip" data-stop="${t.id}" style="margin:6px 0">${text.stop}</button>` : ''}
        <div class="log">${(t.log || [])
          .slice(-LOG_LINES)
          .map(l => `<div>${esc(l)}</div>`)
          .join('')}</div>
        ${t.result ? `<button class="chip copy" data-copy="${t.id}">${text.copy}</button>` + md(t.result) : ''}
        ${t.sessionId ? `<p style="color:var(--faint);font-size:12px">${text.resume} <code>cd ${esc(t.cwd || '')} && claude --resume ${t.sessionId}</code></p>` : ''}</div>`;
}

/** The agent's sheet: a field to delegate a task and its recent tasks with log, result and resume command. */
export async function openAgent(id: string, focusTask?: string): Promise<void> {
  const a = S.agents[id]!;
  const mine = S.tasks.own
    .filter(t => t.agent === id)
    .sort((x, y) => Number(y.id === focusTask) - Number(x.id === focusTask));
  $('modalTitle').textContent = `${a.name} · ${a.role}`;
  const delegate = `<form class="delegate" id="delegate" style="--c:${a.color}"><input id="delegateText" placeholder="${text.placeholder(esc(a.name))}" autocomplete="off"><button>${text.delegate}</button></form>`;
  const body = $('modalBody');
  if (!mine.length) body.innerHTML = delegate + `<p class="empty">${text.noTasks(a.name)}</p>`;
  else {
    const details = await Promise.all(mine.slice(0, SHOWN_TASKS).map(t => fetchTask(t.id)));
    body.innerHTML = delegate + details.map(t => taskDetails(t, a.color)).join('');
    qsa('[data-stop]', body).forEach(b => (b.onclick = () => send({ type: 'taskStop', id: b.dataset.stop! })));
    qsa('[data-copy]', body).forEach(
      b =>
        (b.onclick = async () => {
          const t = details.find(d => d.id === b.dataset.copy);
          await navigator.clipboard.writeText(t?.result || '');
          b.textContent = text.copied;
        })
    );
  }
  $<HTMLFormElement>('delegate').onsubmit = e => {
    e.preventDefault();
    const v = $<HTMLInputElement>('delegateText').value.trim();
    if (!v) return;
    send({ type: 'taskStart', agent: id, prompt: v });
    $('modal').hidden = true;
  };
  $('modal').hidden = false;
  setTimeout(() => $maybe('delegateText')?.focus(), 50);
}

export function initAgentModal(): void {
  $('modalClose').onclick = () => ($('modal').hidden = true);
  $('modal').onclick = e => {
    if (e.target === $('modal')) $('modal').hidden = true;
  };
}
