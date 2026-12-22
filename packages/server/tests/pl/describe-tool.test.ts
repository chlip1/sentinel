import { describe, expect, it } from 'vitest';

import { describeTool, registerDescriptions } from '../../src/activity/describe-tool';

describe('describeTool', () => {
  it('describes Claude Code tools', () => {
    expect(describeTool('Read', { file_path: '/a/b/server/index.ts' })).toBe('czyta server/index.ts');
    expect(describeTool('Bash', { command: 'npm run test -- --watch', description: 'Testy' })).toBe('Testy');
    expect(describeTool('Bash', { command: 'npm run test -- --watch' })).toBe('uruchamia npm run test');
    expect(describeTool('WebFetch', { url: 'https://example.com/a' })).toBe('czyta stronę example.com');
    expect(describeTool('WebFetch', { url: 'not a url' })).toBe('czyta stronę');
  });

  it('uses Sentinel and module labels for MCP tools', () => {
    expect(describeTool('mcp__sentinel__hud_show', { title: 'Plan' })).toBe('pokazuje na ekranie: Plan');
    registerDescriptions({ portfolio: 'sprawdza portfel', custom: (i, short) => `robi ${short(String(i.x), 3)}` });
    expect(describeTool('mcp__sentinel__portfolio')).toBe('sprawdza portfel');
    expect(describeTool('mcp__sentinel__custom', { x: 'abcdef' })).toBe('robi ab…');
    expect(describeTool('mcp__other__unknown_tool')).toBe('unknown_tool');
  });
});
