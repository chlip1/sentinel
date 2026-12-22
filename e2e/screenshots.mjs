// Renders the screenshots in docs/screenshots from isolated instances with made-up data
// (e2e/fixtures/showcase): own ports, own data folder, a generated private folder and stand-ins for claude, gh,
// osascript, speech, the push services, the system's passkey store, tofu and npm. Nothing of the running Sentinel is
// touched.
//
//   npm run build && node e2e/screenshots.mjs [--port 7980] [--out docs/screenshots] [--only en|pl|terminal]
//
// Uses ports from --port to --port + 10. Look at every picture before committing it.
/* global document, Image, Notification, window */
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { build } from 'esbuild';
import { chromium, devices } from 'playwright-core';

import en from './fixtures/showcase/locales/en.json' with { type: 'json' };
import pl from './fixtures/showcase/locales/pl.json' with { type: 'json' };
import pullRequests from './fixtures/showcase/pull-requests.json' with { type: 'json' };

const { values } = parseArgs({
  options: {
    port: { type: 'string', default: '7980' },
    out: { type: 'string', default: 'docs/screenshots' },
    only: { type: 'string' },
  },
});
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FIXTURES = join(ROOT, 'e2e', 'fixtures');
const SHOWCASE = join(FIXTURES, 'showcase');
const OUT = resolve(values.out);
const BASE_PORT = Number(values.port);
const DAY = 86_400_000;
const TEXT = { en, pl };
const DESKTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
const { defaultBrowserType: _engine, ...IPHONE } = devices['iPhone 14'];
const PHONE = { ...IPHONE, deviceScaleFactor: 2 };

if (existsSync(join(ROOT, 'config.local.json')))
  throw new Error('config.local.json would override the showcase configuration; run this from a clean git worktree');
mkdirSync(OUT, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (check, what, tries = 80) => {
  for (let i = 0; i < tries; i++) {
    if (await check().catch(() => false)) return;
    await sleep(250);
  }
  throw new Error(`timed out waiting for ${what}`);
};

/** Creates a git repository whose commits are the given number of days old. */
function repo(dir, commits, dirty = []) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const git = (args, date) =>
    execFileSync('git', ['-c', 'user.name=Alex', '-c', 'user.email=alex@example.com', ...args], {
      cwd: dir,
      env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, GIT_CONFIG_GLOBAL: '/dev/null' },
      stdio: 'ignore',
    });
  git(['init', '-q', '-b', 'main']);
  for (const [i, [subject, daysAgo]] of commits.entries()) {
    writeFileSync(join(dir, `change-${i}.md`), subject);
    git(['add', '.']);
    git(['commit', '-q', '-m', subject], new Date(Date.now() - daysAgo * DAY - 3_600_000).toISOString());
  }
  for (const file of dirty) writeFileSync(join(dir, file), 'work in progress');
}

/** The private folder, data and repositories of one showcase instance. */
function seed(language, port) {
  const text = TEXT[language];
  const work = `/tmp/sentinel-demo/${port}`;
  rmSync(work, { recursive: true, force: true });
  const [home, data, priv] = ['home', 'data', 'private'].map(d => join(work, d));
  for (const dir of [join(home, 'notes'), data, priv]) mkdirSync(dir, { recursive: true });
  for (const note of text.notes) {
    const file = join(home, 'notes', note.file);
    writeFileSync(file, note.text);
    const at = new Date(Date.now() - note.daysAgo * DAY);
    utimesSync(file, at, at);
  }
  repo(join(work, 'repos', 'shop'), text.commits.shop, ['settings.ts', 'session.ts']);
  repo(join(work, 'repos', 'notes'), text.commits.notes);

  const now = Date.now();
  const day = offset => new Date(now + offset * DAY).toISOString().slice(0, 10);
  const json = (name, value) => writeFileSync(join(data, name), JSON.stringify(value, null, 2) + '\n');
  json('settings.json', { speak: true, pace: 0.92, briefing: false, alerts: true });
  const todo = (id, key, due, project = null, done = false) => ({
    id,
    text: text.todos[key],
    project,
    due,
    done,
    created: now,
    ...(done ? { doneAt: now - 3_600_000 } : {}),
  });
  json('todos.json', [
    todo('t1', 'today', day(0), 'shop'),
    todo('t2', 'call', day(0)),
    todo('t3', 'tomorrow', day(1)),
    todo('t4', 'later', day(4)),
    todo('t5', 'noDate', null),
    todo('t6', 'done', null, null, true),
  ]);
  json('reminders.json', [{ id: 'r1', text: text.reminder, at: now + 95 * 60_000, fired: false }]);
  json('transcript.json', [
    { role: 'user', text: text.transcript.question, at: now - 1_800_000 },
    { role: 'sentinel', text: text.transcript.answer, at: now - 1_790_000 },
  ]);
  json('hud.json', { title: text.card.title, kind: 'markdown', markdown: text.card.markdown, at: now });
  const { log, result, ...finished } = text.finished;
  json('workers.json', [
    {
      id: 'release',
      ...finished,
      result,
      log,
      model: 'opus',
      worktree: false,
      status: 'done',
      queued: now - 400_000,
      started: now - 380_000,
      ended: now - 2_000,
      sessionId: '7d3f0c52-release',
      cwd: join(work, 'repos', 'notes'),
      tools: 2,
      turns: 3,
    },
  ]);
  const projects = Object.fromEntries(
    Object.entries(text.projects).map(([key, label]) => [key, { path: join(work, 'repos', key), label }])
  );
  writeFileSync(
    join(priv, 'config.json'),
    JSON.stringify(
      {
        port,
        speechPort: port + 1,
        language,
        home,
        homeLabel: text.homeLabel,
        queue: { minFreeMemory: 0, maxLoadPerCore: 0, maxLimitPercent: 0 },
        user: text.user,
        agents: text.agents,
        projects,
        maxParallel: 3,
        modules: [],
        ui: { projects: Object.keys(projects), commands: text.commands },
      },
      null,
      2
    )
  );
  writeFileSync(join(work, 'gh.json'), JSON.stringify(githubState(now)));
  return { work, data, priv };
}

