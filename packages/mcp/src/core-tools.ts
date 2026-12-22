import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

import { mcpText } from '@shared/locales';
import { MAX_PLAN_TASKS, MAX_PRIORITY } from '@shared/protocol';
import type { Meta } from '@shared/protocol';

import { call } from './api';
import { wrap } from './result';

const enumOr = (values: string[]) => (values.length ? z.enum(values as [string, ...string[]]) : z.string());

/** The screen card, the team, the to-do list, reminders and asking for an approval. */
export function registerCoreTools(server: McpServer, meta: Meta): void {
  const projects = enumOr(meta.projects);

  server.registerTool(
    'hud_show',
    {
      description: mcpText.hudShow,
      inputSchema: {
        title: z.string(),
        kind: z.enum(['markdown', 'stats', 'chart']),
        markdown: z.string().optional(),
        data: z.any().optional(),
      },
    },
    wrap(a => call('POST', '/api/hud', a))
  );

  const agentKeys = Object.keys(meta.agents);
  if (agentKeys.length || meta.offline) {
    const team = Object.entries(meta.agents)
      .map(([k, a]) => `${k} (${a.short || a.role.toLowerCase()}, ${a.project}${a.worktree ? ', worktree' : ''})`)
      .join(', ');
    const queueFields = {
      priority: z.number().int().min(-MAX_PRIORITY).max(MAX_PRIORITY).optional().describe(mcpText.taskPriority),
      notBefore: z.string().optional().describe(mcpText.taskNotBefore),
      onFailure: z.enum(['block', 'continue']).optional().describe(mcpText.taskOnFailure),
    };
    const task = {
      agent: enumOr(agentKeys),
      project: projects.optional(),
      title: z.string().describe(mcpText.taskStartTitle),
      prompt: z.string(),
      worktree: z.boolean().optional(),
      model: z.enum(['opus', 'sonnet', 'fable']).optional(),
      ...queueFields,
    };
    server.registerTool(
      'task_start',
      {
        description: mcpText.taskStart(team),
        inputSchema: { ...task, after: z.array(z.string()).optional().describe(mcpText.taskAfter) },
      },
      wrap(a => call('POST', '/api/tasks', a))
    );
    server.registerTool(
      'task_plan',
      {
        description: mcpText.taskPlan,
        inputSchema: {
          title: z.string().describe(mcpText.taskPlanTitle),
          tasks: z
            .array(
              z.object({
                key: z.string().describe(mcpText.taskPlanKey),
                ...task,
                after: z.array(z.string()).optional().describe(mcpText.taskAfter),
              })
            )
            .min(1)
            .max(MAX_PLAN_TASKS),
        },
      },
      wrap(a => call('POST', '/api/plans', a))
    );
  }

  server.registerTool(
    'task_queue',
    { description: mcpText.taskQueue, inputSchema: {} },
    wrap(() => call('GET', '/api/queue'))
  );
  server.registerTool(
    'task_cancel',
    {
      description: mcpText.taskCancel,
      inputSchema: { id: z.string(), with_dependents: z.boolean().optional() },
    },
    wrap(a => call('POST', `/api/tasks/${a.id}/cancel`, { withDependents: !!a.with_dependents }))
  );
  server.registerTool(
    'task_reprioritize',
    {
      description: mcpText.taskReprioritize,
      inputSchema: { id: z.string(), priority: z.number().int().min(-MAX_PRIORITY).max(MAX_PRIORITY) },
    },
    wrap(a => call('POST', `/api/tasks/${a.id}/priority`, { priority: a.priority }))
  );
  server.registerTool(
    'task_retry',
    { description: mcpText.taskRetry, inputSchema: { id: z.string() } },
    wrap(a => call('POST', `/api/tasks/${a.id}/retry`))
  );

  server.registerTool(
    'task_list',
    {
      description: mcpText.taskList,
      inputSchema: {},
    },
    wrap(() => call('GET', '/api/tasks'))
  );
  server.registerTool(
    'task_result',
    { description: mcpText.taskResult, inputSchema: { id: z.string() } },
    wrap(a => call('GET', `/api/tasks/${a.id}`))
  );
  server.registerTool(
    'task_stop',
    { description: mcpText.taskStop, inputSchema: { id: z.string() } },
    wrap(a => call('POST', `/api/tasks/${a.id}/stop`))
  );

  server.registerTool(
    'todo_add',
    {
      description: mcpText.todoAdd(meta.user),
      inputSchema: {
        text: z.string(),
        project: z.string().optional(),
        due: z.string().optional().describe(mcpText.todoAddDue),
      },
    },
    wrap(a => call('POST', '/api/todos', a))
  );
  server.registerTool(
    'todo_list',
    { description: mcpText.todoList, inputSchema: { all: z.boolean().optional() } },
    wrap(a => call('GET', `/api/todos${a.all ? '?all=1' : ''}`))
  );
  server.registerTool(
    'todo_done',
    {
      description: mcpText.todoDone,
      inputSchema: { id: z.string(), done: z.boolean().optional() },
    },
    wrap(a => call('POST', `/api/todos/${a.id}/done`, { done: a.done ?? true }))
  );
  server.registerTool(
    'todo_remove',
    { description: mcpText.todoRemove, inputSchema: { id: z.string() } },
    wrap(a => call('DELETE', `/api/todos/${a.id}`))
  );

  server.registerTool(
    'reminder_set',
    {
      description: mcpText.reminderSet,
      inputSchema: { text: z.string(), in_minutes: z.number().optional(), at: z.string().optional() },
    },
    wrap(a => call('POST', '/api/reminders', a))
  );
  server.registerTool(
    'reminder_list',
    { description: mcpText.reminderList, inputSchema: {} },
    wrap(() => call('GET', '/api/reminders'))
  );
  server.registerTool(
    'reminder_cancel',
    { description: mcpText.reminderCancel, inputSchema: { id: z.string() } },
    wrap(a => call('DELETE', `/api/reminders/${a.id}`))
  );
  const actions = Object.entries(meta.approvals ?? {});
  if (actions.length) {
    const list = actions.map(([key, name]) => `${key} (${name})`).join(', ');
    server.registerTool(
      'approval_request',
      { description: mcpText.approvalRequest(list), inputSchema: { action: enumOr(actions.map(([key]) => key)) } },
      wrap(({ action }) => call('POST', '/api/approvals', { action }))
    );
    server.registerTool(
      'approval_status',
      { description: mcpText.approvalStatus, inputSchema: {} },
      wrap(() => call('GET', '/api/approvals'))
    );
  }
  server.registerTool(
    'hud_clear',
    { description: mcpText.hudClear, inputSchema: {} },
    wrap(() => call('POST', '/api/hud/clear'))
  );
}
