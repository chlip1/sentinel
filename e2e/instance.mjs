// Starts an isolated Sentinel for end-to-end checks: own port, own data, stand-ins for claude, osascript, speech
// and the push services (on port + 2), so no notification reaches a real phone.
//
//   node e2e/instance.mjs --root <sentinel checkout> --port 7890 [--entry dist/server/index.js] [--work /tmp/sentinel-e2e/new] [--language en]
//   --config '{"terminal":{"enabled":true}}': added at the top of the configuration
//   --legacy: the pre-TypeScript server (server/index.mjs), which keeps its data in <root>/data
//
// Prints READY when the server answers; Ctrl+C stops everything it started.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const FIXTURES = join(HERE, 'fixtures');
const { values } = parseArgs({
  options: {
    root: { type: 'string' },
    port: { type: 'string', default: '7890' },
    entry: { type: 'string', default: 'dist/server/index.js' },
    work: { type: 'string' },
    language: { type: 'string', default: 'pl' },
    legacy: { type: 'boolean', default: false },
    config: { type: 'string', default: '{}' },
  },
});
process.env.SENTINEL_E2E_LANGUAGE = values.language;
const { default: text } = await import('./fixtures/locales/index.mjs');
const root = resolve(values.root ?? join(HERE, '..'));
const port = Number(values.port);
const work = resolve(values.work ?? `/tmp/sentinel-e2e/${port}`);
const DAY = 86_400_000;
const now = Date.now();
const day = offset => new Date(now + offset * DAY).toISOString().slice(0, 10);

/** Creates a git repository with commits at fixed dates, so the project pane looks the same on every run. */
function repo(dir, commits, dirty) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const git = (args, date) =>
    execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], {
      cwd: dir,
      env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
      stdio: 'ignore',
    });
  git(['init', '-q', '-b', 'main']);
  for (const [i, [subject, date]] of commits.entries()) {
    writeFileSync(join(dir, `file${i}.txt`), subject);
    git(['add', '.']);
    git(['commit', '-q', '-m', subject], date);
  }
  if (dirty) writeFileSync(join(dir, 'wip.txt'), 'work in progress');
}

/**
 * Writes the config, data and repositories of the test instance. Finished tasks carry the state older versions
 * stored, which both an older base and the migration in this version read.
 */
