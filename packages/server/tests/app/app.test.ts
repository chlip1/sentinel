import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';

import { LOCALES, serverText } from '@shared/locales';
import type { HelloMessage, ServerMessage } from '@shared/protocol';

import fixture from '../../../../e2e/fixtures/locales/pl.json';
import { createReceiver } from '../../../../e2e/fixtures/push-receiver.mjs';
import { createApp } from '../../src/app/create-app';
import type { App } from '../../src/app/create-app';
import { loadConfig } from '../../src/config/config';
import type { PushRequest } from '../../src/push/deliver';
import { MALFORMED } from '../ws/malformed';

const FAKE_BIN = fileURLToPath(new URL('../../../../e2e/fixtures/bin', import.meta.url));

const PHONE = 'mac.tail1234.ts.net';

const freePort = () =>
  new Promise<number>(resolve => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
  });

let app: App;
let base: string;
let port: number;
let data: string;
const pushed: PushRequest[] = [];

/** A window connected over WebSocket that records every message. */
async function connectWindow() {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`, { headers: { origin: base } });
  const messages: ServerMessage[] = [];
  ws.on('message', (data, binary) => {
    if (!binary) messages.push(JSON.parse(data.toString()) as ServerMessage);
  });
  await new Promise(resolve => ws.once('open', resolve));
  const waitFor = async <T extends ServerMessage['type']>(
    type: T,
    pred: (m: Extract<ServerMessage, { type: T }>) => boolean = () => true
  ) => {
    for (let i = 0; i < 100; i++) {
      const hit = messages.find(m => m.type === type && pred(m as Extract<ServerMessage, { type: T }>));
      if (hit) return hit as Extract<ServerMessage, { type: T }>;
      await new Promise(r => setTimeout(r, 50));
    }
    throw new Error(`no ${type} message`);
  };
  return {
    ws,
    messages,
    waitFor,
    send: (msg: unknown) => ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg)),
  };
}

const api = (path: string, init?: RequestInit) => fetch(base + path, init);
/** The response body as JSON, loosely typed for assertions. */
const json = async (r: Response | Promise<Response>): Promise<any> => (await r).json();
const post = (path: string, body: unknown) =>
  api(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

beforeAll(async () => {
  process.env.PATH = `${FAKE_BIN}${delimiter}${process.env.PATH}`;
  const root = mkdtempSync(join(tmpdir(), 'sentinel-app-'));
  const priv = join(root, 'private');
  const web = join(root, 'web');
  const repo = join(root, 'repo');
  for (const d of [join(priv, 'modules'), web, repo, join(root, 'home', 'notes')]) mkdirSync(d, { recursive: true });
  writeFileSync(join(web, 'index.html'), '<!doctype html><title>Sentinel</title>');
  writeFileSync(join(web, 'build.txt'), 'abc123\n');
  writeFileSync(join(web, 'manifest.webmanifest'), '{}');
  mkdirSync(join(web, 'locales', 'en'), { recursive: true });
  writeFileSync(join(web, 'locales', 'en', 'index.html'), '<!doctype html><html lang="en">');
  writeFileSync(join(root, 'home', 'notes', 'a.md'), '# A note\n\ntext');
  writeFileSync(
    join(priv, 'modules', 'test.mjs'),
    `export default ctx => ({
      name: 'test',
      tools: [{ name: 'echo', description: 'Echo', method: 'GET', path: '/api/echo', input: { text: 'string' } }],
      hello: () => ({ player: undefined }),
      briefingSummary: () => ({ title: 'Test module', lines: ['Balance $1,200', 'Client Acme'] }),
      onMessage(msg) { if (msg.type !== 'ping') return false; ctx.broadcast({ type: 'pong' }); return true; },
      routes(req, res, { url, path, send }) { if (path !== '/api/echo') return false; send(200, url.searchParams.get('text')); return true; },
    });`
  );
  port = await freePort();
  base = `http://127.0.0.1:${port}`;
  writeFileSync(
    join(root, 'config.local.json'),
    JSON.stringify({
      port,
      speechPort: await freePort(),
      home: join(root, 'home'),
      allowedOrigins: [`https://${PHONE}`],
      remote: { allowLogins: ['me@example.com'] },
      projects: { app: { path: repo, label: 'App' } },
      agents: { coder: { name: 'Coder', role: 'Engineer', color: '#7fdcff', project: 'app' } },
      pullRequests: { enabled: false },
      queue: { minFreeMemory: 0, maxLoadPerCore: 0, maxLimitPercent: 0 },
      briefing: { timeZone: 'Europe/Warsaw' },
    })
  );
  const config = loadConfig(root, priv);
  data = join(root, 'data');
  mkdirSync(data);
  app = await createApp(
    config,
    {
      root,
      dataDir: data,
      privateDir: priv,
      webDir: web,
      mcpEntry: join(root, 'mcp.js'),
      chromeGuard: join(root, 'guard.js'),
    },
    async request => {
      pushed.push(request);
      return 201;
    }
  );
  await app.listen();
});

