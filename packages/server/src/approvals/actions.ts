import { createHash } from 'node:crypto';
import { isAbsolute } from 'node:path';

import type { ApprovalContent } from '@shared/protocol';

import type { ApprovalActionConfig, ApprovalsConfig } from '../config';

/** Stands in the commands for the file the plan is saved to. */
export const PLAN = '{plan}';

export interface Action {
  key: string;
  name: string;
  dir: string;
  /** Runs only on this branch with nothing uncommitted. */
  branch: string | null;
  prepare: string[][];
  run: string[][];
  /** Files in `dir` that must not change between the plan and the end of the check after the consent. */
  pinned: string[];
  /** Written to `{plan}` before anything runs and shown as it is: what a fixed template of the core sends. */
  content: ApprovalContent | null;
  /** `false`: `dir` is only where the commands start, so the state of a repository around it means nothing. */
  inRepo: boolean;
  /** What tells the owner a set of commands is new; by default all of the above but the content. */
  definition?: string;
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '' && !/\p{C}/u.test(v);

const isCommand = (v: unknown): v is string[] =>
  Array.isArray(v) && isText(v[0]) && v.every(a => a === '' || isText(a));

const isCommands = (v: unknown): v is string[][] => Array.isArray(v) && v.every(isCommand);

export const usesPlan = (commands: string[][]) => commands.some(c => c.some(a => a.includes(PLAN)));

function readAction(key: string, raw: Partial<ApprovalActionConfig> | null): Action {
  const { name, dir, branch = null, prepare = [], run, pinned = [] } = raw ?? {};
  if (!/^[a-z][\w-]*$/i.test(key)) throw new Error('the key takes letters, digits, - and _');
  if (!isText(name)) throw new Error('no name');
  if (!isText(dir) || !isAbsolute(dir)) throw new Error('dir has to be a full path');
  if (branch !== null && !isText(branch)) throw new Error('branch has to be a name');
  if (!isCommands(prepare) || !isCommands(run)) throw new Error('a command is a list: ["program", "argument"]');
  if (!run.length) throw new Error('run has no commands');
  if (!Array.isArray(pinned) || !pinned.every(isText)) throw new Error('pinned has to be a list of files');
  if (usesPlan(run) && !usesPlan(prepare)) throw new Error(`run uses ${PLAN}, but nothing in prepare makes it`);
  return structuredClone({ key, name, dir, branch, prepare, run, pinned, content: null, inRepo: true });
}

/** The actions from the configuration. A wrong one is left out and named in the log. */
export function readActions(config: Partial<ApprovalsConfig>, report: (problem: string) => void): Map<string, Action> {
  const actions = new Map<string, Action>();
  for (const [key, raw] of Object.entries(config.actions ?? {})) {
    try {
      actions.set(key, readAction(key, raw));
    } catch (e) {
      report(`approvals.actions.${key}: ${(e as Error).message}`);
    }
  }
  return actions;
}

export const withPlan = (command: string[], file: string): string[] => command.map(a => a.replaceAll(PLAN, file));

/** The command as somebody would type it, so an argument with a space cannot pass for two. */
export const shown = (command: string[]): string =>
  command.map(a => (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replaceAll("'", "'\\''")}'`)).join(' ');

export const digestOf = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex');
