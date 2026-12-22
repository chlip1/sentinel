import { LOCALES, serverText } from '@shared/locales';
import { TASK_STATUS } from '@shared/protocol';
import type { PushNotice, Reminder, WorkerTask } from '@shared/protocol';

import { short } from '../util/text';

const MAX_CHARS = 100;

/** Text fit for a locked screen: one short line with amounts of money hidden, in whichever language it was written. */
export function forLockScreen(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim();
  return short(
    Object.values(LOCALES).reduce((t, l) => t.replace(l.language.amount, '…'), line),
    MAX_CHARS
  );
}

/** Who finished and what, without the result; `null` for a task somebody has just stopped by hand. */
export function taskNotice(w: WorkerTask, agent: string | null, label: string): PushNotice | null {
  if (w.status === TASK_STATUS.stopped) return null;
  return {
    title: serverText.tasks.toast(agent, label),
    body: forLockScreen(w.title),
    tag: `task-${w.id}`,
  };
}

/** How a plan ended, under its title; one notification per plan. */
export const planNotice = (plan: string, outcome: string, title: string): PushNotice => ({
  title: outcome,
  body: forLockScreen(title),
  tag: `plan-${plan}`,
});

/** What is blocked, without why: the cause is in the window. */
export const blockedNotice = (first: WorkerTask, titles: string): PushNotice => ({
  title: serverText.queue.blocked,
  body: forLockScreen(titles),
  tag: `blocked-${first.id}`,
});

export const reminderNotice = (r: Reminder): PushNotice => ({
  title: serverText.reminder.title,
  body: forLockScreen(r.text),
  tag: `reminder-${r.id}`,
});

/** Only the title: the text of a module's alert may hold amounts, prices and names of clients. */
export function alertNotice(alert: string): PushNotice {
  const title = forLockScreen(alert);
  return { title, body: serverText.push.details, tag: `alert-${title}` };
}

export const terminalNotice = (text: string): PushNotice => ({
  title: serverText.terminal.notice.title,
  body: text,
  tag: 'terminal',
});

/** One at a time: the result replaces the request. */
export const approvalNotice = (text: string): PushNotice => ({
  title: serverText.approvals.notice.title,
  body: text,
  tag: 'approval',
});

export const enabledNotice = (): PushNotice => ({
  title: serverText.push.enabled.title,
  body: serverText.push.enabled.text,
  tag: 'push-enabled',
});

/** Which pull request and why, never what it changes or its title. */
export const pullRequestNotice = (text: string, key: string): PushNotice => ({
  title: serverText.pullRequests.notice.title,
  body: forLockScreen(text),
  tag: `pull-request-${key}`,
});