afterAll(() => {
  for (const t of app.services.workers.list().own) if (t.status === 'running') app.services.workers.cancel(t.id);
  app.shutdown();
  app.server.close();
});

describe('HTTP API', () => {
  it('describes the team and module tools for the MCP server', async () => {
    const meta = await json(api('/api/meta'));
    expect(meta.agents.coder).toEqual({
      name: 'Coder',
      role: 'Engineer',
      short: null,
      project: 'app',
      worktree: false,
    });
    expect(meta.tools.map((t: { name: string }) => t.name)).toEqual(['echo']);
  });

  it('keeps a to-do list', async () => {
    const t = await json(post('/api/todos', { text: 'Call back', due: '2026-12-22' }));
    expect(t).toMatchObject({ text: 'Call back', due: '2026-12-22', done: false });
    expect((await json(post(`/api/todos/${t.id}/done`, {}))).done).toBe(true);
    expect((await api(`/api/todos/${t.id}`, { method: 'DELETE' })).status).toBe(200);
    expect((await api(`/api/todos/${t.id}`, { method: 'DELETE' })).status).toBe(404);
  });

  it('validates reminders', async () => {
    expect((await post('/api/reminders', { text: 'x', at: 'someday' })).status).toBe(400);
    const ok = await post('/api/reminders', { text: 'Meeting', in_minutes: 30 });
    const [reminder] = await json(api('/api/reminders'));
    expect(await ok.text()).toBe(serverText.api.reminderSet(new Date(reminder.at).toLocaleString('pl-PL')));
    expect(reminder.text).toBe('Meeting');
  });

  it('serves notes, module routes and static files, and answers 404 otherwise', async () => {
    expect((await json(api('/api/notes')))[0]).toMatchObject({ name: 'a.md', title: 'A note' });
    expect(await (await api('/api/echo?text=hey')).text()).toBe('hey');
    expect(await (await api('/')).text()).toContain('<title>Sentinel</title>');
    expect((await api('/nope.js')).status).toBe(404);
    expect((await api('/api/project/app')).status).toBe(200);
    expect((await api('/api/project/missing')).status).toBe(404);
  });

  it('refuses foreign pages', async () => {
    expect((await api('/api/todos', { headers: { origin: 'https://evil.example' } })).status).toBe(403);
  });

  it('answers 400 on invalid JSON', async () => {
    const r = await api('/api/todos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' });
    expect(r.status).toBe(400);
  });
});

