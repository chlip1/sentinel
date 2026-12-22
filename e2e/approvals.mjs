// Approvals end to end in Chromium with a virtual passkey device, a stand-in for Touch ID and a script instead of tofu:
// the plan, the consent, the live output, a refusal and the phone.
//
//   npm run build && npm run e2e:approvals [-- --port 7900] [--shots /tmp/sentinel-approvals] [--language en]
import { execFileSync, spawn } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { build } from 'esbuild';
import { chromium, devices } from 'playwright-core';

const { values } = parseArgs({
  options: {
    port: { type: 'string', default: '7900' },
    shots: { type: 'string', default: '/tmp/sentinel-approvals' },
    language: { type: 'string', default: 'en' },
  },
});
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const port = Number(values.port);
const url = `http://localhost:${port}`;
const work = `/tmp/sentinel-e2e/${port}`;
const repo = join(work, 'shop');
const bundle = join(ROOT, `dist.tmp-e2e-${port}`);
const applied = () => (existsSync(join(repo, 'applied.log')) ? readFileSync(join(repo, 'applied.log'), 'utf8') : '');

const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` ${JSON.stringify(detail)}`}`);
  if (!ok) process.exitCode = 1;
};

const TOFU = `#!/bin/sh
case "$1" in
  plan)
    printf '\\n  # aws_lambda_function.api will be updated in-place\\n  ~ source_code_hash = "k3J" -> "x9Q"\\n'
    printf '\\n  # aws_s3_object.old will be destroyed\\n  - key = "old.html"\\n\\nPlan: 0 to add, 1 to change, 1 to destroy.\\n'
    echo plan > "$2";;
  apply) for i in 1 2 3 4 5 6; do echo "aws_lambda_function.api: Still modifying... [$i s elapsed]"; sleep 0.3; done
    cat "$2" >> applied.log; echo 'Apply complete! Resources: 0 added, 1 changed, 1 destroyed.';;
  publish) echo published >> applied.log; echo published;;
esac
`;

rmSync(work, { recursive: true, force: true });
for (const dir of [values.shots, join(work, 'data'), join(work, 'home'), repo]) mkdirSync(dir, { recursive: true });
writeFileSync(join(repo, 'tofu'), TOFU);
writeFileSync(join(repo, '.gitignore'), 'applied.log\n');
chmodSync(join(repo, 'tofu'), 0o755);
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { stdio: 'pipe' });
git('init', '-q', '-b', 'main');
git('add', '.');
git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'feat: faster search');
const actions = {
  shop: {
    name: 'Shop',
    dir: repo,
    branch: 'main',
    prepare: [['./tofu', 'plan', '{plan}']],
    run: [
      ['./tofu', 'apply', '{plan}'],
      ['./tofu', 'publish'],
    ],
  },
};
writeFileSync(
  join(work, 'config.local.json'),
  JSON.stringify({
    ...{ port, speechPort: port + 1, home: join(work, 'home'), language: values.language },
    terminal: { enabled: true },
    approvals: { actions },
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

/** What the brain's tool does. */
const ask = () =>
  fetch(`http://127.0.0.1:${port}/api/approvals`, { method: 'POST', body: JSON.stringify({ action: 'shop' }) });

