// Renders assets/*.png and icon.ico from the logo in packages/web/public/brand. Run it after changing the logo.
//
//   npx playwright-core install chromium    once
//   npm run icons -w @sentinel/desktop
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright-core';

const file = path => fileURLToPath(new URL(path, import.meta.url));
const logo = readFileSync(file('../../web/public/brand/logo.svg'), 'utf8');
const fill = 'position:absolute;inset:0;width:100%;height:100%';

/** The bare logo, cropped to the ring so it stays readable at 18 points. */
const tray = dot =>
  `<div style="${fill}">${logo.replace('0 0 120 120', '8 8 104 104')}</div>${
    dot
      ? '<i style="position:absolute;right:0;bottom:0;width:42%;height:42%;border-radius:50%;background:#ff3b5c"></i>'
      : ''
  }`;
/** The logo on a dark rounded square with the margins of a macOS app icon. */
const icon = `<div style="position:absolute;inset:9.8%;border-radius:22.5%;background:radial-gradient(circle at 50% 40%,#1a1140,#04030b 75%)">
  <div style="position:absolute;inset:7%">${logo}</div></div>`;

const browser = await chromium.launch();
async function render(name, size, body) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:100%;height:100%}</style>${body}`);
  await page.evaluate(() =>
    document.querySelectorAll('svg').forEach(svg => {
      svg.pauseAnimations();
      svg.setCurrentTime(2);
    })
  );
  const png = await page.screenshot({ ...(name && { path: file(`../assets/${name}.png`) }), omitBackground: true });
  await page.close();
  return png;
}

/** A Windows icon: a list of sizes in front of PNG images. */
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  for (const [i, { size, png }] of images.entries()) {
    const at = 6 + 16 * i;
    head.writeUInt8(size % 256, at);
    head.writeUInt8(size % 256, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  }
  return Buffer.concat([head, ...images.map(i => i.png)]);
}

for (const [suffix, size] of [
  ['', 18],
  ['@2x', 36],
]) {
  await render(`tray${suffix}`, size, tray(false));
  await render(`tray-talking${suffix}`, size, tray(true));
}
await render('icon', 1024, icon);
const sizes = [];
for (const size of [16, 32, 48, 256]) sizes.push({ size, png: await render('', size, icon) });
writeFileSync(file('../assets/icon.ico'), ico(sizes));
await browser.close();