describe('phone notifications', () => {
  const phone = createReceiver();
  const devices = '/api/push/subscriptions';
  const saved = () => JSON.parse(readFileSync(join(data, 'push.json'), 'utf8'));
  /** What Tailscale Serve adds to a request from the phone. */
  const serve = (login: string) => ({
    origin: `https://${PHONE}`,
    'x-forwarded-host': PHONE,
    'x-forwarded-for': '100.101.102.103',
    'tailscale-user-login': login,
  });
  const subscribe = (headers: Record<string, string>, body: unknown = { subscription: phone.subscription }) =>
    api(devices, { method: 'POST', headers, body: JSON.stringify(body) });
  const waitForPush = async () => {
    for (let i = 0; i < 100 && !pushed.length; i++) await new Promise(r => setTimeout(r, 50));
    return phone.decrypt(pushed.shift()!.body);
  };

  it('keeps the guard in front of the key and the subscriptions', async () => {
    expect((await api('/api/push', { headers: serve('stranger@example.com') })).status).toBe(403);
    expect((await subscribe(serve('stranger@example.com'))).status).toBe(403);
    expect((await subscribe({ origin: 'https://evil.example' })).status).toBe(403);
    expect((await api(devices, { method: 'DELETE', headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect(app.services.push.count).toBe(0);
  });

  it('subscribes a phone, remembers its login and confirms with a notification', async () => {
    const { publicKey } = await json(api('/api/push', { headers: serve('me@example.com') }));
    expect(publicKey).toBe(app.services.push.publicKey);
    expect(publicKey).not.toBe(JSON.parse(readFileSync(join(data, 'push-keys.json'), 'utf8')).privateKey);
    const answer = await json(subscribe(serve('me@example.com'), { subscription: phone.subscription, confirm: true }));
    expect(answer).toEqual({ delivered: true });
    expect((await waitForPush()).title).toBe(serverText.push.enabled.title);
    expect(saved()).toMatchObject([{ endpoint: phone.subscription.endpoint, login: 'me@example.com' }]);
  });

  it('refuses an address outside the known push services', async () => {
    const subscription = { ...phone.subscription, endpoint: 'https://evil.example/x' };
    expect((await subscribe({}, { subscription })).status).toBe(400);
    expect((await subscribe({}, {})).status).toBe(400);
  });

  it('notifies about a reminder, an alert and a finished task', async () => {
    app.services.reminders.add('Zap\u0142a\u0107 1 200 z\u0142 za kurs', Date.now() - 1);
    app.services.reminders.tick();
    expect(await waitForPush()).toMatchObject({ title: serverText.reminder.title, body: 'Zap\u0142a\u0107 … za kurs' });

    app.services.alerts.raise('Big move', 'plus 12 345 z\u0142');
    expect(await waitForPush()).toMatchObject({ title: 'Big move', body: serverText.push.details });

    await post('/api/tasks', { agent: 'coder', title: 'A small fix', prompt: 'Fix it' });
    expect(await waitForPush()).toMatchObject({
      title: serverText.tasks.toast('Coder', serverText.tasks.finished),
      body: 'A small fix',
    });
  });

  it('stops after unsubscribing', async () => {
    const { endpoint } = phone.subscription;
    expect((await api(devices, { method: 'DELETE', body: JSON.stringify({ endpoint }) })).status).toBe(200);
    expect(saved()).toEqual([]);
    await subscribe({});
    await api(`${devices}?all=1`, { method: 'DELETE' });
    expect(app.services.push.count).toBe(0);
    app.services.alerts.raise('Quiet', 'x');
    expect(pushed).toEqual([]);
  });

  it('serves the manifest with its type and nothing from data/', async () => {
    const manifest = await api('/manifest.webmanifest');
    expect(manifest.headers.get('content-type')).toBe('application/manifest+json');
    expect(manifest.headers.get('cache-control')).toBe('no-cache');
    for (const path of ['/push-keys.json', '/data/push-keys.json', '/..%2fdata%2fpush-keys.json'])
      expect((await api(path)).status).toBe(404);
  });
});

describe('WebSocket', () => {
  it('greets with state, team and module panels (undefined as null)', async () => {
    const w = await connectWindow();
    const hello = (await w.waitFor('hello')) as HelloMessage;
    expect(hello.agents.coder!.name).toBe('Coder');
    expect(hello.projects).toEqual([{ id: 'app', label: 'App', agent: 'coder' }]);
    expect(hello.modules).toEqual(['test']);
    expect('player' in hello && hello.player).toBeNull();
    expect(hello.brain.mode).toBe('fast');
    expect(hello.build).toBe('abc123');
    expect(hello.autostart).toEqual(process.platform === 'darwin' ? { enabled: false, supervised: false } : null);
    w.ws.close();
  });

  it('sends the subscription limits to a new window', async () => {
    const w = await connectWindow();
    const { limits } = await w.waitFor('limits');
    expect(limits.limits.map(l => [l.kind, l.scope, l.severity])).toContainEqual(['weekly_all', null, 'warning']);
    expect(app.services.limits.current).toEqual(limits);
    w.ws.close();
  });

  it('passes a typed question to the brain and streams the reply back', async () => {
    const w = await connectWindow();
    await w.waitFor('hello');
    w.send({ type: 'say', text: `Senti, ${fixture.toolsQuestion}` });
    expect((await w.waitFor('user')).text).toBe(fixture.toolsQuestion);
    await w.waitFor('activity', m => m.item.kind === 'tool');
    const end = await w.waitFor('replyEnd');
    expect(end.ok).toBe(true);
    const reply = w.messages
      .filter(m => m.type === 'reply')
      .map(m => (m as { delta: string }).delta)
      .join('');
    expect(reply).toContain(fixture.reply.join(''));
    w.send({ type: 'history' });
    const history = await w.waitFor('history');
    expect(history.list.map(e => e.role)).toEqual(['user', 'sentinel']);
    w.ws.close();
  });

  it('switches the language of the texts, the voice and the brain, and back', async () => {
    const w = await connectWindow();
    const hello = await w.waitFor('hello');
    expect(hello.settings.language).toBe('pl');
    try {
      w.send({ type: 'settings', settings: { language: 'xx' } });
      w.send({ type: 'settings', settings: { language: 'en' } });
      const { settings } = await w.waitFor('settings', m => m.settings.language === 'en');
      expect(settings.voice).toBe('en_US-john-medium');
      expect(await (await post('/api/hud/clear', {})).text()).toBe('Screen cleared.');
      expect(await (await api('/')).text()).toContain('<html lang="en">');
      const other = await connectWindow();
      expect((await other.waitFor('hello')).voices).toEqual(LOCALES.en.language.voices);
      other.ws.close();
      const mcp = JSON.parse(readFileSync(join(data, 'mcp.json'), 'utf8'));
      expect(mcp.mcpServers.sentinel.env.SENTINEL_LANGUAGE).toBe('en');
    } finally {
      w.send({ type: 'settings', settings: { language: 'pl' } });
    }
    await w.waitFor('settings', m => m.settings.voice === hello.settings.voice && !!m.settings.voiceByLanguage?.en);
    expect(await (await api('/')).text()).toContain('<title>Sentinel</title>');
    w.ws.close();
  });

  it('offers unknown messages to modules and survives malformed ones', async () => {
    const w = await connectWindow();
    await w.waitFor('hello');
    w.send('null');
    w.send('{"type":"constructor"}');
    w.send({ type: 'ping' });
    await w.waitFor('pong' as never);
    w.ws.close();
  });

  it('drops malformed and hostile messages and keeps serving', async () => {
    const w = await connectWindow();
    await w.waitFor('hello');
    for (const msg of MALFORMED) w.send(msg);
    w.ws.send(Buffer.from([1, 2, 3]));
    w.send('{"type":"settings","settings":{"__proto__":{"speak":false},"theme":"evil","briefing":false}}');
    const { settings } = await w.waitFor('settings', m => m.settings.briefing === false);
    expect(settings).not.toHaveProperty('theme');
    expect(Object.getPrototypeOf(app.services.settings)).toBe(Object.prototype);
    w.send({ type: 'settings', settings: { briefing: true } });
    await w.waitFor('settings', m => m.settings.briefing === true);
    w.send({ type: 'history' });
    await w.waitFor('history');
    const other = await connectWindow();
    await other.waitFor('hello');
    other.ws.close();
    w.ws.close();
  });

  it('runs an agent task and announces the end', async () => {
    const w = await connectWindow();
    await w.waitFor('hello');
    const answer = await (await post('/api/tasks', { agent: 'coder', title: 'A fix', prompt: 'Fix the typo' })).text();
    const toast = await w.waitFor('toast', m => m.title === serverText.tasks.toast('Coder', serverText.tasks.finished));
    expect(toast).toMatchObject({ text: 'A fix', agent: 'coder', tone: 'gain' });
    const tasks = (await json(api('/api/tasks'))).own;
    expect(answer).toBe(serverText.api.taskStarted(tasks[0].id, 'app'));
    const task = await json(api(`/api/tasks/${tasks[0].id}`));
    expect(task.status).toBe('done');
    expect(task.log).toContain(fixture.worker.step);
    expect(task.result).toContain(fixture.worker.resultTitle);
    w.ws.close();
  });

  it('plans tasks over HTTP, shows the queue and takes the queue actions of a window', async () => {
    const w = await connectWindow();
    await w.waitFor('hello');
    const cycle = await post('/api/plans', {
      tasks: [
        { key: 'A', agent: 'coder', prompt: 'a', after: ['B'] },
        { key: 'B', agent: 'coder', prompt: 'b', after: ['A'] },
      ],
    });
    expect(cycle.status).toBe(400);
    const answer = await (
      await post('/api/plans', {
        title: 'Two steps',
        tasks: [
          { key: 'first', agent: 'coder', title: 'First', prompt: 'first [long]' },
          { key: 'second', agent: 'coder', title: 'Second', prompt: 'second', after: ['first'] },
        ],
      })
    ).text();
    const ids = Object.fromEntries([...answer.matchAll(/(\w+) → (\w+) \(/g)].map(m => [m[1], m[2]]));
    expect(Object.keys(ids)).toEqual(['first', 'second']);
    const queue = await json(api('/api/queue'));
    expect(queue.lanes.running.map((i: { id: string }) => i.id)).toContain(ids.first);
    expect(queue.lanes.waiting[0]).toMatchObject({ id: ids.second, after: ['First'], plan: 'Two steps' });
    expect(await (await post(`/api/tasks/${ids.second}/priority`, { priority: 4 })).text()).toContain('4');
    w.send({ type: 'taskQueue', op: 'cancel', id: ids.first });
    const blocked = await w.waitFor('tasks', m => m.list.own.some(t => t.id === ids.second && t.status === 'blocked'));
    expect(blocked.list.own.find(t => t.id === ids.first)!.status).toBe('stopped');
    expect((await post(`/api/tasks/${ids.first}/retry`, {})).status).toBe(200);
    await post(`/api/tasks/${ids.first}/cancel`, { withDependents: true });
    const stopped = await w.waitFor('tasks', m => m.list.own.find(t => t.id === ids.second)?.status === 'stopped');
    expect(stopped.list.slots).toEqual({ running: expect.any(Number), limit: 5 });
    w.ws.close();
  });

  it('shows and clears the screen card', async () => {
    const w = await connectWindow();
    await w.waitFor('hello');
    await post('/api/hud', { title: 'Plan', kind: 'markdown', markdown: '# x' });
    expect((await w.waitFor('hud', m => !!m.hud)).hud!.title).toBe('Plan');
    await post('/api/hud/clear', {});
    await w.waitFor('hud', m => m.hud === null);
    w.ws.close();
  });
});

describe('morning briefing', () => {
  const AT = Date.parse('2027-03-01T06:31:00Z');

  it('puts the modules’ sections on the screen once and keeps the phone notice lean', async () => {
    const w = await connectWindow();
    await w.waitFor('hello');
    const before = pushed.length;
    expect(await app.services.briefing.tick(AT)).toBe(true);
    const { hud } = await w.waitFor('hud', m => !!m.hud?.markdown?.includes('Test module'));
    expect(hud!.markdown).toContain('Balance $1,200');
    expect(hud!.title).toBe(serverText.briefing.title);
    expect(app.services.briefing.last?.sentence).not.toContain('1,200');
    expect(await app.services.briefing.tick(AT + 60_000)).toBe(false);
    expect(JSON.parse(readFileSync(join(data, 'briefing.json'), 'utf8')).date).toBe('2027-03-01');
    expect(pushed.length - before).toBeLessThanOrEqual(app.services.push.count);
    w.send({ type: 'briefingSeen' });
    w.send({ type: 'history' });
    await w.waitFor('history');
    w.ws.close();
  });

  it('saves the briefing time and days chosen in the window', async () => {
    const w = await connectWindow();
    await w.waitFor('hello');
    w.send({ type: 'settings', settings: { briefingTime: '06:15', briefingDays: ['mon', 'wed'] } });
    const { settings } = await w.waitFor('settings', m => m.settings.briefingTime === '06:15');
    expect(settings.briefingDays).toEqual(['mon', 'wed']);
    const saved = JSON.parse(readFileSync(join(data, 'settings.json'), 'utf8'));
    expect(saved).toMatchObject({ briefingTime: '06:15', briefingDays: ['mon', 'wed'] });
    w.send({ type: 'settings', settings: { briefingTime: '07:30', briefingDays: app.services.config.briefing.days } });
    await w.waitFor('settings', m => m.settings.briefingTime === '07:30');
    const back = JSON.parse(readFileSync(join(data, 'settings.json'), 'utf8'));
    expect(back).not.toHaveProperty('briefingTime');
    expect(back).not.toHaveProperty('briefingDays');
    w.ws.close();
  });
});
