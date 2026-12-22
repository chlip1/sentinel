import type { AgentCard, Meta, MetaAgent, ToolSpec } from '@shared/protocol';

import type { SentinelConfig } from '../config';

/** The team as the window shows it. */
export const agentCards = (config: SentinelConfig): Record<string, AgentCard> =>
  Object.fromEntries(
    Object.entries(config.agents).map(([k, a]) => [
      k,
      { name: a.name, role: a.role, short: a.short || null, color: a.color, project: a.project },
    ])
  );

const metaAgents = (config: SentinelConfig): Record<string, MetaAgent> =>
  Object.fromEntries(
    Object.entries(config.agents).map(([k, a]) => [
      k,
      { name: a.name, role: a.role, short: a.short || null, project: a.project, worktree: !!a.worktree },
    ])
  );

/** GET /api/meta: team, projects and module tools for the MCP server. */
export const buildMeta = (config: SentinelConfig, tools: ToolSpec[], approvals: Meta['approvals'] = {}): Meta => ({
  user: config.user,
  agents: metaAgents(config),
  projects: Object.keys(config.projects),
  tools,
  approvals,
});

/** "Coder · " for an agent's task, "" otherwise. */
export const agentPrefix = (config: SentinelConfig, agent: string | null, sep = ' · '): string =>
  agent ? config.agents[agent]!.name + sep : '';
