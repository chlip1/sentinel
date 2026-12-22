// Captures screenshots, DOM and computed styles of a running Sentinel (desktop in Chromium, iPhone in WebKit or, where WebKit cannot start, emulated in Chromium).
//
//   node e2e/capture.mjs --url http://127.0.0.1:7890 --out /tmp/sentinel-e2e/shots/new [--live] [--device desktop|phone]
//
// SENTINEL_E2E_LANGUAGE=en captures an English instance.
//
// Without --live the page is frozen for comparison: timers off, animations paused, the 3D scene and clocks hidden.
// Frames are drawn a few times a second then, since software rendering of the hidden scene slows everything down.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { chromium, devices, webkit } from 'playwright-core';

import text from './fixtures/locales/index.mjs';

const { values } = parseArgs({
  options: {
    url: { type: 'string' },
    out: { type: 'string' },
    live: { type: 'boolean', default: false },
    only: { type: 'string' },
    device: { type: 'string' },
  },
});
const LOCALE = process.env.SENTINEL_E2E_LANGUAGE === 'en' ? 'en-GB' : 'pl-PL';
const BASE = values.url;
const OUT = values.out;
mkdirSync(OUT, { recursive: true });

const FREEZE_CSS = `
*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }
#scene, .labels { visibility: hidden !important; }
`;

/** Replaces text that depends on the wall clock, so two runs minutes apart render the same. */
const STABILIZE = text => {
  document.querySelectorAll('svg').forEach(svg => {
    svg.pauseAnimations?.();
    svg.setCurrentTime?.(0);
  });
  const set = (sel, text) => document.querySelectorAll(sel).forEach(el => (el.textContent = text));
  set('.clock', '');
  set('.alabel .act', '');
  set('#team .state', '');
  document.querySelectorAll('[data-stop]').forEach(el => (el.dataset.stop = 'id'));
  set('.acTime', '00:00');
  set('.worklog time', '00:00:00');
  set('.reminders time', '00:00');
  set('.history .who', text.historyStamp);
  set('#modalBody h3 span', text.agentTaskStamp);
  const ack = document.querySelector('#reply .msg p');
  if (ack && text.acks.includes(ack.textContent.trim())) ack.textContent = text.acks[0];
  document.querySelectorAll('.acRing .sec').forEach(el => (el.style.strokeDasharray = '0 60'));
};

const DUMP = () => {
  const PROPS = [
    'display',
    'position',
    'top',
    'right',
    'bottom',
    'left',
    'width',
    'height',
    'margin',
    'padding',
    'color',
    'background-color',
    'background-image',
    'border',
    'border-radius',
    'box-shadow',
    'font-family',
    'font-size',
    'font-weight',
    'line-height',
    'letter-spacing',
    'text-transform',
    'text-align',
    'opacity',
    'visibility',
    'z-index',
    'transform',
    'flex',
    'flex-direction',
    'align-items',
    'justify-content',
    'gap',
    'grid-template-columns',
    'overflow',
    'white-space',
    'filter',
    'backdrop-filter',
    'clip-path',
    'mask-image',
    'pointer-events',
    'cursor',
    'outline',
    'content',
  ];
  const out = {};
  const walk = (el, path) => {
    const cs = getComputedStyle(el);
    const style = {};
    for (const p of PROPS) style[p] = cs.getPropertyValue(p);
    for (const pseudo of ['::before', '::after']) {
      const ps = getComputedStyle(el, pseudo);
      if (ps.content && ps.content !== 'none') for (const p of PROPS) style[pseudo + p] = ps.getPropertyValue(p);
    }
    const r = el.getBoundingClientRect();
    style.rect = [r.x, r.y, r.width, r.height].map(v => Math.round(v * 10) / 10).join(',');
    out[path] = style;
    [...el.children].forEach((c, i) => walk(c, `${path}>${c.tagName.toLowerCase()}${c.id ? '#' + c.id : ''}:${i}`));
  };
  walk(document.body, 'body');
  return out;
};

async function shoot(page, name, { stabilize = true } = {}) {
  if (values.only && !name.includes(values.only)) return;
  await page.waitForTimeout(values.live ? 900 : 500);
  if (values.live) {
    await page.screenshot({ path: join(OUT, `${name}.png`) });
    return;
  }
  if (stabilize) await page.evaluate(STABILIZE, text);
  writeFileSync(join(OUT, `${name}.dom.html`), await page.evaluate(() => document.body.outerHTML));
  writeFileSync(join(OUT, `${name}.styles.json`), JSON.stringify(await page.evaluate(DUMP)));
  if (stabilize) await page.evaluate(STABILIZE, text);
  await page.screenshot({ path: join(OUT, `${name}.png`) });
}

async function open(browser, context, query) {
  const page = await context.newPage();
  page.on('pageerror', e => console.error(`[pageerror] ${e.message}`));
  if (!values.live) {
    await page.addInitScript(() => {
      window.setInterval = () => 0;
      const nextFrame = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = draw => setTimeout(() => nextFrame(draw), 200);
    });
  }
  await page.goto(`${BASE}/${query}`);
  await page.evaluate(() => document.fonts.ready);
  if (!values.live) await page.addStyleTag({ content: FREEZE_CSS });
  await page.waitForTimeout(1200);
  return page;
}

