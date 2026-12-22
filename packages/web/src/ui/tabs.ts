import { qs, qsa } from '../dom';
import { FIXED_TABS, S } from '../state';
import { renderHabits } from './habits';
import { renderNotes } from './notes';
import { renderProject } from './projects';
import { renderQueue } from './queue';

const PANES = ['todo', 'queue', 'habits', 'work', 'notes'];

/** Switches the right panel to a tab: to-dos, queue, habits, work log, notes or a project ("proj" = the chosen one). */
export function setTab(tab: string, btn?: string): void {
  if (tab === 'proj') tab = S.proj || 'todo';
  S.tab = tab;
  const active = btn || (FIXED_TABS.includes(tab) ? tab : 'proj');
  qsa('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === active));
  for (const pane of PANES) qs(`[data-pane="${pane}"]`).hidden = tab !== pane;
  qs('[data-pane="project"]').hidden = FIXED_TABS.includes(tab);
  if (tab === 'notes') void renderNotes();
  if (tab === 'queue') renderQueue();
  if (tab === 'habits') renderHabits();
  else if (!['todo', 'queue', 'work', 'notes'].includes(tab)) void renderProject(true);
}

/** The left panel's open tab: positions, allocation, Bitcoin, results or pull requests. */
export const leftTab = (): string => document.querySelector<HTMLElement>('#ltabs button.on')?.dataset.ltab || 'pos';

/** Switches the left panel to a tab of the portfolio module (pos, alloc, btc, stats) or of pull requests (prs). */
export function setLeftTab(tab: string): void {
  qsa('#ltabs button').forEach(b => b.classList.toggle('on', b.dataset.ltab === tab));
  qsa('.lpane').forEach(p => (p.hidden = p.dataset.lpane !== tab));
}

export function initTabs(): void {
  qsa('#tabs button').forEach(b => (b.onclick = () => setTab(b.dataset.tab!)));
  qsa('#ltabs button').forEach(b => (b.onclick = () => setLeftTab(b.dataset.ltab!)));
}
