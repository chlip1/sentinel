import { describe, expect, it } from 'vitest';

import type { SentinelConfig } from '../../src/config';
import { parseLog, projectList } from '../../src/projects/projects';

const config = {
  projects: { a: { path: '/a', label: 'Alpha' }, b: { path: '/b' } },
  agents: { coder: { project: 'b' } },
  ui: {},
} as unknown as SentinelConfig;

describe('projectList', () => {
  it('lists every project with its first agent, or the ui.projects choice in order', () => {
    expect(projectList(config)).toEqual([
      { id: 'a', label: 'Alpha', agent: null },
      { id: 'b', label: 'b', agent: 'coder' },
    ]);
    expect(projectList({ ...config, ui: { projects: ['b', 'missing'] } }).map(p => p.id)).toEqual(['b']);
  });
});

describe('parseLog', () => {
  it('splits git log lines into commits', () => {
    expect(parseLog('abc\x1fFix it\x1f1700000000\ndef\x1fAdd\x1f1690000000')).toEqual([
      { hash: 'abc', subject: 'Fix it', when: '1700000000' },
      { hash: 'def', subject: 'Add', when: '1690000000' },
    ]);
    expect(parseLog('')).toEqual([]);
  });
});
