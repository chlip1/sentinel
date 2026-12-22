import { serverText } from '@shared/locales';
import { TASK_STATUS } from '@shared/protocol';
import type {
  BriefingSection,
  PullRequestItem,
  PullRequestsState,
  Reminder,
  TaskSummary,
  Todo,
} from '@shared/protocol';

import { finishedLabel } from '../workers/announce';
import { localClock } from './schedule';

/** How far back "overnight" reaches when there was no briefing before. */
export const OVERNIGHT_MS = 12 * 3600_000;
const MAX_OVERNIGHT_MS = 36 * 3600_000;

/** Text from outside (GitHub) without what the card's markdown would turn into emphasis, code or a link. */
const plain = (s: string) => s.replace(/`/g, "'").replace(/\*/g, '∗').replace(/\]\(/g, '] (');

const section = (title: string, lines: string[]): BriefingSection | null => (lines.length ? { title, lines } : null);

const prName = (p: PullRequestItem) => `${p.repo}#${p.number} ${plain(p.title)}`;

/** Pull requests the owner was asked to review, then the owner's own that still wait for one; never drafts. */
export function pullRequestSection(state: PullRequestsState | null): BriefingSection | null {
  if (!state) return null;
  const text = serverText.briefing;
  const ci = (p: PullRequestItem) => (p.ci === 'failing' ? ` · ${text.ciFailing}` : '');
  const toReview = state.toReview.filter(p => !p.draft).map(p => text.toReview(prName(p)) + ci(p));
  const waiting = state.mine
    .filter(p => !p.draft && (p.review === 'required' || p.review === 'none'))
    .map(p => text.waiting(prName(p)) + ci(p));
  return section(text.pullRequests, [...toReview, ...waiting]);
}

/** Tasks that ended since the last briefing (or the last 12 hours), stopped ones left out. */
export function agentSection(
  tasks: TaskSummary[],
  agentName: (key: string | null) => string,
  since: number | null,
  now: number
): BriefingSection | null {
  const from = Math.max(since ?? now - OVERNIGHT_MS, now - MAX_OVERNIGHT_MS);
  const ended = tasks
    .filter(w => (w.status === TASK_STATUS.done || w.status === TASK_STATUS.failed) && (w.ended ?? 0) >= from)
    .sort((a, b) => (a.ended ?? 0) - (b.ended ?? 0));
  return section(
    serverText.briefing.agents,
    ended.map(w => serverText.briefing.agent(agentName(w.agent), w.title, finishedLabel(w)))
  );
}

/** Open tasks due today or earlier. */
export function todoSection(todos: Todo[], today: string): BriefingSection | null {
  const text = serverText.briefing;
  const due = todos
    .filter(t => !t.done && t.due && t.due.slice(0, 10) <= today)
    .sort((a, b) => a.due!.localeCompare(b.due!));
  return section(
    text.tasks,
    due.map(t => (t.due!.slice(0, 10) < today ? text.overdue(t.text, t.due!.slice(0, 10)) : t.text))
  );
}

/** Reminders still to come today, with their time. */
export function reminderSection(reminders: Reminder[], now: number, timeZone: string | null): BriefingSection | null {
  const today = localClock(now, timeZone).date;
  const lines = reminders
    .filter(r => !r.fired && localClock(r.at, timeZone).date === today)
    .sort((a, b) => a.at - b.at)
    .map(r => {
      const { minutes } = localClock(r.at, timeZone);
      const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
      const mm = String(minutes % 60).padStart(2, '0');
      return `${hh}:${mm} ${r.text}`;
    });
  return section(serverText.briefing.reminders, lines);
}
