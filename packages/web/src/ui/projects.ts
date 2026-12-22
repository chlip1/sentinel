import { webText } from '@shared/locales';
import type { Funnel, ProjectInfo, TaskSummary, Todo } from '@shared/protocol';

import { $, $maybe, esc, qsa } from '../dom';
import { relTime } from '../format';
import { fetchProject } from '../net/api';
import { FIXED_TABS, S } from '../state';
import { openAgent } from './agent-modal';
import { dueBadge } from './todos';

const text = webText.projects;
const projectData: Record<string, ProjectInfo> = {};
let lastFunnel: Funnel | null = null;

/** New funnel data; redrawn when its project is open. */
export function renderFunnel(f: Funnel | null | undefined): void {
  if (!f) return;
  lastFunnel = f;
  if (S.tab && S.tab === S.ui.funnelProject) void renderProject();
}

function funnelSection(f: Funnel): string {
  const steps: [string, number][] = [
    [text.funnel.contacted, f.contacted],
    [text.funnel.replied, f.replied],
    [text.funnel.interested, f.interested],
    [text.funnel.clients, f.clients],
  ];
  const bars = steps
    .map(
      ([l, n]) =>
        `<div class="fstep"><span>${l}</span><span class="b" style="width:${Math.max(1.5, (n / Math.max(1, f.contacted)) * 100)}%"></span><span class="n">${n}</span></div>`
    )
    .join('');
  const hot = (f.hot || [])
    .map(h => `<div><b>${esc(h.name)}</b> · ${esc(h.last.replace(/^\d{4}-\d\d-\d\d\s*/, '').slice(0, 110))}</div>`)
    .join('');
  return `<section><div class="kicker">${text.funnel.title}</div><div class="funnel">${bars}<div class="meta">${text.funnel.summary(f.contactedLast7, f.contacted ? Math.round((f.replied / f.contacted) * 100) : 0)}</div></div></section>
      <section><div class="kicker">${text.funnel.hot} <span class="hint">${(f.hot || []).length}</span></div><div class="hot">${hot}</div></section>`;
}

const taskRow = (t: TaskSummary) =>
  `<li class="task" data-agent="${t.agent || ''}"><span><b>${esc(t.title)}</b><br>${esc(t.last || '')}</span><span class="st" style="color:${t.status === 'running' ? 'var(--amber)' : t.status === 'done' ? 'var(--gain)' : 'var(--faint)'}">${esc(webText.taskStatus[t.status] || t.status)}</span></li>`;

const todoRow = (t: Todo) => `<li><span>${esc(t.text)}</span><span class="w">${dueBadge(t)}</span></li>`;

/** The open project: branch and changes, a delegate button, the funnel, the agents' tasks, to-dos and commits. */
export async function renderProject(fetchNew?: boolean): Promise<void> {
  const id = S.tab;
  if (FIXED_TABS.includes(id) || !S.projects.some(p => p.id === id)) return;
  if (fetchNew || !projectData[id]) {
    try {
      projectData[id] = await fetchProject(id);
    } catch {}
  }
  const p = projectData[id];
  if (!p || S.tab !== id) return;
  const agentId = S.projects.find(x => x.id === id)?.agent || p.agent;
  const agent = agentId ? S.agents[agentId] : undefined;
  const tasks = S.tasks.own.filter(t => t.project === id).slice(0, 5);
  const todos = S.todos.filter(t => !t.done && (t.project || '').toLowerCase() === id);
  const f = id === S.ui.funnelProject ? lastFunnel : null;
  $('projectPane').innerHTML = `
    <div><div class="phead"><h4>${esc(p.label)}</h4><span>${esc(p.branch || '')}</span></div>
      <div class="pmeta"><span>${p.dirty ? `<b>${p.dirty}</b> ${text.uncommitted}` : text.clean}</span><span>${p.commits[0] ? text.lastCommit(relTime(+p.commits[0].when)) : ''}</span></div></div>
    ${agent ? `<button class="pdelegate" style="--c:${agent.color}" id="pDelegate">${text.delegate(esc(agent.name))}</button>` : ''}
    ${f ? funnelSection(f) : ''}
    <section><div class="kicker">${text.agents}</div><ul class="plist">${tasks.length ? tasks.map(taskRow).join('') : `<li class="empty">${text.noTasks}</li>`}</ul></section>
    <section><div class="kicker">${text.todos}</div><ul class="plist">${todos.length ? todos.map(todoRow).join('') : `<li class="empty">${text.noTodos(esc(p.label))}</li>`}</ul></section>
    <section><div class="kicker">${text.commits}</div><ul class="plist">${p.commits.map(c => `<li><span>${esc(c.subject)}</span><span class="w">${relTime(+c.when)}</span></li>`).join('')}</ul></section>`;
  $maybe('pDelegate')?.addEventListener('click', () => void openAgent(agentId!));
  qsa('li.task', $('projectPane')).forEach(li => {
    if (li.dataset.agent) li.onclick = () => void openAgent(li.dataset.agent!);
  });
}
