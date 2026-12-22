import type { HelloMessage, ProjectEntry } from '@shared/protocol';

import { $, esc, qs, qsa } from '../dom';
import { MOBILE } from '../env';
import { FIXED_TABS, S } from '../state';
import { bootStep } from './boot';
import { renderAutostart } from './header';
import { leftTab, setLeftTab, setTab } from './tabs';
import { followTerminal } from './terminal';

const DATA_WAIT_MS = 12_000;
let dataTimer: ReturnType<typeof setTimeout> | undefined;
let hasPortfolio = false;

/** An older server without a project list: projects from the agents. */
function projectsFromAgents(m: HelloMessage): ProjectEntry[] {
  return [
    ...new Set(
      Object.values(m.agents || {})
        .map(a => a.project)
        .filter(Boolean)
    ),
  ].map(id => ({
    id,
    label: id,
    agent: Object.entries(m.agents).find(([, a]) => a.project === id)?.[0] ?? null,
  }));
}

/**
 * The left panel holds the portfolio module's tabs and the pull requests tab, whichever are on. Without the portfolio
 * it is pull requests alone; with neither there is no left panel. The phone shows pull requests in a view of their
 * own, so its net worth view keeps to the portfolio.
 */
function applyLeftPanel(hasPullRequests: boolean): void {
  document.body.classList.toggle('noLeft', !hasPortfolio && !hasPullRequests);
  document.body.classList.toggle('noWorth', !hasPortfolio);
  qs('#ltabs [data-ltab="prs"]').hidden = !hasPullRequests;
  const tab = leftTab();
  if (!hasPortfolio && hasPullRequests) setLeftTab('prs');
  else if (tab === 'prs' && (!hasPullRequests || MOBILE)) setLeftTab('pos');
}

/** The server found `gh` signed in, or lost it: the pull requests tab comes or goes without a new hello. */
export const showPullRequests = (on: boolean): void => applyLeftPanel(on);

/**
 * The hello says what to show: projects, the look (`ui`) and module panels. A module field in the hello (even
 * `null`) switches its panel on; without the portfolio module the gate does not wait for data.
 */
export function applyHello(m: HelloMessage): void {
  S.ui = m.ui || {};
  followTerminal(m.terminal);
  hasPortfolio = 'portfolio' in m;
  S.hasHabits = 'habits' in m;
  applyLeftPanel(!!m.pullRequests);
  qs('#tabs [data-tab="habits"]').hidden = !S.hasHabits;
  $('alertChip').closest<HTMLElement>('.srow')!.hidden = Array.isArray(m.modules) && !m.modules.length && !S.ui.alerts;
  renderAutostart(m.autostart);
  if (!S.hasHabits && S.tab === 'habits') setTab('todo');
  if (!hasPortfolio || m.portfolio) bootStep('data');
  else {
    clearTimeout(dataTimer);
    dataTimer = setTimeout(() => bootStep('data'), DATA_WAIT_MS);
  }
  const projects = m.projects || projectsFromAgents(m);
  S.projects = projects;
  if (!projects.some(p => p.id === S.proj)) S.proj = projects[0]?.id || null;
  qs('#tabs [data-tab="proj"]').hidden = !projects.length;
  const sel = $('projsel');
  sel.innerHTML = projects
    .map(p => `<button data-proj="${esc(p.id)}" class="${p.id === S.proj ? 'on' : ''}">${esc(p.label)}</button>`)
    .join('');
  qsa('button', sel).forEach(
    b =>
      (b.onclick = () => {
        S.proj = b.dataset.proj!;
        qsa('button', sel).forEach(x => x.classList.toggle('on', x === b));
        setTab(S.proj, 'proj');
      })
  );
  if (!projects.length && !FIXED_TABS.includes(S.tab)) setTab('todo');
}