function seed() {
  rmSync(work, { recursive: true, force: true });
  const home = join(work, 'home');
  const data = values.legacy ? join(root, 'data') : join(work, 'data');
  rmSync(data, { recursive: true, force: true });
  mkdirSync(join(home, 'notes'), { recursive: true });
  mkdirSync(data, { recursive: true });
  writeFileSync(join(home, 'notes', 'shopping.md'), text.notes.shopping);
  writeFileSync(join(home, 'notes', 'ideas.md'), text.notes.ideas);
  utimesSync(join(home, 'notes', 'shopping.md'), new Date('2026-12-18T10:00:00'), new Date('2026-12-18T10:00:00'));
  utimesSync(join(home, 'notes', 'ideas.md'), new Date('2026-12-15T10:00:00'), new Date('2026-12-15T10:00:00'));
  repo(
    join(work, 'repos', 'alpha'),
    [
      ['Add login form', '2026-11-10T10:00:00'],
      ['Fix session refresh', '2026-11-20T10:00:00'],
      ['Polish the dashboard', '2026-12-01T10:00:00'],
    ],
    true
  );
  repo(join(work, 'repos', 'beta'), [['Initial research notes', '2026-10-01T10:00:00']], false);

  const json = (name, value) => writeFileSync(join(data, name), JSON.stringify(value, null, 2) + '\n');
  json('settings.json', { speak: true, pace: 0.92, briefing: false, alerts: true });
  json('todos.json', [
    { id: 't1', text: text.todos.late, project: null, due: day(-1), done: false, created: now },
    { id: 't2', text: text.todos.today, project: 'alpha', due: day(0), done: false, created: now },
    { id: 't3', text: text.todos.tomorrow, project: null, due: day(1), done: false, created: now },
    { id: 't4', text: text.todos.later, project: null, due: day(5), done: false, created: now },
    { id: 't5', text: text.todos.noDate, project: null, due: null, done: false, created: now },
    { id: 't6', text: text.todos.done, project: null, due: null, done: true, created: now, doneAt: now - 3_600_000 },
  ]);
  json('reminders.json', [{ id: 'r1', text: text.reminder, at: now + 2 * 3_600_000, fired: false }]);
  json('transcript.json', [
    { role: 'user', text: text.transcript.question, at: now - 600_000 },
    { role: 'sentinel', text: text.transcript.answer, at: now - 590_000 },
  ]);
  json('hud.json', {
    title: text.card.title,
    kind: 'stats',
    data: text.card.stats,
    markdown: text.card.markdown,
    at: now,
  });
  json('workers.json', [
    {
      id: 'old1',
      agent: 'researcher',
      project: 'beta',
      ...text.tasks.prices,
      model: 'opus',
      worktree: false,
      status: text.savedDoneStatus,
      queued: now - DAY,
      started: now - DAY,
      ended: now - DAY + 600_000,
      sessionId: 'old-session',
      cwd: join(work, 'repos', 'beta'),
      tools: 4,
      turns: 5,
    },
    {
      id: 'done1',
      agent: 'finance',
      project: 'beta',
      ...text.tasks.month,
      model: 'opus',
      worktree: false,
      status: text.savedDoneStatus,
      queued: now + 3_000_000,
      started: now + 3_000_000,
      ended: now + 3_600_000,
      sessionId: 'finance-session',
      cwd: join(work, 'repos', 'beta'),
      tools: 2,
      turns: 2,
    },
  ]);
  const local = join(root, 'config.local.json');
  if (existsSync(local) && !JSON.parse(readFileSync(local, 'utf8'))._e2e)
    throw new Error(`${local} exists and is not an e2e config; refusing to overwrite it`);
  writeFileSync(
    local,
    JSON.stringify(
      {
        _e2e: true,
        port,
        speechPort: port + 1,
        language: values.language,
        home,
        homeLabel: text.homeLabel,
        queue: { minFreeMemory: 0, maxLoadPerCore: 0, maxLimitPercent: 0 },
        projects: {
          alpha: { path: join(work, 'repos', 'alpha'), label: 'Alpha' },
          beta: { path: join(work, 'repos', 'beta'), label: 'Beta' },
        },
        ...JSON.parse(values.config),
      },
      null,
      2
    )
  );
  return { data };
}

const procs = [];
const stop = () => {
  for (const p of procs) p.kill('SIGTERM');
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

const { data } = seed();
procs.push(spawn(process.execPath, [join(FIXTURES, 'speech-mock.mjs'), String(port + 1)], { stdio: 'inherit' }));
procs.push(spawn(process.execPath, [join(FIXTURES, 'push-mock.mjs'), String(port + 2)], { stdio: 'inherit' }));
for (let i = 0; i < 40; i++) {
  if (
    await fetch(`http://127.0.0.1:${port + 1}/health`).then(
      r => r.ok,
      () => false
    )
  )
    break;
  await new Promise(r => setTimeout(r, 100));
}
const server = spawn(process.execPath, [join(root, values.entry)], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: {
    ...process.env,
    PATH: `${join(FIXTURES, 'bin')}${delimiter}${process.env.PATH}`,
    SENTINEL_PRIVATE: join(FIXTURES, values.language === 'en' ? 'private-en' : 'private'),
    SENTINEL_DATA: data,
    SENTINEL_PUSH_RELAY: `http://127.0.0.1:${port + 2}/`,
  },
});
procs.push(server);
server.stdout.pipe(process.stdout);
server.stderr.pipe(process.stderr);
server.on('exit', code => {
  console.error(`server exited with ${code}`);
  stop();
});

const url = `http://127.0.0.1:${port}`;
for (let i = 0; i < 80; i++) {
  if (
    await fetch(`${url}/api/todos`).then(
      r => r.ok,
      () => false
    )
  )
    break;
  await new Promise(r => setTimeout(r, 250));
}
const post = (path, body) =>
  fetch(url + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).then(r => r.text());
console.log(await post('/api/tasks', { agent: 'coder', ...text.tasks.login }));
console.log(await post('/api/tasks', { agent: 'researcher', ...text.tasks.trends }));
await new Promise(r => setTimeout(r, 800));
console.log(`READY ${url}`);
