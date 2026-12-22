// The terminal end to end in Chromium with a virtual passkey device and a real shell: adding a passkey, unlocking on the
// Mac, on a phone and for the desktop app (in the browser and with a stand-in for Touch ID), locking, and the keys that must not reach the rest of the window.
//
//   npm run build && npm run e2e:terminal [-- --port 7896] [--shots /tmp/sentinel-terminal] [--language en]
import { spawn } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { build } from 'esbuild';
import { chromium, devices } from 'playwright-core';

const { values } = parseArgs({
  options: {
    port: { type: 'string', default: '7896' },
    shots: { type: 'string', default: '/tmp/sentinel-terminal' },
    language: { type: 'string', default: 'en' },
  },
});
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const port = Number(values.port);
const url = `http://localhost:${port}`;
const work = `/tmp/sentinel-e2e/${port}`;
const bundle = join(ROOT, `dist.tmp-e2e-${port}`);
const shot = (page, name) => page.screenshot({ path: join(values.shots, `${name}.png`) });

const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` ${JSON.stringify(detail)}`}`);
  if (!ok) process.exitCode = 1;
};

rmSync(work, { recursive: true, force: true });
for (const dir of [values.shots, join(work, 'data'), join(work, 'home')]) mkdirSync(dir, { recursive: true });
writeFileSync(
  join(work, 'config.local.json'),
  JSON.stringify({
    port,
    speechPort: port + 1,
    home: join(work, 'home'),
    language: values.language,
    terminal: { enabled: true },
  })
);
await build({
  entryPoints: [join(ROOT, 'e2e/fixtures/terminal-server.mjs')],
  outfile: join(bundle, 'server.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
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
    PATH: `${join(ROOT, 'e2e/fixtures/bin')}${delimiter}${process.env.PATH}`,
    SENTINEL_DATA: join(work, 'data'),
    SENTINEL_PRIVATE: join(work, 'none'),
  },
  stdio: ['ignore', 'pipe', 'inherit'],
});

let browser;
try {
  await new Promise((resolve, reject) => {
    server.stdout.on('data', d => String(d).includes('READY') && resolve());
    server.on('exit', code => reject(new Error(`the server exited with ${code}`)));
  });
  browser = await chromium.launch({ channel: 'chromium' });

  /** Pages share the passkeys, use counter included: `keep` after each use, as the server refuses a counter going back. */
  let credentials = [];
  const withPasskeys = async page => {
    const cdp = await page.context().newCDPSession(page);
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
    for (const credential of credentials) await cdp.send('WebAuthn.addCredential', { authenticatorId, credential });
    return {
      keep: async () => (credentials = (await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials),
    };
  };
  const main = page => page.locator('.termButtons button').first();
  const rows = page => page.locator('.xterm-rows').innerText();
  const shows = (page, text) =>
    page.waitForFunction(t => document.querySelector('.xterm-rows')?.textContent.includes(t), text, { timeout: 8000 });
  const live = page => page.locator('.termScreen .xterm').waitFor({ timeout: 8000 });

  const desk = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['clipboard-read'] });
  const page = await desk.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const device = await withPasskeys(page);
  await page.goto(`${url}/?terminal&desktop`);
  await main(page).waitFor();
  await shot(page, 'enrol');
  await main(page).click();
  const code = (await page.locator('.termCode').innerText()).trim();
  const { prompt } = await (await fetch(`http://127.0.0.1:${port + 2}`)).json();
  check('the window and the system prompt show the same code', /^\d{3} \d{3}$/.test(code) && prompt.includes(code), {
    code,
    prompt,
  });
  await shot(page, 'enrol-code');
  await page.locator('.termPasskeys').waitFor();
  await device.keep();
  await shot(page, 'locked');

  await main(page).click();
  await live(page);
  await page.keyboard.type('echo "sum: $((40+2))"; tty\n');
  await shows(page, 'sum: 42');
  check('a real pseudoterminal answers', /\/dev\/ttys\d+/.test(await rows(page)), await rows(page));
  await page.keyboard.type('cat -v\n');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('v h m \n');
  await shows(page, '^[^Kv h m');
  const untouched = await page.evaluate(
    () => document.getElementById('palette').hidden && document.getElementById('drawer').hidden
  );
  check('keys typed in the terminal stay there', untouched);
  await page.keyboard.press('Control+c');
  await shot(page, 'live');
  await page.click('.termLock');
  await main(page).waitFor();
  check('locking hides the screen', (await page.locator('.xterm').count()) === 0);
  await main(page).click();
  await live(page);
  await shows(page, 'sum: 42');
  check('the same shell is back after the next passkey', true);
  await page.click('.termClose');
  await page.click('#terminalBtn');
  await live(page);
  await shows(page, 'sum: 42');
  check('on the Mac closing keeps it unlocked', (await page.locator('.termState').innerText()).length > 0);
  await shot(page, 'live-until');

  const ip = await desk.newPage();
  await ip.goto(`http://127.0.0.1:${port}/?terminal&desktop`);
  const [opened] = await Promise.all([desk.waitForEvent('page'), main(ip).click()]);
  check('127.0.0.1 leads to localhost', opened.url().startsWith(`${url}/?terminal`), opened.url());
  await opened.close();
  await ip.close();

  const app = await desk.newPage();
  await app.addInitScript(() => {
    window.sentinelDesktop = { onToggleTalk() {}, talking() {} };
    window.open = address => void (window.openedAddress = address);
  });
  await app.goto(`http://127.0.0.1:${port}/?terminal&desktop`);
  await main(app).click();
  await app.locator('.termCode').waitFor();
  await shot(app, 'desktop-app');
  const appCode = await app.locator('.termCode').innerText();
  const helper = await desk.newPage();
  await device.keep();
  const helperDevice = await withPasskeys(helper);
  await helper.goto(await app.evaluate(() => window.openedAddress));
  await helper.fill('#unlockCode', '000000');
  await helper.click('#unlockButton');
  await helper.locator('#unlockNote:not(:empty)').waitFor();
  check('a wrong code unlocks nothing', await helper.locator('#unlockForm').isVisible());
  await helper.fill('#unlockCode', appCode);
  await shot(helper, 'unlock-page');
  await helper.click('#unlockButton');
  await live(app);
  await shows(app, 'sum: 42');
  check('the browser unlocks the desktop app', await helper.locator('#unlockForm').isHidden());
  check('the window that had it is locked', await main(page).isVisible());
  await helperDevice.keep();
  await helper.close();
  await app.close();

  const enclave = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  let touches = 0;
  const signed = (purpose, challenge) => {
    touches++;
    const message = ['sentinel-terminal-v1', purpose, `http://127.0.0.1:${port}`, challenge].join('\n');
    return sign('sha256', Buffer.from(message), enclave.privateKey).toString('base64');
  };
  const key = Buffer.alloc(300, 7).toString('base64');
  const publicKey = enclave.publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
  const touch = await desk.newPage();
  touch.on('pageerror', e => errors.push(e.message));
  await touch.exposeFunction('testCreate', c => ({ publicKey, key, signature: signed('enrol', c) }));
  await touch.exposeFunction('testSign', (_, c) => ({ signature: signed('unlock', c) }));
  let remembered = null;
  await touch.exposeFunction('testRemember', pass => void (remembered = pass));
  await touch.exposeFunction('testRecall', () => remembered);
  await touch.addInitScript(() => {
    window.sentinelDesktop = {
      onToggleTalk() {},
      talking() {},
      terminal: {
        touchIdWorks: async () => true,
        createKey: window.testCreate,
        sign: window.testSign,
        remember: window.testRemember,
        recall: window.testRecall,
      },
    };
  });
  await touch.goto(`http://127.0.0.1:${port}/?terminal&desktop`);
  await main(touch).waitFor();
  await shot(touch, 'touch-id-enrol');
  await main(touch).click();
  await touch.locator('.termCode').waitFor();
  const touchCode = (await touch.locator('.termCode').innerText()).trim();
  const asked = await (await fetch(`http://127.0.0.1:${port + 2}`)).json();
  check('adding Touch ID shows the code of the system prompt', asked.prompt.includes(touchCode), asked.prompt);
  await touch.locator('.termPasskeys').waitFor();
  await shot(touch, 'touch-id-locked');
  await main(touch).click();
  await live(touch);
  await shows(touch, 'sum: 42');
  check('Touch ID unlocks the desktop app in its own window', touches === 2, touches);
  await touch.reload();
  await live(touch);
  await shows(touch, 'sum: 42');
  check('a reloaded window of the app needs no second touch', touches === 2, touches);
  await touch.click('.termLock');
  await main(touch).click();
  await live(touch);
  check('after locking by hand it takes Touch ID again', touches === 3, touches);
  await touch.close();

  const { defaultBrowserType: _engine, ...iphone } = devices['iPhone 14'];
  for (const [name, viewport] of [
    ['phone', iphone.viewport],
    ['phone-keyboard', { width: 320, height: 330 }],
  ]) {
    const context = await browser.newContext({ ...iphone, viewport });
    const phone = await context.newPage();
    phone.on('pageerror', e => errors.push(e.message));
    const phoneDevice = await withPasskeys(phone);
    await phone.goto(`${url}/?preview&mobile`);
    await phone.waitForFunction(() => !document.getElementById('terminalLink').hidden);
    await phone.tap('#settingsBtn');
    if (name === 'phone') await shot(phone, 'phone-settings');
    await phone.tap('#terminalLink');
    await main(phone).waitFor();
    await shot(phone, `${name}-locked`);
    await main(phone).tap();
    await live(phone);
    const key = label => phone.locator('.termKeys button', { hasText: label }).first();
    await phone.keyboard.type(`echo ${name}-ok\n`);
    await shows(phone, `${name}-ok`);
    await key('↑').tap();
    await phone.keyboard.type('\n');
    await phone.keyboard.type('sleep 60\n');
    await phone.waitForTimeout(300);
    await key('ctrl').tap();
    await phone.keyboard.type('c');
    await phone.keyboard.type(`echo after-${name}\n`);
    await shows(phone, `after-${name}`);
    const text = await rows(phone);
    check(`${name}: the arrow and Ctrl from the row work`, (text.match(/-ok/g) ?? []).length >= 4, text);
    const box = await phone.locator('.termKeys').boundingBox();
    const seventh = await phone.locator('.termKeys button').nth(6).boundingBox();
    const fits = box.y + box.height <= viewport.height + 1 && seventh.x + seventh.width <= viewport.width;
    check(`${name}: the row fits above the edge`, fits && seventh.height >= 40, { box, seventh });
    await shot(phone, name);
    await phoneDevice.keep();
    await phone.tap('.termClose');
    check(`${name}: closing hides it`, await phone.locator('.term').isHidden());
    await context.close();
  }

  await fetch(`http://127.0.0.1:${port + 2}/refuse`);
  await page.locator('.termPasskeys summary').click();
  await page.locator('[data-remove]').first().click();
  await page.locator('.termNote').waitFor();
  await page.locator('[data-remove]').nth(1).waitFor({ state: 'attached' });
  const { passkeys } = await (await fetch(`http://127.0.0.1:${port + 2}`)).json();
  check('without consent in the prompt a passkey stays', passkeys.length === 2, passkeys);
  check('no errors in the pages', errors.length === 0, errors);
} catch (e) {
  check('finished', false, e.message);
} finally {
  await browser?.close();
  server.removeAllListeners('exit');
  server.kill('SIGTERM');
  rmSync(bundle, { recursive: true, force: true });
}
