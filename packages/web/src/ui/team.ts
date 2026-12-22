import { webText } from '@shared/locales';
import { isActiveStatus, isPendingStatus } from '@shared/protocol';
import type { TaskList, TaskSummary } from '@shared/protocol';

import { $, esc, qsa } from '../dom';
import { ago } from '../format';
import { reactor } from '../reactor/reactor';
import type { AgentWork } from '../reactor/reactor';
import { S } from '../state';
import { addActivity } from './activity';
import { openAgent } from './agent-modal';
import { renderDeck, syncDeckLogs } from './deck';
import { renderProject } from './projects';
import { renderQueue, waitText } from './queue';
import { renderParallel } from './header';

const text = webText.team;
const FRESH_MS = 15 * 60_000;

/**
 * Each agent's most relevant task: a running one, otherwise one that waits (queued, waiting or blocked, shown dimmed),
 * otherwise the latest finished.
 */
export function taskByAgent(): Record<string, AgentWork> {
  const work: Record<string, AgentWork> = {};
  const rank = (t: TaskSummary) => (t.status === 'running' ? 2 : isPendingStatus(t.status) ? 1 : 0);
  for (const t of S.tasks.own) {
    if (!t.agent) continue;
    const prev = work[t.agent];
    const busy = isActiveStatus(t.status) || t.status === 'blocked';
    if (
      !prev ||
      rank(t) > rank(prev.task) ||
      (rank(t) === 0 && rank(prev.task) === 0 && (t.ended || 0) > (prev.ended || 0))
    ) {
      const queued = t.status !== 'running' && busy;
      work[t.agent] = {
        busy,
        queued,
        now: queued ? waitText(t) || text.waiting : t.last || t.title,
        started: t.started,
        ended: t.ended,
        task: t,
        elapsed: busy && !queued ? ago(Date.now() - t.started!) : queued ? webText.taskStatus[t.status] : '',
      };
    }
  }
  return work;
}

/** Last step seen per task, so every new step lands in the work log once. */
const agentSteps: Record<string, string> = {};

/** New task list from the server (or a tick of the clock): log, project pane, cards, scene and the team list. */
export function renderTasks(list?: TaskList): void {
  if (list) {
    for (const t of list.own) {
      const step = `${t.title}: ${t.last || t.status}`;
      if (t.agent && t.status === 'running' && t.last && agentSteps[t.id] !== step)
        addActivity({ kind: 'task', who: S.agents[t.agent]?.name, text: step });
      agentSteps[t.id] = step;
    }
    S.tasks = list;
    if (S.tab && !['todo', 'queue'].includes(S.tab)) void renderProject();
    syncDeckLogs();
    renderParallel();
  }
  renderQueue();
  const work = taskByAgent();
  reactor.setWork(work);
  renderDeck();
  const busy = S.tasks.own.filter(t => t.status === 'running').length;
  $('teamHint').textContent = busy ? text.busy(busy) : text.allFree;
  $('team').innerHTML = Object.entries(S.agents)
    .map(([id, a]) => {
      const w = work[id];
      const fresh = w && !w.busy && w.ended && Date.now() - w.ended < FRESH_MS;
      const state = w?.queued
        ? webText.taskStatus[w.task.status]
        : w?.busy
          ? text.working(w.elapsed)
          : fresh
            ? webText.taskStatus[w.task.status] || w.task.status
            : text.free;
      const now = w?.busy ? w.now : fresh ? w.task.title : a.role;
      return `<button class="agent ${w?.busy ? 'busy' : ''} ${fresh ? 'fresh' : ''}" style="--c:${a.color}" data-agent="${id}"><span class="av">${a.name[0]}</span><span class="who">${a.name}<span>${a.role}</span></span><span class="state">${esc(state)}</span><span class="now">${esc(now || '')}</span></button>`;
    })
    .join('');
  const ext = S.tasks.external || [];
  if (ext.length) {
    $('team').insertAdjacentHTML(
      'beforeend',
      `<div class="meta" style="margin-top:4px">${text.yourSessions} ${ext.map(e => `${esc(e.name || e.cwd.split(/[\\/]/).pop())} <span style="color:${e.status === 'busy' ? 'var(--amber)' : 'var(--faint)'}">${e.status === 'busy' ? webText.taskStatus.running : e.status}</span>`).join(' · ')}</div>`
    );
  }
  qsa('[data-agent]', $('team')).forEach(b => (b.onclick = () => void openAgent(b.dataset.agent!)));
}
