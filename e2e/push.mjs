// Phone notifications end to end, without a real phone: the window subscribes with made-up keys, the test instance sends
// to the stand-in push service, and what it sent is decrypted and handed to the real service worker in Chromium.
//
//   npm run build && node e2e/push.mjs [--port 7893] [--shots /tmp/sentinel-push]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { chromium, devices, webkit } from 'playwright-core';

import { createReceiver, readVapid } from './fixtures/push-receiver.mjs';

const { values } = parseArgs({
  options: { port: { type: 'string', default: '7893' }, shots: { type: 'string', default: '/tmp/sentinel-push' } },
});
const port = Number(values.port);
const url = `http://127.0.0.1:${port}`;
const relay = `http://127.0.0.1:${port + 2}`;
mkdirSync(values.shots, { recursive: true });

const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` ${JSON.stringify(detail)}`}`);
  if (!ok) process.exitCode = 1;
};
const until = async (get, what) => {
  for (let i = 0; i < 150; i++) {
    const value = await get();
    if (value) return value;
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error(`timed out: ${what}`);
};

const instance = spawn(
  process.execPath,
  [fileURLToPath(new URL('./instance.mjs', import.meta.url)), '--port', String(port), '--language', 'en'],
  { stdio: ['ignore', 'pipe', 'inherit'] }
);
let log = '';
instance.stdout.on('data', d => (log += d));

const phone = createReceiver();
const received = async () =>
  (await (await fetch(relay)).json()).map(r => ({ ...r, body: Buffer.from(r.body, 'base64') }));
const post = (path, body) => fetch(url + path, { method: 'POST', body: JSON.stringify(body) });

/** Replaces the browser's own subscribing, which would register with Google. */
function fakePush(subscription) {
  let current = null;
  const make = options => ({
    ...subscription,
    options,
    toJSON: () => subscription,
    unsubscribe: async () => {
      current = null;
      return true;
    },
  });
  PushManager.prototype.subscribe = async ({ applicationServerKey }) =>
    (current = make({ applicationServerKey: applicationServerKey.buffer }));
  PushManager.prototype.getSubscription = async () => current;
}

/** Makes the first load of a tab look like a page from an older build. */
function markFirstLoadOld() {
  if (sessionStorage.getItem('e2e.loaded')) return;
  sessionStorage.setItem('e2e.loaded', '1');
  const observer = new MutationObserver(() => {
    const mark = document.querySelector('meta[name="sentinel-build"]');
    if (!mark) return;
    mark.content = 'older';
    observer.disconnect();
  });
  observer.observe(document, { childList: true, subtree: true });
}

let browser;
let safari;
try {
  await until(() => log.includes('READY') || instance.exitCode !== null, 'the instance');
  const { defaultBrowserType: _engine, ...iphone } = devices['iPhone 14'];
  const { userAgent: _ua, ...screen } = iphone;
  browser = await chromium.launch({ channel: 'chromium' });
  const context = await browser.newContext(screen);
  await context.grantPermissions(['notifications'], { origin: url });
  await context.addInitScript(fakePush, phone.subscription);
  const page = await context.newPage();
  const chip = page.locator('#pushChip span').last();
  await page.goto(`${url}/?preview`);
  await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => true));
  await page.click('#settingsBtn');
  check('the switch is off at first', (await chip.textContent()) === 'turn on', await chip.textContent());
  check('nothing is sent before a tap', (await received()).length === 0);

  await page.click('#pushChip');
  await until(async () => (await chip.textContent()) === 'on', 'the switch to turn on');
  const [first] = await until(async () => (await received()).length && received(), 'the confirmation');
  const welcome = phone.decrypt(first.body);
  check('a confirmation comes', welcome.title === 'Notifications are on', welcome);
  check('it is meant for the phone’s push service', first.endpoint === phone.subscription.endpoint, first.endpoint);
  const { publicKey } = await (await fetch(`${url}/api/push`)).json();
  check('it is signed with the server’s key', readVapid(first.headers.authorization).key === publicKey);

  await post('/api/reminders', { text: 'Pay 300 EUR for the course', in_minutes: 0.001 });
  await post('/api/tasks', { agent: 'coder', title: 'Fix the login', prompt: 'Fix the login' });
  const find = tag =>
    until(
      async () => (await received()).map(r => phone.decrypt(r.body)).find(n => n.tag.startsWith(tag)),
      `a push about a ${tag}`
    );
  const [reminder, task] = await Promise.all([find('reminder-'), find('task-')]);
  check('a reminder hides the amount', reminder.body === 'Pay … for the course', reminder);
  check('a finished task says who and what', !!task.title && !!task.body, task);

  const cdp = await context.newCDPSession(page);
  const registrationId = await new Promise(resolve => {
    cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
      const hit = registrations.find(r => r.scopeURL === `${url}/`);
      if (hit) resolve(hit.registrationId);
    });
    void cdp.send('ServiceWorker.enable');
  });
  const deliver = data => cdp.send('ServiceWorker.deliverPushMessage', { origin: url, registrationId, data });
  const shown = () =>
    page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return (await registration.getNotifications()).map(({ title, body, tag }) => ({ title, body, tag }));
    });
  await deliver(JSON.stringify(reminder));
  await deliver('not json');
  const list = await until(async () => (await shown()).length >= 2 && shown(), 'the notifications');
  check(
    'the service worker shows it',
    list.some(n => n.title === reminder.title && n.body === reminder.body),
    list
  );
  check(
    'an unreadable push still shows something',
    list.some(n => n.title === 'Sentinel'),
    list
  );
  check('the service worker stores no pages', (await page.evaluate(() => caches.keys())).length === 0);

  await page.screenshot({ path: join(values.shots, 'settings-on.png') });
  await page.click('#pushChip');
  await until(async () => (await chip.textContent()) === 'turn on', 'the switch to turn off');
  const before = (await received()).length;
  await post('/api/tasks', { agent: 'coder', title: 'Quiet', prompt: 'Quiet' });
  await until(
    async () => (await (await fetch(`${url}/api/tasks`)).json()).own.find(t => t.title === 'Quiet')?.ended,
    'the last task'
  );
  await page.waitForTimeout(500);
  check('nothing is sent after turning off', (await received()).length === before);

  let loads = 0;
  const stale = await context.newPage();
  stale.on('domcontentloaded', () => loads++);
  await stale.addInitScript(markFirstLoadOld);
  await stale.goto(`${url}/?preview`);
  await until(() => loads === 2, 'the reload');
  await stale.waitForTimeout(1500);
  check('a page from an older build reloads, once', loads === 2, loads);

  safari = await webkit.launch().catch(e => {
    console.warn(`WebKit unavailable (${e.message.split('\n')[0]}), emulating the iPhone in Chromium`);
    return chromium.launch();
  });
  const tab = await safari.newPage(iphone);
  await tab.addInitScript(() => delete window.PushManager);
  await tab.goto(`${url}/?preview`);
  await tab.click('#settingsBtn');
  const hint = await tab.locator('#pushChip span').last().textContent();
  check('Safari outside the Home Screen says what to do', hint === 'add to the Home Screen', hint);
  await tab.click('#pushChip');
  const hintToast = tab.locator('.toast', { hasText: 'Share' });
  await tab.waitForTimeout(600);
  const onTop = await hintToast.evaluate(el => {
    const { left, top, width, height } = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(left + width / 2, top + height / 2));
  });
  check('and explains it after a tap, with nothing over it', onTop);
  await tab.screenshot({ path: join(values.shots, 'settings-safari.png') });

  const desktop = await browser.newPage();
  await desktop.goto(`${url}/?preview&desktop`);
  await desktop.waitForTimeout(500);
  const workers = await desktop.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);
  check('the Mac’s window has no switch and no service worker', !workers && !(await desktop.$('#pushChip')), workers);
} catch (e) {
  check('finished', false, e.message);
  console.log(log);
} finally {
  await Promise.all([browser?.close(), safari?.close()]);
  instance.kill('SIGTERM');
}
