// Renders public/icons/*.png for the web app manifest from public/brand/logo.svg. Run it after changing the logo.
//
//   npx playwright-core install chromium    once
//   npm run icons -w @sentinel/web
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright-core';

const file = path => fileURLToPath(new URL(`../public/${path}`, import.meta.url));
const logo = readFileSync(file('brand/logo.svg'), 'utf8');
mkdirSync(file('icons'), { recursive: true });

const browser = await chromium.launch();
/** The logo on an opaque background; `margin` keeps a maskable icon inside the circle Android may cut out. */
async function render(name, size, margin) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(
    `<style>body{margin:0;background:radial-gradient(circle at 50% 40%,#1a1140,#04030b 75%)}
    div{position:absolute;inset:${margin}%}svg{display:block;width:100%;height:100%}</style><div>${logo}</div>`
  );
  await page.evaluate(() => {
    const svg = document.querySelector('svg');
    svg.pauseAnimations();
    svg.setCurrentTime(2);
  });
  await page.screenshot({ path: file(`icons/${name}.png`) });
  await page.close();
}
await render('icon-192', 192, 4);
await render('icon-512', 512, 4);
await render('maskable-512', 512, 14);
await browser.close();