async function desktop() {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({
    viewport: { width: 1512, height: 945 },
    deviceScaleFactor: 1,
    locale: LOCALE,
    timezoneId: 'Europe/Warsaw',
  });
  let page = await open(browser, context, '');
  await page.waitForSelector('#wake.ready');
  await shoot(page, 'd01-gate');
  await page.close();

  page = await open(browser, context, '?preview&hud');
  await page.waitForSelector('#labels .alabel.busy', { state: 'attached' });
  await shoot(page, 'd02-main-hud');
  await page.click('#hudClose');
  await shoot(page, 'd03-main');
  for (const tab of ['habits', 'proj', 'work', 'notes']) {
    await page.click(`#tabs [data-tab="${tab}"]`);
    await page.waitForTimeout(400);
    await shoot(page, `d04-tab-${tab}`);
  }
  await page.click('#notes li');
  await shoot(page, 'd05-note-open');
  await page.click('#hudClose');
  await page.click('#tabs [data-tab="proj"]');
  await page.click('#projsel [data-proj="beta"]');
  await page.waitForTimeout(400);
  await shoot(page, 'd06-proj-beta');
  await page.click('#tabs [data-tab="todo"]');
  for (const tab of ['alloc', 'btc', 'stats']) {
    await page.click(`#ltabs [data-ltab="${tab}"]`);
    await shoot(page, `d07-left-${tab}`);
  }
  await page.click('#ltabs [data-ltab="pos"]');
  await page.click('#sortbar [data-sort="day"]');
  await page.click('#positions .pos');
  if (await page.isVisible('#modal')) await page.waitForSelector('.pcSection');
  await shoot(page, 'd08-pos-open');
  if (await page.isVisible('#modal')) await page.click('#modalClose');
  await page.click('#settingsBtn');
  await shoot(page, 'd09-settings');
  await page.mouse.click(760, 400);
  await page.keyboard.press('Meta+k');
  await shoot(page, 'd10-palette');
  await page.keyboard.type('test');
  await shoot(page, 'd11-palette-query');
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('h');
  await page.waitForTimeout(500);
  await shoot(page, 'd12-history');
  await page.click('#drawerClose');
  await page.click('#agentDeck .acard');
  await page.waitForTimeout(600);
  await shoot(page, 'd13-agent-modal');
  await page.click('#modalClose');
  await page.fill('#input', text.toolsQuestion);
  await page.press('#input', 'Enter');
  await page.waitForTimeout(1800);
  await shoot(page, 'd14-reply');
  await page.close();
  await browser.close();
}

async function phone() {
  const browser = await webkit.launch().catch(e => {
    console.warn(`WebKit unavailable (${e.message.split('\n')[0]}), emulating the iPhone in Chromium`);
    return chromium.launch();
  });
  const { defaultBrowserType: _engine, ...iphone } = devices['iPhone 14'];
  const context = await browser.newContext({
    ...iphone,
    deviceScaleFactor: 2,
    locale: LOCALE,
    timezoneId: 'Europe/Warsaw',
  });
  let page = await open(browser, context, '');
  await page.waitForSelector('#wake.ready');
  await shoot(page, 'm01-gate');
  await page.close();

  page = await open(browser, context, '?preview');
  await shoot(page, 'm02-talk');
  const nav = async m => {
    const direct = await page.$(`#mnav [data-m="${m}"]`);
    if (direct) await direct.click();
    else {
      await page.click('#mnav [data-m="more"]');
      await page.waitForTimeout(200);
      await page.click(`#mmore [data-m="${m}"]`);
    }
    await page.waitForTimeout(400);
  };
  for (const m of ['todo', 'worth', 'habits']) {
    await nav(m);
    await shoot(page, `m03-${m}`);
    if (m === 'worth' && (await page.$('#positions .pos[role="button"]'))) {
      await page.click('#positions .pos');
      await page.waitForSelector('.pcSection');
      await shoot(page, 'm03-worth-card');
      await page.click('#modalClose');
    }
  }
  if (await page.$('#mnav [data-m="more"]')) {
    await page.click('#mnav [data-m="more"]');
    await shoot(page, 'm04-more');
    await page.mouse.click(195, 120);
  }
  for (const m of ['proj', 'work', 'notes']) {
    await nav(m);
    await shoot(page, `m05-${m}`);
  }
  await nav('talk');
  await page.click('#settingsBtn');
  await shoot(page, 'm06-settings');
  await page.click('#settingsBtn');
  await page.click('#agentDeck .acard');
  await page.waitForTimeout(600);
  await shoot(page, 'm07-agent-modal');
  await page.click('#modalClose');
  await page.fill('#input', text.toolsQuestion);
  await page.press('#input', 'Enter');
  await page.waitForTimeout(1800);
  await shoot(page, 'm08-reply');
  await page.close();

  page = await open(browser, context, '?preview&hud');
  await shoot(page, 'm09-hud');
  await page.close();
  await browser.close();
}

if (values.device !== 'phone') await desktop();
if (values.device !== 'desktop') await phone();
console.log(`captured into ${OUT}`);