/** What the stand-in for gh holds: the made-up pull requests, their ages counted back from now. */
function githubState(now) {
  const at = days => new Date(now - days * DAY).toISOString();
  const repos = Object.entries(pullRequests.repos).map(([name, { requested, open }]) => [
    name,
    {
      requested,
      open: open.map(({ daysAgo, updatedDaysAgo, checks, ...p }) => ({
        ...p,
        url: `https://github.com/${name}/pull/${p.number}`,
        createdAt: at(daysAgo),
        updatedAt: at(updatedDaysAgo),
        isDraft: !!p.isDraft,
        statusCheckRollup: checks.map((conclusion, i) => ({
          __typename: 'CheckRun',
          name: ['test', 'lint'][i] ?? `check-${i}`,
          ...(conclusion === 'PENDING' ? { status: 'IN_PROGRESS' } : { status: 'COMPLETED', conclusion }),
        })),
        baseRefName: 'main',
        mergeable: 'MERGEABLE',
        files: [],
        reviews: [],
        comments: [],
        diff: '',
      })),
    },
  ]);
  return { login: pullRequests.login, repos: Object.fromEntries(repos) };
}

/** Starts a showcase instance and hands the agents their tasks; returns its address and a stop function. */
async function start(language, port) {
  const text = TEXT[language];
  const { work, data, priv } = seed(language, port);
  const env = { ...process.env, SENTINEL_E2E_LANGUAGE: language, SENTINEL_SHOWCASE_LANGUAGE: language };
  const procs = [
    spawn(process.execPath, [join(FIXTURES, 'speech-mock.mjs'), String(port + 1)], { env, stdio: 'ignore' }),
    spawn(process.execPath, [join(FIXTURES, 'push-mock.mjs'), String(port + 2)], { env, stdio: 'ignore' }),
  ];
  procs.push(
    spawn(process.execPath, [join(ROOT, 'dist/server/index.js')], {
      cwd: ROOT,
      stdio: ['ignore', 'ignore', 'inherit'],
      env: {
        ...env,
        PATH: [join(SHOWCASE, 'bin'), join(FIXTURES, 'bin'), process.env.PATH].join(delimiter),
        SENTINEL_PRIVATE: priv,
        SENTINEL_DATA: data,
        SENTINEL_PUSH_RELAY: `http://127.0.0.1:${port + 2}/`,
        FAKE_GH_STATE: join(work, 'gh.json'),
      },
    })
  );
  const url = `http://127.0.0.1:${port}`;
  const stop = () => procs.forEach(p => p.kill('SIGTERM'));
  try {
    await waitFor(() => fetch(`${url}/api/todos`).then(r => r.ok), `the server on ${port}`);
    for (const task of text.tasks) {
      await fetch(`${url}/api/tasks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(task),
      });
    }
    await sleep(1500);
  } catch (e) {
    stop();
    throw e;
  }
  return { url, stop };
}

let encoder;
/** Saves a screenshot as WebP, scaled down to `width` pixels, encoded by Chromium. */
async function save(page, name, width) {
  const png = await page.screenshot();
  const webp = await encoder.evaluate(
    async ({ src, width }) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(width, img.width);
      canvas.height = Math.round((img.height * canvas.width) / img.width);
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/webp', 0.86).split(',')[1];
    },
    { src: `data:image/png;base64,${png.toString('base64')}`, width }
  );
  writeFileSync(join(OUT, `${name}.webp`), Buffer.from(webp, 'base64'));
  console.log(`saved ${name}.webp`);
}

const ask = async (page, question) => {
  await page.fill('#input', question);
  await page.press('#input', 'Enter');
  await page.waitForTimeout(2500);
};

async function desktop(browser, language, url) {
  const text = TEXT[language];
  const suffix = language === 'en' ? '' : `-${language}`;
  const context = await browser.newContext({ ...DESKTOP, locale: text.locale, timezoneId: 'Europe/Warsaw' });
  if (language === 'en') {
    const card = await context.newPage();
    await card.goto(`${url}/?preview&desktop&hud`);
    await card.waitForSelector('#hud:not([hidden])');
    await card.click('#tabs [data-tab="notes"]');
    await card.waitForTimeout(3000);
    await save(card, 'desktop-card', 2000);
    await card.close();
  }
  const page = await context.newPage();
  page.on('pageerror', e => console.error(`[pageerror] ${e.message}`));
  await page.goto(`${url}/?preview&desktop`);
  await page.waitForSelector('#labels .alabel.busy', { state: 'attached' });
  await page.locator('#prPane .prRow').first().waitFor();
  await ask(page, text.question);
  await page.click('#tabs [data-tab="proj"]');
  await page.click('#projsel [data-proj="shop"]');
  await page.waitForTimeout(1500);
  await save(page, `desktop-main${suffix}`, 2000);
  if (language !== 'en') return context.close();

  await page.click('#agentDeck .acard');
  await page.waitForTimeout(800);
  await save(page, 'desktop-agent', 2000);
  await page.click('#modalClose');
  await page.click('#limits');
  await page.waitForTimeout(500);
  await save(page, 'desktop-limits', 2000);
  await page.click('#limits');
  await page.click('#settingsBtn');
  await page.waitForTimeout(500);
  await save(page, 'desktop-settings', 2000);
  await page.click('#settingsBtn');
  await page.mouse.click(720, 420);
  await page.keyboard.press('Meta+k');
  await page.waitForTimeout(500);
  await save(page, 'desktop-palette', 2000);
  await page.keyboard.press('Escape');

  await context.close();
}

async function phone(browser, language, url) {
  const text = TEXT[language];
  const suffix = language === 'en' ? '' : `-${language}`;
  const context = await browser.newContext({
    ...PHONE,
    locale: text.locale,
    timezoneId: 'Europe/Warsaw',
  });
  // Headless Chromium denies notifications outright; a real phone asks, so show the switch as it is before that.
  await context.addInitScript(() => Object.defineProperty(Notification, 'permission', { get: () => 'default' }));
  const page = await context.newPage();
  page.on('pageerror', e => console.error(`[pageerror] ${e.message}`));
  await page.goto(`${url}/?preview&mobile`);
  await page.waitForTimeout(1500);
  const nav = async m => {
    const direct = await page.$(`#mnav [data-m="${m}"]`);
    if (direct) await direct.click();
    else {
      await page.click('#mnav [data-m="more"]');
      await page.waitForTimeout(200);
      await page.click(`#mmore [data-m="${m}"]`);
    }
    await page.waitForTimeout(600);
  };
  await ask(page, text.question);
  await save(page, `phone-talk${suffix}`, 780);
  await nav('todo');
  await save(page, `phone-tasks${suffix}`, 780);
  await nav('proj');
  await save(page, `phone-projects${suffix}`, 780);
  await nav('prs');
  await page.locator('#prPane .prRow').first().waitFor();
  await save(page, `phone-pull-requests${suffix}`, 780);
  if (language === 'en') {
    await nav('talk');
    await page.click('#settingsBtn');
    await page.waitForTimeout(500);
    await save(page, 'phone-settings', 780);
  }
  await context.close();
}

/**
 * The queue with a made-up plan: one task fails and blocks the one after it, one is done, two work, one waits for a
 * free place, one for the two before it and one for tomorrow morning.
 */
async function queue(browser, language, url) {
  const text = TEXT[language];
  const suffix = language === 'en' ? '' : `-${language}`;
  const post = (path, body) =>
    fetch(`${url}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  await post('/api/plans', { title: text.queue.title, tasks: text.queue.tasks });
  const tomorrow = new Date(Date.now() + DAY);
  tomorrow.setHours(8, 0, 0, 0);
  await post('/api/tasks', { ...text.queue.later, notBefore: tomorrow.getTime() });
  const title = key => text.queue.tasks.find(t => t.key === key).title;
  await waitFor(async () => {
    const own = (await (await fetch(`${url}/api/tasks`)).json()).own;
    const status = key => own.find(t => t.title === title(key))?.status;
    return status('B') === 'running' && status('C') === 'queued' && status('F') === 'blocked';
  }, 'the made-up plan');

  const context = await browser.newContext({ ...DESKTOP, locale: text.locale, timezoneId: 'Europe/Warsaw' });
  const page = await context.newPage();
  await page.goto(`${url}/?preview&desktop`);
  await page.click('#tabs [data-tab="queue"]');
  await page.click('.side.right [data-act="full"]');
  await page.locator('#queuePane .qcard').first().waitFor();
  await page.hover(`#queuePane .qcard:has-text("${title('D')}")`);
  await page.waitForTimeout(1200);
  await save(page, `desktop-queue${suffix}`, 2000);
  await context.close();

  const mobile = await browser.newContext({ ...PHONE, locale: text.locale, timezoneId: 'Europe/Warsaw' });
  const phonePage = await mobile.newPage();
  await phonePage.goto(`${url}/?preview&mobile`);
  await phonePage.click('#mnav [data-m="queue"]');
  await phonePage.locator('#queuePane .qcard').first().waitFor();
  await phonePage
    .locator('#queuePane .qlane.running .qcard')
    .last()
    .evaluate(el => el.scrollIntoView({ block: 'start' }));
  await phonePage.waitForTimeout(800);
  await save(phonePage, `phone-queue${suffix}`, 780);
  await mobile.close();
}

const NPM = `#!/bin/sh
if [ "$1" = test ]; then
  printf '\n> shop@2.0.0 test\n> vitest run\n\n'
  for t in 'src/auth/session.test.ts (6 tests) 41ms' 'src/cart/cart.test.ts (12 tests) 58ms' 'src/api/cache.test.ts (4 tests) 22ms'; do
    printf ' \\033[32m✓\\033[0m %s\n' "$t"
  done
  printf '\n \\033[2mTest Files\\033[0m  \\033[1;32m3 passed\\033[0m (3)\n      \\033[2mTests\\033[0m  \\033[1;32m22 passed\\033[0m (22)\n'
else
  echo 'Uploaded 14 files to the web bucket.'
fi
`;

const TOFU = `#!/bin/sh
case "$2" in
  plan)
    for a in "$@"; do case "$a" in -out=*) echo plan > "\${a#-out=}";; esac; done
    printf '\\nOpenTofu will perform the following actions:\\n\\n'
    printf '  # aws_lambda_function.api will be updated in-place\\n  ~ source_code_hash = "k3J…" -> "x9Q…"\\n\\n'
    printf '  # aws_s3_object.old_page will be destroyed\\n  - key = "old.html"\\n\\n'
    printf 'Plan: 0 to add, 1 to change, 1 to destroy.\\n';;
  apply) echo 'Apply complete! Resources: 0 added, 1 changed, 1 destroyed.';;
esac
`;

/** The terminal and an approval, on the server of e2e/terminal.mjs with stand-ins for the system's passkey store. */
async function terminal(browser, port) {
  const text = en;
  const work = `/tmp/sentinel-demo/${port}`;
  rmSync(work, { recursive: true, force: true });
  const app = join(work, 'shop');
  repo(app, text.commits.shop);
  writeFileSync(join(app, '.gitignore'), '');
  execFileSync('git', ['-C', app, 'add', '.']);
  execFileSync('git', [
    '-C',
    app,
    '-c',
    'user.name=Alex',
    '-c',
    'user.email=alex@example.com',
    'commit',
    '-qm',
    'Add the deployment',
  ]);
  const bin = join(work, 'bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, 'tofu'), TOFU);
  writeFileSync(join(bin, 'npm'), NPM);
  for (const f of ['tofu', 'npm']) chmodSync(join(bin, f), 0o755);
  for (const dir of ['data', 'home']) mkdirSync(join(work, dir), { recursive: true });
  const plan = ['tofu', '-chdir=infra', 'plan', '-input=false', '-no-color', '-out={plan}'];
  writeFileSync(
    join(work, 'config.local.json'),
    JSON.stringify({
      port,
      speechPort: port + 1,
      home: app,
      language: 'en',
      terminal: { enabled: true },
      approvals: {
        actions: {
          deploy: {
            name: text.approval.name,
            dir: app,
            branch: 'main',
            prepare: [plan],
            run: [
              ['tofu', '-chdir=infra', 'apply', '-input=false', '-no-color', '{plan}'],
              ['npm', 'run', 'deploy:web'],
            ],
          },
        },
      },
    })
  );
  const bundle = join(ROOT, `dist.tmp-screenshots-${port}`);
  await build({
    entryPoints: [join(FIXTURES, 'terminal-server.mjs')],
    outfile: join(bundle, 'server.mjs'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    logLevel: 'error',
    plugins: [
      {
        name: 'external-packages',
        setup: b =>
          b.onResolve({ filter: /^[^./]/ }, args =>
            args.path.startsWith('@shared/') || args.kind === 'entry-point' ? undefined : { external: true }
          ),
      },
    ],
  });
  const server = spawn(process.execPath, [join(bundle, 'server.mjs')], {
    env: {
      ...process.env,
      PATH: [bin, join(SHOWCASE, 'bin'), join(FIXTURES, 'bin'), process.env.PATH].join(delimiter),
      SENTINEL_DATA: join(work, 'data'),
      SENTINEL_PRIVATE: join(work, 'none'),
      SENTINEL_SHOWCASE_LANGUAGE: 'en',
      PS1: text.terminal.prompt,
      GIT_PAGER: 'cat',
      GIT_CONFIG_GLOBAL: '/dev/null',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  try {
    await new Promise((ok, fail) => {
      server.stdout.on('data', d => String(d).includes('READY') && ok());
      server.on('exit', code => fail(new Error(`the terminal server exited with ${code}`)));
    });
    const url = `http://localhost:${port}`;
    const desk = await browser.newContext({ ...DESKTOP, locale: text.locale, timezoneId: 'Europe/Warsaw' });
    const page = await desk.newPage();
    const cdp = await desk.newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });
    await page.goto(`${url}/?preview&desktop&terminal`);
    const main = page.locator('.termButtons button').first();
    await main.click();
    await page.locator('.termPasskeys').waitFor();
    await main.click();
    await page.locator('.termScreen .xterm').waitFor();
    await page.waitForTimeout(800);
    for (const command of text.terminal.commands) {
      await page.keyboard.type(`${command}\n`);
      await page.waitForTimeout(600);
    }
    await save(page, 'desktop-terminal', 2000);
    await page.click('.termClose');

    await fetch(`http://127.0.0.1:${port}/api/approvals`, {
      method: 'POST',
      body: JSON.stringify({ action: 'deploy' }),
    });
    await page.locator('.apprState.waiting').waitFor({ timeout: 10_000 });
    await page.locator('.apprButtons button.main').waitFor();
    await page.waitForTimeout(600);
    await save(page, 'desktop-approval', 2000);

    const { credentials } = await cdp.send('WebAuthn.getCredentials', { authenticatorId });
    const mobile = await browser.newContext({ ...PHONE, locale: text.locale, timezoneId: 'Europe/Warsaw' });
    const phonePage = await mobile.newPage();
    const phoneCdp = await mobile.newCDPSession(phonePage);
    await phoneCdp.send('WebAuthn.enable');
    const own = await phoneCdp.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true },
    });
    for (const credential of credentials)
      await phoneCdp.send('WebAuthn.addCredential', { authenticatorId: own.authenticatorId, credential });
    await phonePage.goto(`${url}/?mobile`);
    await phonePage.locator('.apprState.waiting').waitFor({ timeout: 10_000 });
    await phonePage.locator('.apprButtons button.main').waitFor();
    await phonePage.waitForTimeout(600);
    await save(phonePage, 'phone-approval', 780);
    await desk.close();
    await mobile.close();
  } finally {
    server.kill('SIGTERM');
    rmSync(bundle, { recursive: true, force: true });
  }
}

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
// The 3D scene renders in software, which is slow on a busy machine, so it draws a few frames a second.
const newContext = browser.newContext.bind(browser);
browser.newContext = async options => {
  const context = await newContext(options);
  context.setDefaultTimeout(120_000);
  await context.addInitScript(() => {
    const nextFrame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = draw => setTimeout(() => nextFrame(draw), 120);
  });
  return context;
};
encoder = await (await browser.newContext()).newPage();
try {
  for (const [i, language] of ['en', 'pl'].entries()) {
    if (values.only && values.only !== language) continue;
    const { url, stop } = await start(language, BASE_PORT + i * 4);
    try {
      await desktop(browser, language, url);
      await phone(browser, language, url);
      await queue(browser, language, url);
    } finally {
      stop();
    }
  }
  if (!values.only || values.only === 'terminal') await terminal(browser, BASE_PORT + 8);
} finally {
  await browser.close();
}
console.log(`screenshots in ${OUT}`);
