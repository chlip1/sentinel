import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { platformFor } from '../../src/platform';
import { findClaude } from '../../src/platform/find-claude';

const { spawn, spawnSync } = vi.hoisted(() => ({ spawn: vi.fn(), spawnSync: vi.fn() }));
vi.mock('node:child_process', () => ({ spawn, spawnSync }));

beforeEach(() => {
  spawn.mockReset().mockImplementation(() => new EventEmitter());
  spawnSync.mockReset().mockReturnValue({ status: 0 });
});

const child = (exitCode: number | null = null) => ({ pid: 42, exitCode, kill: vi.fn() });

describe('macOS', () => {
  const mac = platformFor('darwin');

  it('notifies through AppleScript, with quotes escaped', () => {
    mac.notify('Sentinel · "x"', "it's done");
    expect(spawn).toHaveBeenCalledWith(
      'osascript',
      ['-e', 'display notification "it’s done" with title "Sentinel · \\"x\\"" sound name "Glass"'],
      { stdio: 'ignore' }
    );
  });

  it('runs speech from the virtual environment and Claude Code from the PATH', () => {
    expect(mac.python('/s')).toBe(join('/s', '.venv', 'bin', 'python'));
    expect(mac.claude()).toEqual({ file: 'claude', args: [] });
    expect(mac.shellTools).toEqual(['Bash']);
    expect(mac.shortCommandLine).toBe(false);
  });

  it('ends a process with SIGTERM', () => {
    const proc = child();
    mac.stop(proc as any);
    expect(proc.kill).toHaveBeenCalledWith('SIGTERM');
    expect(spawnSync).not.toHaveBeenCalled();
  });
});

describe('Windows', () => {
  const win = platformFor('win32');

  it('hands the text of a notification over as data, not as a part of the command', () => {
    win.notify('Sentinel "$(x)"', "it's `done`\n; rm");
    const [file, args, options] = spawn.mock.calls[0]!;
    expect(file).toMatch(/powershell\.exe$/);
    expect(args.join(' ')).not.toMatch(/done|\$\(x\)/);
    expect(args.at(-1)).not.toContain('"');
    expect(options.env).toMatchObject({
      SENTINEL_NOTICE_TITLE: 'Sentinel "$(x)"',
      SENTINEL_NOTICE_TEXT: "it's `done` ; rm",
    });
    expect(options.windowsHide).toBe(true);
  });

  it('logs a notification that could not be shown', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    for (const [event, value, lines] of [
      ['exit', 0, 0],
      ['exit', 1, 1],
      ['error', new Error('ENOENT'), 2],
    ] as const) {
      const proc = new EventEmitter();
      spawn.mockReturnValue(proc);
      win.notify('Title', 'text');
      proc.emit(event, value);
      expect(log).toHaveBeenCalledTimes(lines);
    }
    expect(log).toHaveBeenLastCalledWith('[notification] Title: text');
    log.mockRestore();
  });

  it('ends a process with everything it started, and only while it runs', () => {
    win.stop(child(0) as any);
    expect(spawnSync).not.toHaveBeenCalled();
    const proc = child();
    win.stop(proc as any);
    expect(spawnSync.mock.calls[0]![1]).toEqual(['/PID', '42', '/T', '/F']);
    expect(proc.kill).not.toHaveBeenCalled();
    spawnSync.mockReturnValue({ status: 1 });
    win.stop(proc as any);
    expect(proc.kill).toHaveBeenCalled();
  });

  it('runs speech from the virtual environment', () => {
    expect(win.python('C:')).toBe(join('C:', '.venv', 'Scripts', 'python.exe'));
  });
});

describe('findClaude', () => {
  const folder = (files: Record<string, string>) => {
    const dir = mkdtempSync(join(tmpdir(), 'sentinel-claude-'));
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
    return dir;
  };
  const shim = (target: string) =>
    `@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\nSETLOCAL\r\nCALL :find_dp0\r\n${target} %*\r\n`;

  it('takes the first installation on the PATH', () => {
    const [empty, exe, npm] = [
      folder({}),
      folder({ 'claude.exe': '' }),
      folder({ 'claude.cmd': shim('"%dp0%\\x.exe"') }),
    ];
    expect(findClaude([empty, exe, npm].join(delimiter))).toEqual({ file: join(exe, 'claude.exe'), args: [] });
    expect(findClaude([empty, npm, exe].join(delimiter))).toEqual({ file: join(npm, 'x.exe'), args: [] });
    expect(findClaude(empty)).toEqual({ file: 'claude', args: [] });
  });

  it('looks behind the shim of npm, which only a shell can start', () => {
    const modules = 'node_modules\\@anthropic-ai\\claude-code';
    const current = folder({ claude: '#!/bin/sh\n', 'claude.cmd': shim(`"%dp0%\\${modules}\\bin\\claude.exe"  `) });
    const at = (dir: string, ...path: string[]) => join(dir, 'node_modules', '@anthropic-ai', 'claude-code', ...path);
    expect(findClaude(current)).toEqual({ file: at(current, 'bin', 'claude.exe'), args: [] });
    const old = folder({
      'claude.cmd': shim(`IF EXIST "%dp0%\\node.exe" (\r\n)\r\n"%_prog%"  "%dp0%\\${modules}\\cli.js"`),
    });
    expect(findClaude(old)).toEqual({ file: process.execPath, args: [at(old, 'cli.js')] });
  });

  it('runs a stand-in written for Node', () => {
    const dir = folder({ claude: '#!/usr/bin/env node\n' });
    mkdirSync(join(dir, 'other'));
    expect(findClaude(dir)).toEqual({ file: process.execPath, args: [join(dir, 'claude')] });
  });
});

it('logs notifications on a system without an adapter', () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  platformFor('linux').notify('Title', 'text');
  expect(spawn).not.toHaveBeenCalled();
  expect(log).toHaveBeenCalledWith('[notification] Title: text');
  log.mockRestore();
});
