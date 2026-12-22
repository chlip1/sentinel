import { personaText } from '@shared/locales';

import type { AgentConfig, UserConfig } from '../config';
import { platform } from '../platform';

/** The system prompt of a background agent: who it is, its focus and the rules every agent gets. */
export function workerPrompt(spec: AgentConfig | null, user: UserConfig): string {
  const rules = personaText.workerRules(user);
  return spec ? personaText.worker(spec.name, spec.role.toLowerCase(), spec.focus, rules) : rules;
}

export const WORKER_DISALLOWED = [
  'Bash(git push:*)',
  'Bash(*--send*)',
  'Bash(npm run publish:*)',
  'Bash(tofu apply:*)',
  'Bash(terraform apply:*)',
];

/** Rules for the Bash tool, repeated for every other tool that runs shell commands on this system. */
export const forEveryShell = (rules: string[], tools = platform.shellTools): string[] =>
  tools.flatMap(tool => rules.map(rule => rule.replace(/^Bash\(/, `${tool}(`)));

/** What an agent that only reads gets: no shell, no edits, no web, no MCP servers. */
export const READ_ONLY_TOOLS = ['Read', 'Grep', 'Glob'];

/** Turned off once more by name for a read-only agent, in case `--tools` were ignored. */
export const WRITING_TOOLS = [
  'Bash',
  'PowerShell',
  'Edit',
  'Write',
  'NotebookEdit',
  'WebFetch',
  'WebSearch',
  'Agent',
  'Task',
];
