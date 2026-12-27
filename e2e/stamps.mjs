// Draws the pictures of the review stamps for GitHub: every assets/stamps/*.svg as a PNG three times its size, on a transparent background.
//
//   node e2e/stamps.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright-core';

const DIR = fileURLToPath(new URL('../assets/stamps', import.meta.url));
const SIZE = { width: 280, height: 208 };

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: SIZE, deviceScaleFactor: 3 });
await Promise.all(
  readdirSync(DIR)
    .filter(file => file.endsWith('.svg'))
    .map(async file => {
      const page = await context.newPage();
      const svg = readFileSync(join(DIR, file), 'utf8');
      await page.setContent(`<style>body { margin: 0 } svg { display: block }</style>${svg}`);
      await page.screenshot({ path: join(DIR, file.replace(/svg$/, 'png')), omitBackground: true });
    })
);
await browser.close();
