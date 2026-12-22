import type { mcpText as Shape } from '../pl/mcp';

/** Descriptions of the core tools, read by the brain. */
export const mcpText: typeof Shape = {
  error: message => `Error: ${message}`,
  hudShow:
    "Shows a card in the middle of Sentinel's screen (whatever you do not say aloud). kind: 'markdown' (text, lists, tables in markdown), 'stats' (data: [{label, value, note?, tone?: 'up'|'down'|'warn'}]), 'chart' (data: {points: [{x, y}], unit?}).",
  hudClear: 'Closes the card in the middle of the screen.',
  taskStart: team =>
    `Gives a task to a specialised agent of the team (a separate Claude Code session in the background, in the agent's repo). The task goes into the queue and starts by itself when its time comes: after the tasks in after, not before notBefore, when there is a free place. Team: ${team || 'find the agents with task_list'}. The prompt must be complete (the agent does not know this conversation). project overrides the agent's repo; worktree=true isolates the changes in a separate git worktree. Plan several dependent tasks at once with task_plan.`,
  taskStartTitle: 'a short task name in English',
  taskAfter: 'ids of tasks that must first end with success',
  taskPriority: 'priority from -9 to 9, higher starts sooner; 0 by default',
  taskNotBefore: 'not before: an ISO time (local time), e.g. 2026-12-22T14:00',
  taskOnFailure: 'when a task in after fails: block (default, waits for a decision) or continue (starts anyway)',
  taskPlan:
    'Plans a WHOLE multi-step piece of work at once as a plan in the queue: a list of tasks with keys (key) and dependencies (after: keys of this plan or ids of existing tasks), e.g. A, then B and C side by side, and D after B and C: [{key:"A"}, {key:"B", after:["A"]}, {key:"C", after:["A"]}, {key:"D", after:["B","C"]}]. The plan is created whole or not at all (a wrong key, an unknown agent or a cycle rejects it). Tasks start by themselves when their time comes; after a failure the next ones wait (onFailure: block) or start anyway (continue). You are told when the whole plan has ended or something is blocked. Returns the task ids by key.',
  taskPlanTitle: 'a short name of the plan in English',
  taskPlanKey: 'a short key of the task in the plan, e.g. A or tests',
  taskQueue:
    'The task queue in lanes: working, queued (waits for a place, memory, the processor or the limit), waiting for other tasks or a time, blocked, done today; with the reason for waiting.',
  taskCancel:
    'Cancels a task: one that has not started will not, a working one is stopped. with_dependents=true also cancels the tasks that wait for it.',
  taskReprioritize: 'Changes the priority of a queued task (-9 to 9, higher starts sooner).',
  taskRetry: 'Runs a failed, stopped or interrupted task again; the tasks it blocked wait for it again.',
  taskList: 'Background tasks (status, last step) and other active Claude Code sessions on this Mac.',
  taskResult: 'The full result and log of a background task.',
  taskStop: 'Stops a background task (the same as task_cancel).',
  todoAdd: ({ name }) => `Adds an item to ${name}'s to-do list (visible on the screen).`,
  todoAddDue: 'due date, e.g. 2026-12-22',
  todoList: 'The to-do list.',
  todoDone: 'Marks an item as done (done=false undoes it).',
  todoRemove: 'Removes an item from the list.',
  reminderSet:
    'Sets a reminder: Sentinel says it aloud and shows a macOS notification. Give in_minutes or at (ISO, local time, e.g. 2026-12-22T09:00).',
  reminderList: 'Active reminders.',
  reminderCancel: 'Removes a reminder.',
  approvalRequest: actions =>
    `Asks the owner to approve an action from their configuration, e.g. a deployment: ${actions}. You give only the key of the action; the commands are fixed. Sentinel makes the plan at once and shows a window, and runs the rest only after Touch ID or Face ID. Use it only when the owner asks for this action in this conversation.`,
  approvalStatus: 'The state of the latest request for approval: commands, plan and the end of the output.',
};
