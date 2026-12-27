import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';
import { beforeAll, describe, expect, it } from 'vitest';

import { chromeArgs } from '../../src/brain/chrome';
import { chromeRefusal } from '../../src/brain/chrome-policy';
import type { SentinelConfig } from '../../src/config';

const limits = { ports: [7890, 7891], hosts: ['mac.example.ts.net'] };
const refused = (tool: string, input: Record<string, unknown> = {}) => chromeRefusal(tool, input, limits);

describe('what the brain may do in the browser', () => {
  it('is to look around', () => {
    for (const tool of ['tabs_context_mcp', 'tabs_create_mcp', 'read_page', 'get_page_text', 'find'])
      expect(refused(tool, { tabId: 1 }), tool).toBeNull();
    for (const action of ['screenshot', 'zoom', 'scroll', 'scroll_to', 'wait'])
      expect(refused('computer', { action }), action).toBeNull();
    for (const url of ['https://example.com/a?b=c:d', 'example.com/a:b', 'HTTP://example.com', 'back', 'forward'])
      expect(refused('navigate', { url }), url).toBeNull();
    expect(refused('navigate', { url: 'http://localhost:3000' })).toBeNull();
  });

  it('is not to press, type, upload, run scripts, or use a tool nobody has looked at', () => {
    for (const tool of [
      'javascript_tool',
      'browser_repl',
      'form_input',
      'file_upload',
      'shortcuts_execute',
      'made_later',
    ])
      expect(refused(tool), tool).toMatch(/read-only/);
    for (const action of [
      'left_click',
      'type',
      'key',
      'left_click_drag',
      'hover',
      'made_later',
      undefined,
      ['wait', 'x'],
    ])
      expect(refused('computer', { action }), String(action)).toMatch(/read-only/);
  });

  it("is not to open Sentinel's own window, however the address is written", () => {
    for (const url of [
      'http://127.0.0.1:7890',
      'http://127.0.0.1:07890/',
      'http://localhost:7890/?terminal',
      'http://LOCALHOST.:7890',
      'http://2130706433:7890',
      'http://0x7f.1:7890',
      'http://[::1]:7890',
      'http://[::ffff:127.0.0.1]:7890',
      'http://anything.example:7890',
      'http:\\\\127.0.0.1:7890',
      'http://127.0.0.1:78\t90',
      '//127.0.0.1:7890',
      'https://mac.example.ts.net',
      'mac.example.ts.net/?terminal',
      'https://mac%2Eexample.ts.net',
      'https://MAC.EXAMPLE.TS.NET.',
      'https://mac.example.ts.net:8443',
    ])
      expect(refused('navigate', { url }), url).not.toBeNull();
  });

  it('is not to open anything but a web page', () => {
    for (const url of [
      'javascript:alert(1)',
      'javascript:80/alert(1)',
      'java\nscript:80/alert(1)',
      ' javascript:80/x',
      'data:text/html,x',
      'file:///etc/hosts',
      'chrome://settings',
      'view-source:https://example.com',
      'https://name:secret@example.com',
      '',
      undefined,
      5,
    ])
      expect(refused('navigate', { url }), String(url)).not.toBeNull();
  });

  it('is the same inside a batch', () => {
    const look = { name: 'computer', input: { action: 'screenshot', tabId: 1 } };
    const batch = (...actions: unknown[]) => refused('browser_batch', { actions });
    expect(batch(look, { name: 'navigate', input: { url: 'example.com' } })).toBeNull();
    expect(batch(look, { name: 'computer', input: { action: 'left_click' } })).toMatch(/read-only/);
    expect(batch({ name: 'mcp__claude-in-chrome__javascript_tool', input: {} })).toMatch(/read-only/);
    expect(batch({ name: 'navigate', input: { url: 'http://localhost:7890' } })).toMatch(/own address/);
    expect(batch({ name: 'browser_batch', input: { actions: [look] } })).toMatch(/another one/);
    for (const actions of [[], undefined, 'x', [null], [{ input: {} }], [{ name: 'find', input: 'x' }]])
      expect(refused('browser_batch', { actions }), JSON.stringify(actions)).toMatch(/cannot be read/);
  });
});

describe.skipIf(process.platform === 'win32')('the hook, as Claude Code runs it', () => {
  const folder = mkdtempSync(join(tmpdir(), "sentinel guard's-"));
  const guard = join(folder, 'chrome-guard.mjs');
  const config = { port: 7890, speechPort: 7891, allowedOrigins: [] } as unknown as SentinelConfig;

  beforeAll(async () => {
    await build({
      entryPoints: [fileURLToPath(new URL('../../src/brain/chrome-guard.ts', import.meta.url))],
      ...{ outfile: guard, bundle: true, platform: 'node', format: 'esm' },
    });
  });

  function run(input: string, file = guard) {
    const settings = chromeArgs(config, file).flags.at(-1)!;
    const { command } = JSON.parse(settings).hooks.PreToolUse[0].hooks[0];
    return spawnSync('/bin/sh', ['-c', command], { input, encoding: 'utf8' });
  }
  const call = (tool: string, input: object) =>
    JSON.stringify({ tool_name: `mcp__claude-in-chrome__${tool}`, tool_input: input });

  it('lets reading through and refuses the rest with the reason', () => {
    expect(run(call('read_page', { tabId: 1 }))).toMatchObject({ status: 0, stdout: '', stderr: '' });
    const click = run(call('computer', { action: 'left_click', coordinate: [1, 2] }));
    expect(click.status).toBe(2);
    expect(click.stderr).toContain('read-only');
    expect(run(call('navigate', { url: 'http://127.0.0.1:07890' })).status).toBe(2);
  });

  it('refuses when anything is wrong: the call, the tool or the file itself', () => {
    for (const input of ['', '{', 'null', '{}', '{"tool_name":"Bash","tool_input":{}}'])
      expect(run(input).status, input).toBe(2);
    expect(run(call('read_page', {}), join(folder, 'missing.mjs')).status).toBe(2);
  });
});
