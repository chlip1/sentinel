// The task queue end to end on an isolated instance: stand-ins for claude, osascript, speech, the push services and,
// on a Mac, `sysctl` (the memory pressure). Checks the order of a plan, the limit and its setting from a window, a
// block after a failure, the memory guard, a restart of the server with an agent at work and the queue view in Chromium.
//
//   npm run build && node e2e/queue.mjs [--port 7960] [--shots /tmp/sentinel-queue]
//
// Uses ports --port to --port + 2.
import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { chromium, devices } from 'playwright-core';
import WebSocket from 'ws';

const { values } = parseArgs({
  options: { port: { type: 'string', default: '7960' }, shots: { type: 'string', default: '/tmp/sentinel-queue' } },
});
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FIXTURES = join(ROOT, 'e2e', 'fixtures');
const port = Number(values.port);
const url = `http://127.0.0.1:${port}`;
const work = `/tmp/sentinel-e2e-queue/${port}`;
const MAC = process.platform === 'darwin';
mkdirSync(values.shots, { recursive: true });

const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` ${JSON.stringify(detail)}`}`);
  if (!ok) process.exitCode = 1;
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (get, what, ms = 15_000) => {
  for (const end = Date.now() + ms; Date.now() < end;) {
    const value = await get().catch(() => null);
    if (value) return value;
    await sleep(100);
  }
  throw new Error(`timed out: ${what}`);
};

rmSync(work, { recursive: true, force: true });
const [priv, data, home, repo, bin] = ['private', 'data', 'home', 'repo', 'bin'].map(d => join(work, d));
for (const d of [priv, data, home, repo, bin]) mkdirSync(d, { recursive: true });
const memory = join(work, 'memory.txt');
writeFileSync(memory, '1\n60\n');
writeFileSync(
  join(bin, 'sysctl'),
  `#!/bin/sh\nif [ "$2" = kern.memorystatus_vm_pressure_level ]; then cat '${memory}'; else exec /usr/sbin/sysctl "$@"; fi\n`
);
chmodSync(join(bin, 'sysctl'), 0o755);
const claudeArgs = join(work, 'claude-args.log');
writeFileSync(
  join(priv, 'config.json'),
  JSON.stringify({
    port,
    speechPort: port + 1,
    language: 'en',
    home,
    maxParallel: 2,
    queue: { minFreeMemory: 10, maxLoadPerCore: 0, maxLimitPercent: 0 },
    modules: [],
    projects: { app: { path: repo, label: 'App' } },
    agents: {
      coder: { name: 'Coder', role: 'Engineer', color: '#7fdcff', project: 'app' },
      tester: { name: 'Tester', role: 'Quality', color: '#5fe0a8', project: 'app' },
    },
  })
);

