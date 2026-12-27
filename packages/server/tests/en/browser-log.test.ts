import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { setLanguage } from '@shared/locales';

import { BrowserLog } from '../../src/activity/browser-log';

beforeAll(() => setLanguage('en'));

let log: BrowserLog;
beforeEach(() => {
  log = new BrowserLog({ ports: [7770], hosts: [] });
});
const says = (tool: string, input: Record<string, unknown> = {}) =>
  log.describe(`mcp__claude-in-chrome__${tool}`, input);

describe('the browser in the work log', () => {
  it('names the action and the site of the tab', () => {
    expect(says('navigate', { url: 'https://example.com/a?token=secret', tabId: 1 })).toBe(
      'in the browser: navigate (example.com)'
    );
    expect(says('navigate', { url: 'http://localhost:3000/x', tabId: 2 })).toBe(
      'in the browser: navigate (localhost:3000)'
    );
    expect(says('computer', { action: 'screenshot', tabId: 1 })).toBe('in the browser: screenshot (example.com)');
    expect(says('get_page_text', { tabId: 2 })).toBe('in the browser: get_page_text (localhost:3000)');
    expect(says('tabs_context_mcp')).toBe('in the browser: tabs_context');
  });

  it('does not guess the site of a tab it has not seen, or after going back', () => {
    expect(says('read_page', { tabId: 9 })).toBe('in the browser: read_page (unknown site)');
    says('navigate', { url: 'example.com', tabId: 1 });
    expect(says('navigate', { url: 'back', tabId: 1 })).toBe('in the browser: back');
    expect(says('read_page', { tabId: 1 })).toBe('in the browser: read_page (unknown site)');
  });

  it('says what was refused, without what was to be typed, and keeps the site of the tab', () => {
    says('navigate', { url: 'example.com', tabId: 1 });
    const typed = says('computer', { action: 'type', text: 'my password', tabId: 1 });
    expect(typed).toBe('blocked in the browser: type (example.com)');
    expect(says('navigate', { url: 'http://localhost:7770', tabId: 1 })).toBe(
      'blocked in the browser: navigate (localhost:7770)'
    );
    expect(says('read_page', { tabId: 1 })).toBe('in the browser: read_page (example.com)');
  });

  it('lists the steps of a batch', () => {
    const shot = { name: 'computer', input: { action: 'screenshot', tabId: 1 } };
    const go = { name: 'navigate', input: { url: 'example.com', tabId: 1 } };
    expect(says('browser_batch', { actions: [go, shot] })).toBe(
      'in the browser: navigate (example.com), screenshot (example.com)'
    );
    expect(says('browser_batch', { actions: Array(10).fill(shot) })).toMatch(/, \+2$/);
    expect(says('browser_batch', { actions: [{ name: 'javascript_tool', input: { tabId: 1 } }] })).toBe(
      'blocked in the browser: javascript_tool (example.com)'
    );
  });

  it('leaves other tools to the rest of the log', () => {
    expect(log.describe('Read', {})).toBeNull();
  });
});
