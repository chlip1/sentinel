import { MAX_PARALLEL, WEEKDAYS } from '@shared/protocol';
import type { CoreClientMessage, Settings } from '@shared/protocol';

import { isWeekday, parseTime } from '../briefing/schedule';
import type { ModuleMessage } from '../modules/types';

export type Parsed = { ok: true; msg: ModuleMessage } | { ok: false; reason: string };

/** Longest text a window sends in one message (a typed question, a log line, a task prompt). */
export const MAX_TEXT = 100_000;
const MAX_LOG = 2000;

type Shape = Record<string, (v: unknown) => boolean>;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown) => typeof v === 'string' && v.length <= MAX_TEXT;
const optional = (check: (v: unknown) => boolean) => (v: unknown) => v === undefined || check(v);
const oneOf =
  (...values: string[]) =>
  (v: unknown) =>
    typeof v === 'string' && values.includes(v);
const id = (v: unknown) => typeof v === 'string' && v.length > 0 && v.length <= 200;

/** The fields each core message needs; a message without them is dropped before its handler runs. */
const SHAPES: { [K in CoreClientMessage['type']]: Shape } = {
  say: { text },
  image: { mime: id, data: (v: unknown) => typeof v === 'string' },
  audioMeta: { via: oneOf('ptt', 'vad', 'text') },
  history: {},
  taskStart: { agent: optional(text), prompt: text, title: optional(text) },
  taskStop: { id },
  taskQueue: { op: oneOf('cancel', 'bump', 'move', 'retry', 'force'), id },
  clientLog: { text: (v: unknown) => typeof v === 'string' },
  stopSpeech: {},
  warm: {},
  interrupt: {},
  mode: { mode: (v: unknown) => typeof v === 'string' },
  newSession: {},
  settings: { settings: isObject },
  audioOut: {},
  todo: { op: oneOf('add', 'done', 'remove') },
  refresh: {},
  briefingSeen: {},
};

const QUEUE: Record<string, Shape> = {
  move: { before: v => v === null || id(v) },
};

const TODO: Record<string, Shape> = {
  add: { text },
  done: { id, done: optional(v => typeof v === 'boolean') },
  remove: { id },
};

/** The settings a window may change, with their types; anything else in the message is dropped. */
const SETTINGS: Record<string, (v: unknown) => boolean> = {
  language: v => typeof v === 'string',
  voice: v => typeof v === 'string' && v.length <= 200,
  speak: v => typeof v === 'boolean',
  pace: v => typeof v === 'number' && Number.isFinite(v) && v >= 0.3 && v <= 3,
  briefing: v => typeof v === 'boolean',
  briefingTime: v => parseTime(v) !== null,
  briefingDays: v => Array.isArray(v) && v.length <= WEEKDAYS.length && v.every(isWeekday),
  briefingAloud: v => typeof v === 'boolean',
  alerts: v => typeof v === 'boolean',
  wake: v => typeof v === 'boolean',
  maxParallel: v => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= MAX_PARALLEL,
};

const mismatch = (msg: Record<string, unknown>, shape: Shape): string | null => {
  for (const [key, check] of Object.entries(shape)) if (!check(msg[key])) return `bad ${key}`;
  return null;
};

/** Only the known settings with the right type, in a fresh object (so `__proto__` and the like never get through). */
export function cleanSettings(settings: Record<string, unknown>): Partial<Settings> {
  const out: Record<string, unknown> = {};
  for (const [key, check] of Object.entries(SETTINGS))
    if (Object.hasOwn(settings, key) && check(settings[key])) out[key] = settings[key];
  return out as Partial<Settings>;
}

const isCore = (type: string): type is CoreClientMessage['type'] => Object.hasOwn(SHAPES, type);

/**
 * A text frame from a window as a message, or the reason it is dropped: not JSON, not an object, no `type`, or a
 * core message without the fields its handler needs. Messages of other types go to the modules as they are.
 */
export function parseClientMessage(raw: string): Parsed {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'not JSON' };
  }
  if (!isObject(data)) return { ok: false, reason: 'not an object' };
  const msg = data;
  const { type } = msg;
  if (typeof type !== 'string' || !type) return { ok: false, reason: 'no type' };
  if (!isCore(type)) return { ok: true, msg: msg as ModuleMessage };
  const wrong =
    mismatch(msg, SHAPES[type]) ??
    (type === 'todo' ? mismatch(msg, TODO[msg.op as string]!) : null) ??
    (type === 'taskQueue' && QUEUE[msg.op as string] ? mismatch(msg, QUEUE[msg.op as string]!) : null);
  if (wrong) return { ok: false, reason: `${type}: ${wrong}` };
  if (type === 'settings')
    return { ok: true, msg: { type, settings: cleanSettings(msg.settings as Record<string, unknown>) } };
  if (type === 'briefingSeen') return { ok: true, msg: { type } };
  if (type === 'clientLog') return { ok: true, msg: { type, text: (msg.text as string).slice(0, MAX_LOG) } };
  return { ok: true, msg: msg as ModuleMessage };
}
