import { EventEmitter } from 'node:events';

import { describe, expect, it } from 'vitest';

import { installProcessGuards } from '../../src/app/process-guards';
import { cleanSettings, MAX_TEXT, parseClientMessage } from '../../src/ws/validate';
import { MALFORMED } from './malformed';

const parse = (msg: unknown) => parseClientMessage(typeof msg === 'string' ? msg : JSON.stringify(msg));

describe('parseClientMessage', () => {
  it('passes well-formed core messages on', () => {
    for (const msg of [
      { type: 'say', text: 'Hej' },
      { type: 'say', text: '' },
      { type: 'image', mime: 'image/png', data: 'x'.repeat(MAX_TEXT * 3) },
      { type: 'audioMeta', via: 'vad' },
      { type: 'history' },
      { type: 'taskStart', agent: 'coder', prompt: 'Fix it', title: 'Fix' },
      { type: 'taskStart', prompt: 'Fix it' },
      { type: 'taskStop', id: 'abc' },
      { type: 'taskQueue', op: 'cancel', id: 'abc' },
      { type: 'taskQueue', op: 'move', id: 'abc', before: null },
      { type: 'taskQueue', op: 'move', id: 'abc', before: 'def' },
      { type: 'taskQueue', op: 'retry', id: 'abc' },
      { type: 'mode', mode: 'deep' },
      { type: 'audioOut', on: false },
      { type: 'todo', op: 'add', text: 'Call' },
      { type: 'todo', op: 'done', id: 'a', done: false },
      { type: 'todo', op: 'remove', id: 'a' },
      { type: 'refresh' },
    ])
      expect(parse(msg), JSON.stringify(msg).slice(0, 80)).toEqual({ ok: true, msg });
  });

  it('drops malformed and hostile messages with a reason', () => {
    for (const msg of [
      ...MALFORMED,
      { type: 'taskQueue', op: 'delete', id: 'abc' },
      { type: 'taskQueue', op: 'move', id: 'abc' },
      { type: 'taskQueue', op: 'cancel' },
    ]) {
      const r = parse(msg);
      expect(r.ok, JSON.stringify(msg)?.slice(0, 80)).toBe(false);
      if (!r.ok) expect(r.reason).toBeTruthy();
    }
  });

  it('hands other types to the modules unchanged', () => {
    expect(parse({ type: 'habit', op: 'check', id: 'x', done: true })).toEqual({
      ok: true,
      msg: { type: 'habit', op: 'check', id: 'x', done: true },
    });
    expect(parse('{"type":"constructor"}')).toEqual({ ok: true, msg: { type: 'constructor' } });
  });

  it('shortens a client log line', () => {
    const r = parse({ type: 'clientLog', text: 'x'.repeat(5000), extra: 1 });
    expect(r.ok && r.msg).toEqual({ type: 'clientLog', text: 'x'.repeat(2000) });
  });
});

describe('cleanSettings', () => {
  it('keeps only the settings a window may change, with their types', () => {
    const r = parse({
      type: 'settings',
      settings: { speak: false, voice: 'pl_PL-gosia-medium', pace: 1.1, language: 'en', wake: 'yes', theme: 'x' },
    });
    expect(r.ok && r.msg).toEqual({
      type: 'settings',
      settings: { speak: false, voice: 'pl_PL-gosia-medium', pace: 1.1, language: 'en' },
    });
    expect(cleanSettings({ pace: Infinity, alerts: 1, briefing: true })).toEqual({ briefing: true });
    expect(cleanSettings({ maxParallel: 4 })).toEqual({ maxParallel: 4 });
    for (const maxParallel of [0, 11, 2.5, '3']) expect(cleanSettings({ maxParallel })).toEqual({});
  });

  it('takes the briefing time as HH:MM and the days as known weekdays', () => {
    expect(cleanSettings({ briefingTime: '06:45', briefingDays: ['mon', 'fri'], briefingAloud: false })).toEqual({
      briefingTime: '06:45',
      briefingDays: ['mon', 'fri'],
      briefingAloud: false,
    });
    expect(cleanSettings({ briefingTime: '6:45', briefingDays: ['mon', 'someday'] })).toEqual({});
    expect(cleanSettings({ briefingTime: '25:00', briefingDays: 'mon', briefingAloud: 'yes' })).toEqual({});
    expect(cleanSettings({ briefingDays: Array(8).fill('mon') })).toEqual({});
    expect(cleanSettings({ briefingDays: [] })).toEqual({ briefingDays: [] });
  });

  it('lets a window say it woke up, with nothing else', () => {
    const r = parse({ type: 'briefingSeen', extra: 'x' });
    expect(r.ok && r.msg).toEqual({ type: 'briefingSeen' });
  });

  it('never lets __proto__ or constructor through', () => {
    const r = parseClientMessage('{"type":"settings","settings":{"__proto__":{"speak":true},"constructor":1}}');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const settings = r.msg.settings as object;
    expect(Object.getPrototypeOf(settings)).toBe(Object.prototype);
    expect(Object.keys(settings)).toEqual([]);
    expect(({} as Record<string, unknown>).speak).toBeUndefined();
  });
});

describe('installProcessGuards', () => {
  it('logs an unhandled rejection and an uncaught exception', () => {
    const proc = new EventEmitter();
    const logged: string[] = [];
    installProcessGuards(proc, text => logged.push(text));
    proc.emit('unhandledRejection', new TypeError("Cannot read properties of undefined (reading 'trim')"));
    proc.emit('unhandledRejection', 'plain reason');
    proc.emit('uncaughtExceptionMonitor', new Error('boom'), 'uncaughtException');
    expect(logged).toHaveLength(3);
    expect(logged[0]).toMatch(/\[process\] unhandled rejection: TypeError: Cannot read properties of undefined/);
    expect(logged[1]).toMatch(/unhandled rejection: plain reason$/);
    expect(logged[2]).toMatch(/\[process\] uncaughtException, the server stops: Error: boom/);
  });
});
