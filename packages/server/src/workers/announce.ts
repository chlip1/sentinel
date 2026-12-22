import { serverText } from '@shared/locales';
import { TASK_STATUS } from '@shared/protocol';
import type { PushNotice, WorkerTask } from '@shared/protocol';

import type { Brain } from '../brain/brain';
import type { SentinelConfig } from '../config';
import type { Conversation } from '../conversation/conversation';
import type { Hub } from '../hub/hub';
import { blockedNotice, planNotice, taskNotice } from '../push/notices';
import type { Speaker } from '../speech/speaker';

export interface AnnounceDeps {
  config: SentinelConfig;
  hub: Hub;
  brain: Brain;
  speaker: Speaker;
  conversation: Conversation;
  notifyMac(title: string, text: string): void;
  notifyPhone(notice: PushNotice): void;
}

export function finishedLabel(w: Pick<WorkerTask, 'status'>): string {
  const text = serverText.tasks;
  switch (w.status) {
    case TASK_STATUS.done:
      return text.finished;
    case TASK_STATUS.stopped:
      return text.stopped;
    case TASK_STATUS.interrupted:
      return text.interrupted;
    default:
      return text.failed;
  }
}

const agentName = (d: AnnounceDeps, w: WorkerTask) => (w.agent ? (d.config.agents[w.agent]?.name ?? null) : null);

/**
 * A finished task is announced everywhere: work log, a note for the brain's next message, a spoken sentence (unless
 * the brain is talking), a toast that opens the agent, a macOS notification and one on the phone. A step of a plan
 * that succeeded only goes to the log, the brain and a toast: the plan as a whole is announced when it ends. A quiet
 * one, started by the core by itself, only in the work log.
 */
export function announceFinished(d: AnnounceDeps, w: WorkerTask): void {
  const text = serverText.tasks;
  const label = finishedLabel(w);
  const name = agentName(d, w);
  d.hub.activity('task', `${name ? name + ' · ' : ''}${w.title} · ${label}`);
  if (w.quiet) return;
  d.conversation.note(text.note(w.title, w.id, w.project, label));
  d.hub.toast(text.toast(name, label), w.title, w.status === TASK_STATUS.done ? 'gain' : 'loss', w.agent);
  if (w.plan && w.status === TASK_STATUS.done) return;
  if (!d.brain.busy) d.speaker.say((name ? name + ': ' : '') + text.spoken(w.title, label));
  d.notifyMac(text.notification(name), `${w.title}: ${label}`);
  const notice = taskNotice(w, name, label);
  if (notice) d.notifyPhone(notice);
}

/** None of the plan's tasks runs or waits any more: how it went, everywhere a finished task is announced. */
export function announcePlan(d: AnnounceDeps, tasks: WorkerTask[]): void {
  const text = serverText.queue;
  const first = tasks[0];
  if (!first?.plan) return;
  const count = (s: string) => tasks.filter(t => t.status === s).length;
  const done = count(TASK_STATUS.done);
  const blocked = count(TASK_STATUS.blocked);
  const failed = tasks.length - done - blocked - count(TASK_STATUS.stopped);
  const summary = text.summary(done, tasks.length, failed, blocked);
  const title = first.planTitle ?? serverText.tasks.planTitle;
  const ok = done === tasks.length;
  d.hub.activity('task', `${title} · ${summary}`);
  d.conversation.note(text.planNote(title, first.plan, summary));
  d.hub.toast(ok ? text.planDone : text.planIssues, `${title} · ${summary}`, ok ? 'gain' : 'loss');
  if (!d.brain.busy) d.speaker.say(text.planSpoken(title, summary));
  d.notifyMac(text.notification, `${title}: ${summary}`);
  d.notifyPhone(planNotice(first.plan, ok ? text.planDone : text.planIssues, title));
}

/**
 * Tasks that will not start until somebody decides: a toast, the log and the brain, and on the Mac and the phone
 * unless the task they wait for was stopped by hand.
 */
export function announceBlocked(d: AnnounceDeps, tasks: WorkerTask[], cause: WorkerTask): void {
  const text = serverText.queue;
  const titles = tasks.map(t => t.title).join(', ');
  d.hub.activity('task', `${text.blocked}: ${text.blockedText(titles, cause.title)}`);
  d.conversation.note(text.blockedNote(titles, cause.title, cause.id));
  d.hub.toast(text.blocked, text.blockedText(titles, cause.title), 'loss');
  if (cause.status === TASK_STATUS.stopped) return;
  d.notifyMac(text.notification, text.blockedText(titles, cause.title));
  d.notifyPhone(blockedNotice(tasks[0]!, titles));
}
