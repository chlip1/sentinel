import { language, serverText } from '@shared/locales';
import type {
  HudInput,
  ReminderRequest,
  TaskCancelRequest,
  TaskPlanRequest,
  TaskPriorityRequest,
  TaskStartRequest,
  TodoAddRequest,
  TodoDoneRequest,
} from '@shared/protocol';

import type { Services } from '../../app/services';
import { readNotes } from '../../conversation/notes';
import { dueTime } from '../../reminders/reminders';
import { agentPrefix, buildMeta } from '../../team/team';
import type { Route } from '../router';

/** The core HTTP API used by the MCP tools and the window. Module routes come after these, static files last. */
export function coreRoutes(s: Services): Route[] {
  return [
    {
      path: '/api/meta',
      handle: ({ send }) =>
        send(
          200,
          buildMeta(
            s.config,
            s.modules.flatMap(m => m.tools || []),
            s.approvals.names
          )
        ),
    },
    { path: '/api/notes', handle: async ({ send }) => send(200, await readNotes(s.config.home)) },
    {
      method: 'POST',
      path: '/api/hud',
      handle: async ({ send, body }) => {
        s.hud.show(await body<HudInput>());
        send(200, serverText.api.shown);
      },
    },
    {
      path: /^\/api\/project\/(\w+)$/,
      handle: async ({ send, params }) => {
        const info = await s.projects.get(params[0]!);
        return info ? send(200, info) : send(404, serverText.api.noProject);
      },
    },
    {
      method: 'POST',
      path: '/api/hud/clear',
      handle: ({ send }) => {
        s.hud.clear();
        send(200, serverText.api.cleared);
      },
    },
    { method: 'GET', path: '/api/reminders', handle: ({ send }) => send(200, s.reminders.pending()) },
    {
      method: 'POST',
      path: '/api/reminders',
      handle: async ({ send, body }) => {
        const b = await body<ReminderRequest>();
        const at = dueTime(b);
        if (at === null) return send(400, serverText.api.badReminderTime);
        s.reminders.add(b.text, at);
        send(200, serverText.api.reminderSet(new Date(at).toLocaleString(language.tag)));
      },
    },
    {
      method: 'DELETE',
      path: /^\/api\/reminders\/(\w+)$/,
      handle: ({ send, params }) => {
        const ok = s.reminders.remove(params[0]!);
        send(ok ? 200 : 404, ok ? serverText.api.reminderRemoved : serverText.api.noReminder);
      },
    },
    { method: 'GET', path: '/api/tasks', handle: ({ send }) => send(200, s.workers.list()) },
    {
      method: 'POST',
      path: '/api/tasks',
      handle: async ({ send, body }) => {
        const w = s.workers.start(await body<TaskStartRequest>());
        const who = agentPrefix(s.config, w.agent);
        if (w.status === 'running') return send(200, serverText.api.taskStarted(w.id, w.project));
        const why = s.workers.queue().lanes;
        const note = [...why.queued, ...why.waiting, ...why.blocked].find(i => i.id === w.id)?.note ?? w.status;
        s.hub.activity('task', `${who}${serverText.activity.taskQueued(w.title, note)}`);
        send(200, serverText.api.taskQueued(w.id, w.project, note));
      },
    },
    {
      method: 'POST',
      path: '/api/plans',
      handle: async ({ send, body }) => {
        const req = await body<TaskPlanRequest>();
        const { plan, ids } = s.workers.plan(req);
        const title = s.workers.get(Object.values(ids)[0]!)?.planTitle ?? plan;
        s.hub.activity('task', serverText.activity.planQueued(title, Object.keys(ids).length));
        const list = Object.entries(ids).map(([key, id]) => {
          const w = s.workers.get(id)!;
          return `${key} → ${id} (${w.status})`;
        });
        send(200, serverText.api.planQueued(plan, list.join(', ')));
      },
    },
    { method: 'GET', path: '/api/queue', handle: ({ send }) => send(200, s.workers.queue()) },
    {
      method: 'POST',
      path: /^\/api\/tasks\/(\w+)\/cancel$/,
      handle: async ({ send, body, params }) => {
        const id = params[0]!;
        const { withDependents } = await body<TaskCancelRequest>();
        const others = withDependents ? s.workers.dependents(id).length : 0;
        const w = s.workers.cancel(id, !!withDependents);
        return w ? send(200, serverText.api.taskCancelled(w.title, others)) : send(404, serverText.api.noTask);
      },
    },
    {
      method: 'POST',
      path: /^\/api\/tasks\/(\w+)\/priority$/,
      handle: async ({ send, body, params }) => {
        const w = s.workers.reprioritize(params[0]!, Number((await body<TaskPriorityRequest>()).priority));
        return w ? send(200, serverText.api.prioritySet(w.title, w.priority ?? 0)) : send(404, serverText.api.noTask);
      },
    },
    {
      method: 'POST',
      path: /^\/api\/tasks\/(\w+)\/retry$/,
      handle: ({ send, params }) => {
        const w = s.workers.retry(params[0]!);
        return w ? send(200, serverText.api.taskRetried(w.title)) : send(404, serverText.api.noTask);
      },
    },
    {
      path: /^\/api\/tasks\/(\w+)$/,
      handle: ({ send, params }) => {
        const w = s.workers.get(params[0]!);
        return w ? send(200, { ...w, log: w.log }) : send(404, serverText.api.noTask);
      },
    },
    {
      path: /^\/api\/tasks\/(\w+)\/stop$/,
      handle: ({ send, params }) => {
        const w = s.workers.stop(params[0]!);
        return w ? send(200, serverText.api.taskStopped(w.title)) : send(404, serverText.api.noTask);
      },
    },
    {
      method: 'GET',
      path: '/api/todos',
      handle: async ({ send, url }) => send(200, await s.todos.list(url.searchParams.get('all') === '1')),
    },
    {
      method: 'POST',
      path: '/api/todos',
      handle: async ({ send, body }) => send(200, await s.todos.add(await body<TodoAddRequest>())),
    },
    {
      path: /^\/api\/todos\/([\w-]+)\/done$/,
      handle: async ({ send, body, params }) => {
        const t = await s.todos.done(params[0]!, (await body<TodoDoneRequest>()).done !== false);
        return t ? send(200, t) : send(404, serverText.api.noTask);
      },
    },
    {
      method: 'DELETE',
      path: /^\/api\/todos\/([\w-]+)$/,
      handle: async ({ send, params }) => send((await s.todos.remove(params[0]!)) ? 200 : 404, 'ok'),
    },
  ];
}
