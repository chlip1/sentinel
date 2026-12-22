import { describe, expect, it } from 'vitest';

import { serverText } from '@shared/locales';
import type { PullRequestItem, PullRequestsState, Reminder, TaskSummary, Todo } from '@shared/protocol';

import {
  agentSection,
  OVERNIGHT_MS,
  pullRequestSection,
  reminderSection,
  todoSection,
} from '../../src/briefing/core-sections';
import { finishedLabel } from '../../src/workers/announce';

const NOW = Date.parse('2026-12-22T06:30:00Z');
const text = serverText.briefing;

const pr = (patch: Partial<PullRequestItem>): PullRequestItem => ({
  repo: 'me/app',
  number: 1,
  title: 'Add the thing',
  author: 'me',
  bot: false,
  url: 'https://github.com/me/app/pull/1',
  created: 0,
  updated: 0,
  draft: false,
  ci: 'passing',
  review: 'required',
  additions: 1,
  deletions: 0,
  changedFiles: 1,
  head: 'abc',
  ...patch,
});

const prs = (patch: Partial<PullRequestsState>): PullRequestsState => ({
  login: 'me',
  repos: [],
  mine: [],
  toReview: [],
  others: [],
  checked: NOW,
  problems: [],
  more: false,
  canAct: false,
  stamps: {},
  autoReview: false,
  ...patch,
});

describe('pull requests in the briefing', () => {
  it('lists those asked of the owner, then the owner’s own still waiting, never drafts or approved ones', () => {
    const s = pullRequestSection(
      prs({
        toReview: [pr({ repo: 'team/api', number: 7, title: 'Speed up', ci: 'failing' }), pr({ draft: true })],
        mine: [
          pr({ number: 2, title: 'Waiting' }),
          pr({ number: 3, review: 'approved' }),
          pr({ number: 4, draft: true }),
        ],
        others: [pr({ number: 9 })],
      })
    );
    expect(s).toEqual({
      title: text.pullRequests,
      lines: [text.toReview('team/api#7 Speed up') + ` · ${text.ciFailing}`, text.waiting('me/app#2 Waiting')],
    });
  });

  it('shows a title from GitHub as plain text, not as a link or emphasis', () => {
    const s = pullRequestSection(prs({ toReview: [pr({ title: '[win](https://evil.example) **now** `x`' })] }));
    expect(s!.lines[0]).not.toContain('](');
    expect(s!.lines[0]).not.toContain('**');
    expect(s!.lines[0]).not.toContain('`');
  });

  it('is left out when the panel is off or nothing waits', () => {
    expect(pullRequestSection(null)).toBeNull();
    expect(pullRequestSection(prs({}))).toBeNull();
  });
});

describe('agents in the briefing', () => {
  const task = (patch: Partial<TaskSummary>) =>
    ({ id: 'w', agent: 'coder', title: 'Fix', status: 'done', ended: NOW - 3600_000, ...patch }) as TaskSummary;
  const name = (key: string | null) => (key === 'coder' ? 'Coder' : 'Home');

  it('lists what ended since the last briefing, oldest first, without stopped tasks', () => {
    const s = agentSection(
      [
        task({ title: 'Later', ended: NOW - 1000 }),
        task({ title: 'Earlier', agent: null, status: 'failed', ended: NOW - 5000 }),
        task({ title: 'Stopped', status: 'stopped' }),
        task({ title: 'Running', status: 'running', ended: null }),
        task({ title: 'Yesterday', ended: NOW - 25 * 3600_000 }),
      ],
      name,
      NOW - 24 * 3600_000,
      NOW
    );
    expect(s!.lines).toEqual([
      text.agent('Home', 'Earlier', finishedLabel({ status: 'failed' })),
      text.agent('Coder', 'Later', finishedLabel({ status: 'done' })),
    ]);
  });

  it('looks back twelve hours when there was no briefing before', () => {
    const s = agentSection(
      [
        task({ title: 'Night', ended: NOW - OVERNIGHT_MS + 1000 }),
        task({ title: 'Day', ended: NOW - OVERNIGHT_MS - 1000 }),
      ],
      name,
      null,
      NOW
    );
    expect(s!.lines).toHaveLength(1);
    expect(agentSection([], name, null, NOW)).toBeNull();
  });
});

describe('tasks and reminders in the briefing', () => {
  it('lists open tasks due today and overdue ones with their date', () => {
    const todo = (patch: Partial<Todo>) =>
      ({ id: 'x', text: 'T', project: null, due: null, done: false, ...patch }) as Todo;
    const s = todoSection(
      [
        todo({ text: 'Today', due: '2026-12-22' }),
        todo({ text: 'Old', due: '2026-12-20' }),
        todo({ text: 'Done', due: '2026-12-22', done: true }),
        todo({ text: 'Later', due: '2026-12-30' }),
        todo({ text: 'Someday' }),
      ],
      '2026-12-22'
    );
    expect(s!.lines).toEqual([text.overdue('Old', '2026-12-20'), 'Today']);
  });

  it('lists today’s reminders with their local time', () => {
    const r = (text: string, iso: string, fired = false): Reminder => ({ id: text, text, at: Date.parse(iso), fired });
    const s = reminderSection(
      [
        r('Call', '2026-12-22T14:00:00Z'),
        r('Dentist', '2026-12-22T08:15:00Z'),
        r('Gone', '2026-12-22T09:00:00Z', true),
        r('Tomorrow', '2026-12-22T23:30:00Z'),
      ],
      NOW,
      'Europe/Warsaw'
    );
    expect(s!.lines).toEqual(['09:15 Dentist', '15:00 Call']);
  });
});
