import type { Commit, ProjectEntry, ProjectInfo } from '@shared/protocol';

import type { SentinelConfig } from '../config';
import { git } from './git';

const CACHE_MS = 30_000;
const SEP = '\x1f';

/** The first agent working in the project. */
export const projectAgent = (config: SentinelConfig, id: string): string | null =>
  Object.entries(config.agents).find(([, a]) => a.project === id)?.[0] || null;

/** Projects for the window: order and choice from `ui.projects` (all by default). */
export function projectList(config: SentinelConfig): ProjectEntry[] {
  const ids = Array.isArray(config.ui?.projects)
    ? config.ui.projects.filter(id => config.projects[id])
    : Object.keys(config.projects);
  return ids.map(id => ({ id, label: config.projects[id]!.label || id, agent: projectAgent(config, id) }));
}

export function parseLog(log: string): Commit[] {
  return log
    ? log.split('\n').map(l => {
        const [hash = '', subject = '', when = ''] = l.split(SEP);
        return { hash, subject, when };
      })
    : [];
}

/** Branch, uncommitted changes and recent commits of a project, cached for 30 seconds. */
export class ProjectInfoCache {
  private readonly cache = new Map<string, { at: number; data: ProjectInfo }>();

  constructor(private readonly config: SentinelConfig) {}

  async get(id: string): Promise<ProjectInfo | null> {
    const proj = this.config.projects[id];
    if (!proj) return null;
    const hit = this.cache.get(id);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
    const [log, status, branch] = await Promise.all([
      git(proj.path, ['log', '-7', `--format=%h${SEP}%s${SEP}%ct`]),
      git(proj.path, ['status', '--porcelain']),
      git(proj.path, ['branch', '--show-current']),
    ]);
    const data: ProjectInfo = {
      id,
      label: proj.label ?? '',
      branch,
      dirty: status ? status.split('\n').filter(Boolean).length : 0,
      commits: parseLog(log),
      agent: projectAgent(this.config, id),
    };
    this.cache.set(id, { at: Date.now(), data });
    return data;
  }
}