const env = {
  ...process.env,
  SENTINEL_E2E_LANGUAGE: 'en',
  PATH: [bin, join(FIXTURES, 'bin'), process.env.PATH].join(delimiter),
  SENTINEL_PRIVATE: priv,
  SENTINEL_DATA: data,
  SENTINEL_PUSH_RELAY: `http://127.0.0.1:${port + 2}/`,
  FAKE_CLAUDE_ARGS: claudeArgs,
};
const helpers = [
  spawn(process.execPath, [join(FIXTURES, 'speech-mock.mjs'), String(port + 1)], { env, stdio: 'ignore' }),
  spawn(process.execPath, [join(FIXTURES, 'push-mock.mjs'), String(port + 2)], { env, stdio: 'ignore' }),
];
let server;
const startServer = async () => {
  server = spawn(process.execPath, [join(ROOT, 'dist/server/index.js')], {
    cwd: work,
    env,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  await until(() => fetch(`${url}/api/todos`).then(r => r.ok), 'the server');
};
const stopServer = () =>
  new Promise(resolve => {
    server.once('exit', resolve);
    server.kill('SIGTERM');
  });

const api = async (path, body) => {
  const res = await fetch(
    url + path,
    body === undefined
      ? {}
      : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
  );
  const text = await res.text();
  if (!res.ok) throw new Error(`${path}: ${res.status} ${text}`);
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};
const tasks = async () => (await api('/api/tasks')).own;
const task = async id => api(`/api/tasks/${id}`);
const idOf = answer => /\b([a-z0-9]{6})\b/.exec(answer)?.[1];
/** The task ids agents were started for, from the `-n sentinel-<project>-<id>` argument the stand-in wrote down. */
const launches = () =>
  readFileSync(claudeArgs, 'utf8')
    .trim()
    .split('\n')
    .map(line => JSON.parse(line))
    .map(args => args[args.indexOf('-n') + 1] ?? '')
    .filter(name => name.startsWith('sentinel-app-'));

/** A window over WebSocket: records toasts and sends messages. */
async function windowSocket() {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`, { headers: { origin: url } });
  const seen = [];
  ws.on('message', (d, binary) => !binary && seen.push(JSON.parse(d.toString())));
  await new Promise(r => ws.once('open', r));
  return { ws, seen, send: m => ws.send(JSON.stringify(m)) };
}

let browser;
try {
  await startServer();
  const win = await windowSocket();

  // A plan: A, then B and C side by side, then D.
  const plan = await api('/api/plans', {
    title: 'Release',
    tasks: [
      { key: 'A', agent: 'coder', title: 'A', prompt: 'a' },
      { key: 'B', agent: 'coder', title: 'B', prompt: 'b', after: ['A'] },
      { key: 'C', agent: 'tester', title: 'C', prompt: 'c', after: ['A'] },
      { key: 'D', agent: 'tester', title: 'D', prompt: 'd', after: ['B', 'C'] },
    ],
  });
  check('a plan is created whole', /A → \w+ \(running\)/.test(plan) && /D → \w+ \(waiting\)/.test(plan), plan);
  await until(
    async () => (await tasks()).filter(t => t.planTitle === 'Release' && t.status === 'done').length === 4,
    'the plan'
  );
  const byTitle = Object.fromEntries((await tasks()).map(t => [t.title, t]));
  check('B and C start after A', byTitle.B.started >= byTitle.A.ended && byTitle.C.started >= byTitle.A.ended);
  check('D starts after B and C', byTitle.D.started >= Math.max(byTitle.B.ended, byTitle.C.ended));
  await until(async () => win.seen.some(m => m.type === 'toast' && m.title === 'Plan finished'), 'the plan toast');
  check('the end of the plan is announced', true);

  const cyc = await fetch(`${url}/api/plans`, {
    method: 'POST',
    body: JSON.stringify({
      tasks: [
        { key: 'X', prompt: 'x', project: 'app', after: ['Y'] },
        { key: 'Y', prompt: 'y', project: 'app', after: ['X'] },
      ],
    }),
  });
  check('a plan with a cycle is refused', cyc.status === 400 && /cycle/.test(await cyc.text()));

  // The limit: two at once, the third waits; a window raises it to three.
  const long = [];
  for (const n of [1, 2, 3])
    long.push(idOf(await api('/api/tasks', { agent: 'coder', title: `Long ${n}`, prompt: `long ${n} [long]` })));
  let third = await task(long[2]);
  check('the third waits for a free place', third.status === 'queued' && third.wait?.kind === 'slot', third);
  win.send({ type: 'settings', settings: { maxParallel: 3 } });
  third = await until(
    async () => ((await task(long[2])).status === 'running' ? task(long[2]) : null),
    'the third starts'
  );
  check('raising the limit in a window starts it', third.status === 'running');
  win.send({ type: 'settings', settings: { maxParallel: 2 } });

  // A failure blocks what comes after it.
  await api('/api/plans', {
    title: 'Broken',
    tasks: [
      { key: 'F', agent: 'tester', title: 'Fails', prompt: 'f [fail]' },
      { key: 'G', agent: 'tester', title: 'After the failure', prompt: 'g', after: ['F'] },
    ],
  });
  for (const id of long.slice(0, 2)) await api(`/api/tasks/${id}/cancel`, {});
  const blocked = await until(
    async () => (await tasks()).find(t => t.title === 'After the failure' && t.status === 'blocked'),
    'the block'
  );
  check('a failure blocks the next task', blocked.wait?.kind === 'blocked');
  check(
    'the block is announced',
    win.seen.some(m => m.type === 'toast' && m.title === 'Blocked in the queue')
  );
  const queue = await api('/api/queue');
  check(
    'the brain sees why it is blocked',
    /did not succeed/.test(queue.lanes.blocked[0]?.note ?? ''),
    queue.lanes.blocked
  );
  await api(`/api/tasks/${long[2]}/cancel`, {});

  // The memory guard, on the stand-in for sysctl.
  if (MAC) {
    writeFileSync(memory, '4\n5\n');
    await sleep(6000);
    const held = idOf(await api('/api/tasks', { agent: 'coder', title: 'Held', prompt: 'held' }));
    const t = await task(held);
    check('low memory holds a task with a reason', t.status === 'queued' && t.wait?.kind === 'memory', t);
    writeFileSync(memory, '1\n60\n');
    await until(async () => (await task(held)).status === 'done', 'the held task once memory is back');
    check('the held task runs once memory is back', true);
  }

  // A restart with an agent at work and one in the queue.
  await until(async () => !(await tasks()).some(t => t.status === 'running'), 'the earlier agents stop');
  const atWork = idOf(
    await api('/api/tasks', { agent: 'coder', title: 'At work', prompt: 'at work [long]', priority: 1 })
  );
  const second = idOf(await api('/api/tasks', { agent: 'coder', title: 'Second', prompt: 'second [long]' }));
  const queued = idOf(await api('/api/tasks', { agent: 'coder', title: 'Queued', prompt: 'queued' }));
  const before = await task(atWork);
  await until(async () => (await task(atWork)).sessionId && (await task(second)).sessionId, 'the agents report in');
  await stopServer();
  await startServer();
  const after = await task(atWork);
  check(
    'a working agent is found again after a restart',
    after.status === 'running' && after.pid === before.pid,
    after
  );
  check('the queue survives the restart', (await task(queued)).status === 'queued');
  await sleep(3000);
  const ids = launches();
  check('nothing was started twice', ids.length === new Set(ids).size && (await task(queued)).status === 'queued', ids);

  // The queue view in Chromium, then a cancel from it.
  browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await page.goto(`${url}/?preview&desktop`);
  await page.click('#tabs [data-tab="queue"]');
  await page.locator('#queuePane .qcard').first().waitFor();
  const lanes = await page.$$eval('#queuePane .qlane', ls =>
    ls.map(l => [l.dataset.lane, l.querySelectorAll('.qcard').length])
  );
  check('the view shows the lanes', lanes.map(l => l[0]).join() === 'running,queued,waiting,blocked,done', lanes);
  await page.click('.side.right [data-act="full"]');
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(values.shots, 'queue-desktop.png') });
  await api('/api/tasks', { agent: 'tester', title: 'Later', prompt: 'later', notBefore: Date.now() + 3_600_000 });
  await page.waitForTimeout(500);
  const card = page.locator(`#queuePane .qcard[data-id="${queued}"]`);
  check('a waiting card is in the view', (await card.count()) === 1);
  await card.locator('[data-act="cancel"]').click();
  await until(async () => (await task(queued)).status === 'stopped', 'the cancel from the view');
  check('the view cancels a task', true);

  const phone = await (await browser.newContext({ ...devices['iPhone 14'], defaultBrowserType: undefined })).newPage();
  await phone.goto(`${url}/?preview&mobile`);
  await phone.click('#mnav [data-m="queue"]');
  await phone.locator('#queuePane .qcard').first().waitFor();
  await phone.screenshot({ path: join(values.shots, 'queue-phone.png') });
  check('the phone has the queue in its tab bar', true);

  for (const id of [atWork, second]) await api(`/api/tasks/${id}/cancel`, {});
  await until(async () => (await task(atWork)).status === 'stopped', 'the agent stops');
  win.ws.close();
} catch (e) {
  check('the run', false, e.message);
} finally {
  await browser?.close();
  for (const t of await tasks().catch(() => []))
    if (t.status === 'running') await api(`/api/tasks/${t.id}/cancel`, {}).catch(() => {});
  server?.kill('SIGTERM');
  for (const p of helpers) p.kill('SIGTERM');
  console.log(process.exitCode ? 'queue: FAILED' : `queue: all good (pictures in ${values.shots})`);
}