let browser;
try {
  await new Promise((resolve, reject) => {
    server.stdout.on('data', d => String(d).includes('READY') && resolve());
    server.on('exit', code => reject(new Error(`the server exited with ${code}`)));
  });
  browser = await chromium.launch({ channel: 'chromium' });
  const errors = [];
  const main = page => page.locator('.apprButtons button.main');
  const state = (page, name) => page.locator(`.apprState.${name}`).waitFor({ timeout: 10_000 });
  const shot = (page, name) => page.screenshot({ path: join(values.shots, `${name}.png`) });
  const addDevice = async page => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    const options = { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true };
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: { ...options, isUserVerified: true, automaticPresenceSimulation: true },
    });
    const verified = isUserVerified => cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified });
    return { cdp, authenticatorId, verified };
  };
  const open = async (context, address, setup = async () => {}) => {
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await setup(page);
    await page.goto(address);
    await page.waitForFunction(() => !document.getElementById('terminalLink').hidden);
    return page;
  };

  const desk = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await open(desk, `${url}/?preview&desktop`);
  const device = await addDevice(page);

  await ask();
  await state(page, 'waiting');
  await main(page).waitFor();
  await shot(page, 'no-key');
  await main(page).click();
  await page.locator('.termButtons button').first().click();
  await page.locator('.termPasskeys').waitFor();
  await page.click('.termClose');
  await page.locator('.apprButtons button').first().click();
  await main(page).waitFor();
  await page.waitForTimeout(300);
  const commands = await page.locator('.appr li code').allInnerTexts();
  const [planned, applies] = commands.map(c => c.split(' ').at(-1));
  check('the window shows the commands with the same plan', commands.length === 3 && planned === applies, commands);
  check('a removal stands out', (await page.locator('.apprSummary .loss').count()) === 1);
  check('nothing has run yet', applied() === '');
  await shot(page, 'waiting');

  await device.verified(false);
  await main(page).click();
  await page.waitForFunction(() => document.querySelector('.apprButtons .main:not(:disabled)'));
  check('without Touch ID nothing starts', applied() === '' && (await page.locator('.apprNote').innerText()) !== '');
  await shot(page, 'cancelled');
  await device.verified(true);
  await main(page).click();
  await state(page, 'running');
  await page.locator('.apprOutput', { hasText: '[3 s elapsed]' }).waitFor();
  check('the output comes while the command runs', applied() === '');
  await shot(page, 'running');
  await page.click('.apprClose');
  check('a hidden window leaves a strip', await page.locator('.apprStrip').isVisible());
  await shot(page, 'strip');
  await page.click('.apprStrip');
  await state(page, 'done');
  check('it applied that plan and went on', applied() === 'plan\npublished\n', applied());
  await shot(page, 'done');

  const enclave = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const home = `http://127.0.0.1:${port}`;
  const signed = (purpose, challenge) =>
    sign(
      'sha256',
      Buffer.from(['sentinel-terminal-v1', purpose, home, challenge].join('\n')),
      enclave.privateKey
    ).toString('base64');
  const post = async (path, body) =>
    (
      await fetch(`${home}/api/terminal/${path}`, {
        method: 'POST',
        headers: { origin: home },
        body: JSON.stringify(body),
      })
    ).json();
  const { challenge } = await post('touch-id/enrol/start', {});
  const publicKey = enclave.publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
  const key = { publicKey, key: Buffer.alloc(300, 7).toString('base64'), signature: signed('enrol', challenge) };
  await post('touch-id/enrol/finish', { challenge, key });
  let named = '';
  const app = await open(desk, `${home}/?preview&desktop`, async p => {
    await p.exposeFunction('testApprove', (_, c, name) => {
      named = name;
      return { signature: signed('approve', c) };
    });
    await p.addInitScript(() => {
      window.sentinelDesktop = {
        onToggleTalk() {},
        talking() {},
        terminal: {
          touchIdWorks: async () => true,
          approve: window.testApprove,
          recall: async () => null,
          remember() {},
        },
      };
    });
  });
  await ask();
  await state(app, 'waiting');
  await main(app).waitFor();
  await shot(app, 'touch-id');
  await main(app).click();
  await state(app, 'done');
  check('Touch ID approves in the desktop app and names the action', named === 'Shop', named);
  await app.close();

  const plainApp = await open(desk, `${home}/?preview&desktop`);
  await ask();
  await state(plainApp, 'waiting');
  const [tab] = await Promise.all([desk.waitForEvent('page'), main(plainApp).click()]);
  await tab.waitForURL(`${url}/**`);
  await state(tab, 'waiting');
  check('127.0.0.1 leads to the same request at localhost', true);
  await tab.close();
  await plainApp.close();

  const { credentials } = await device.cdp.send('WebAuthn.getCredentials', { authenticatorId: device.authenticatorId });
  const { defaultBrowserType: _engine, ...iphone } = devices['iPhone 14'];
  const context = await browser.newContext(iphone);
  const phone = await open(context, `${url}/?mobile`);
  const own = await addDevice(phone);
  for (const credential of credentials)
    await own.cdp.send('WebAuthn.addCredential', { authenticatorId: own.authenticatorId, credential });
  await state(phone, 'waiting');
  await main(phone).waitFor();
  await shot(phone, 'phone');
  const box = await main(phone).boundingBox();
  const { width, height } = iphone.viewport;
  check('phone: the button is in sight', box.y + box.height <= height && box.x + box.width <= width, box);
  const wide = await phone.evaluate(() => document.querySelector('.apprBody').scrollWidth > innerWidth);
  check('phone: nothing sticks out', !wide);
  await phone.locator('.apprBody').evaluate(el => el.scrollTo(0, el.scrollHeight));
  await shot(phone, 'phone-plan');
  await main(phone).tap();
  await state(phone, 'done');
  await state(page, 'done');
  check('phone: approving shows everywhere', applied() === 'plan\npublished\n'.repeat(3), applied());

  await ask();
  await state(phone, 'waiting');
  await phone.locator('.apprButtons button:not(.main)').tap();
  await state(phone, 'declined');
  await state(page, 'declined');
  check('a refusal runs nothing', applied() === 'plan\npublished\n'.repeat(3), applied());
  check('and the next request has to wait', (await ask()).status === 400);
  check('no errors in the pages', errors.length === 0, errors);
} catch (e) {
  check('finished', false, e.message);
} finally {
  await browser?.close();
  server.removeAllListeners('exit');
  server.kill('SIGTERM');
  rmSync(bundle, { recursive: true, force: true });
}
