import { serverText } from '@shared/locales';

import { short } from '../util/text';

export type ToolInput = Record<string, unknown>;
type Shorten = (s: string, n?: number) => string;

/** A label for the work log: fixed text or built from the tool input. */
export type ToolLabel = string | ((input: ToolInput, short: Shorten) => string);

const str = (v: unknown) => (typeof v === 'string' ? v : '');

const coreLabels = (text: typeof serverText.tools): Record<string, ToolLabel> => ({
  hud_show: i => text.hudShow(short(str(i.title), 50)),
  hud_clear: text.hudClear,
  task_start: i => text.taskStart(short(str(i.title), 50)),
  task_list: text.taskList,
  task_result: text.taskResult,
  task_stop: text.taskStop,
  task_plan: i => text.taskPlan(short(str(i.title), 50)),
  task_queue: text.taskQueue,
  task_cancel: text.taskCancel,
  task_reprioritize: text.taskReprioritize,
  task_retry: text.taskRetry,
  todo_add: i => text.todoAdd(short(str(i.text), 50)),
  todo_list: text.todoList,
  todo_done: text.todoDone,
  todo_remove: text.todoRemove,
  reminder_set: i => text.reminderSet(short(str(i.text), 50)),
  reminder_list: text.reminderList,
  reminder_cancel: text.reminderCancel,
  approval_request: i => text.approvalRequest(short(str(i.action), 50)),
  approval_status: text.approvalStatus,
});

const CHROME = 'mcp__claude-in-chrome__';

const moduleLabels: Record<string, ToolLabel> = {};

/** Labels for module tools: `{ name: "text" | (input, short) => "text" }`. */
export function registerDescriptions(map: Record<string, ToolLabel> = {}): void {
  Object.assign(moduleLabels, map);
}

const base = (f: string) => f.split(/[\\/]/).slice(-2).join('/');

function describeChrome(tool: string, input: ToolInput, text: typeof serverText.tools): string {
  const url = str(input.url);
  if (tool !== 'navigate' || !url.includes('.')) return text.browser(tool);
  try {
    return text.browserOpen(new URL(/^[a-z]+:\/\//i.test(url) ? url : `https://${url}`).host);
  } catch {
    return text.browser(tool);
  }
}

/** What a tool call looks like in the work log, e.g. "reads server/index.ts", in the user's language. */
export function describeTool(name: string, input: ToolInput = {}): string {
  const text = serverText.tools;
  if (name.startsWith(CHROME)) return describeChrome(name.slice(CHROME.length), input, text);
  const file = str(input.file_path || input.path || input.notebook_path);
  switch (name) {
    case 'Read':
      return text.read(base(file));
    case 'Edit':
    case 'MultiEdit':
      return text.edit(base(file));
    case 'Write':
      return text.write(base(file));
    case 'Grep':
      return text.grep(short(str(input.pattern), 40));
    case 'Glob':
      return text.glob(short(str(input.pattern), 40));
    case 'Bash':
    case 'PowerShell':
      return input.description
        ? short(str(input.description), 90)
        : text.bash(short(str(input.command).split(/\s+/).slice(0, 3).join(' '), 50));
    case 'WebSearch':
      return text.webSearch(short(str(input.query), 70));
    case 'WebFetch':
      try {
        return text.webFetch(new URL(str(input.url)).host);
      } catch {
        return text.webFetchUnknown;
      }
    case 'Agent':
    case 'Task':
      return text.delegate(short(str(input.description), 60));
    case 'TodoWrite':
      return text.plan;
    default: {
      const k = name.replace(/^mcp__\w+?__/, '');
      const d = moduleLabels[k] ?? coreLabels(text)[k];
      return typeof d === 'function' ? d(input, short) : d || k;
    }
  }
}
