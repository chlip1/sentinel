import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { DEFAULT_LANGUAGE, isLanguage, language, LOCALES } from '@shared/locales';

import { cleanDays, isTimeZone, parseTime } from '../briefing/schedule';
import { PRIVATE, ROOT } from './paths';
import type { SentinelConfig, UserConfig } from './types';

type Json = Record<string, unknown>;

/** Neutral defaults; own agents, projects and modules belong in the private config.json or config.local.json. */
export const DEFAULTS = {
  language: DEFAULT_LANGUAGE,
  port: 7770,
  speechPort: 7771,
  home: ROOT,
  homeLabel: null,
  projects: {},
  agents: {},
  brain: {
    fast: { model: 'sonnet', effort: 'low' },
    deep: { model: 'opus', effort: 'high' },
  },
  chrome: { enabled: false },
  worker: { model: 'opus', effort: 'high' },
  maxParallel: 5,
  queue: { minFreeMemory: 10, maxLoadPerCore: 3, maxLimitPercent: 90 },
  pace: 0.92,
  maxSpokenChars: 260,
  speech: { fixes: [], say: [], whisperPrompt: '' },
  personaExtra: '',
  modules: null,
  ui: {},
  allowedOrigins: [],
  remote: { allowLogins: [] },
  push: { contact: 'mailto:sentinel@example.com' },
  terminal: { enabled: false, localHours: 12, idleMinutes: 5, maxMinutes: 60, keepMinutes: 30 },
  approvals: { waitMinutes: 15, actions: {} },
  pullRequests: {
    enabled: true,
    repos: [],
    poll: 5,
    reviewer: null,
    reviewers: { security: null, quality: null },
    autoReview: { enabled: true, maxParallel: 2, maxPerDay: 24, maxAgeDays: 14, drafts: false, lightModel: 'sonnet' },
    publish: { auto: false, repos: [] },
  },
  briefing: {
    enabled: true,
    time: '07:30',
    days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
    timeZone: null,
    catchUpHours: 5,
    aloud: true,
  },
};

const isObject = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);

/** Deep merge of plain objects; arrays and scalars from `b` replace those in `a`. */
export function merge(a: Json, b: unknown): Json {
  const out: Json = { ...a };
  if (!isObject(b)) return out;
  for (const [k, v] of Object.entries(b)) out[k] = isObject(v) && isObject(a[k]) ? merge(a[k], v) : v;
  return out;
}

/** Some Windows editors put it at the start of a file. */
const BYTE_ORDER_MARK = /^\uFEFF/;

function readJson(path: string): Json {
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, 'utf8').replace(BYTE_ORDER_MARK, '')) as Json;
  } catch (e) {
    throw new Error(`Cannot read ${path}: ${(e as Error).message}`, { cause: e });
  }
}

/** Expands `~` and `~/…` (or `~\…`) in paths from JSON files. */
export const expand = <T>(p: T): T =>
  typeof p === 'string' && (p === '~' || /^~[\\/]/.test(p)) ? (join(homedir(), p.slice(1)) as T) : p;

const lastSegment = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;

/** What depends on the language: its voices, and the name of a user the config does not name. */
function applyLanguage(config: SentinelConfig) {
  if (!isLanguage(config.language)) {
    console.warn(`Unknown language in the config: ${String(config.language)}, using ${DEFAULT_LANGUAGE}`);
    config.language = DEFAULT_LANGUAGE;
  }
  const { voices } = LOCALES[config.language].language;
  config.voice ??= voices[0]!;
  config.voices ??= [...voices];
  const user = config.user as Partial<UserConfig> | undefined;
  Object.defineProperty(config, 'user', { enumerable: true, get: () => ({ ...language.defaultUser, ...user }) });
}

/** A wrong time or zone in the briefing falls back to the default with a warning instead of stopping the server. */
function normalizeBriefing(config: SentinelConfig) {
  const b = { ...DEFAULTS.briefing, ...config.briefing };
  if (parseTime(b.time) === null) {
    console.warn(`Unknown briefing time in the config: ${String(b.time)}, using ${DEFAULTS.briefing.time}`);
    b.time = DEFAULTS.briefing.time;
  }
  if (b.timeZone !== null && !isTimeZone(b.timeZone)) {
    console.warn(`Unknown briefing time zone in the config: ${String(b.timeZone)}, using the system's`);
    b.timeZone = null;
  }
  b.days = cleanDays(b.days);
  b.catchUpHours =
    Number.isFinite(b.catchUpHours) && b.catchUpHours >= 0 ? b.catchUpHours : DEFAULTS.briefing.catchUpHours;
  config.briefing = b;
}

/** Fills derived values: expanded paths, projects for agents that name a `repo`, `focus` and `homeLabel`. */
export function normalize(raw: Json): SentinelConfig {
  const config = raw as unknown as SentinelConfig;
  applyLanguage(config);
  config.home = expand(config.home);
  for (const p of Object.values(config.projects)) p.path = expand(p.path);
  for (const [key, a] of Object.entries(config.agents)) {
    if (a.repo && !a.project) {
      const path = expand(a.repo);
      a.project = Object.entries(config.projects).find(([, p]) => p.path === path)?.[0] || key;
      config.projects[a.project] ||= { path, label: lastSegment(path) };
    }
    a.focus ??= a.instruction || '';
  }
  config.approvals = { ...config.approvals, actions: config.approvals?.actions ?? {} };
  for (const a of Object.values(config.approvals.actions)) if (a) a.dir = expand(a.dir);
  config.homeLabel ||= lastSegment(config.home);
  normalizeBriefing(config);
  return config;
}

/** Order: core defaults → private config.json → config.local.json (wins). */
export function loadConfig(root: string, privateDir: string | null): SentinelConfig {
  const fromPrivate = privateDir ? readJson(join(privateDir, 'config.json')) : {};
  return normalize(merge(merge(structuredClone(DEFAULTS), fromPrivate), readJson(join(root, 'config.local.json'))));
}

export const config = loadConfig(ROOT, PRIVATE);
