// Compares two capture folders (e2e/capture.mjs): pixels, DOM and computed styles per scene.
//
//   node e2e/compare.mjs /tmp/sentinel-e2e/shots/base /tmp/sentinel-e2e/shots/new [--diff-out <dir>]
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { chromium } from 'playwright-core';

const { positionals, values } = parseArgs({ allowPositionals: true, options: { 'diff-out': { type: 'string' } } });
const [A, B] = positionals;
const diffOut = values['diff-out'];
if (diffOut) mkdirSync(diffOut, { recursive: true });

const scenes = readdirSync(A)
  .filter(f => f.endsWith('.png'))
  .map(f => f.slice(0, -4));
const browser = await chromium.launch();
const page = await browser.newPage();

/** Counts pixels whose colour differs by more than a small tolerance; optionally writes a diff image. */
async function pixelDiff(a, b) {
  const toUrl = p => 'data:image/png;base64,' + readFileSync(p).toString('base64');
  return page.evaluate(
    async ([ua, ub, wantImage]) => {
      const load = src => new Promise(r => Object.assign(new Image(), { src, onload: e => r(e.target) }));
      const [ia, ib] = await Promise.all([load(ua), load(ub)]);
      if (ia.width !== ib.width || ia.height !== ib.height) return { size: true, count: -1 };
      const c = new OffscreenCanvas(ia.width, ia.height);
      const ctx = c.getContext('2d');
      ctx.drawImage(ia, 0, 0);
      const da = ctx.getImageData(0, 0, c.width, c.height);
      ctx.drawImage(ib, 0, 0);
      const db = ctx.getImageData(0, 0, c.width, c.height);
      let count = 0;
      for (let i = 0; i < da.data.length; i += 4) {
        const d =
          Math.abs(da.data[i] - db.data[i]) +
          Math.abs(da.data[i + 1] - db.data[i + 1]) +
          Math.abs(da.data[i + 2] - db.data[i + 2]);
        if (d > 24) {
          count++;
          db.data[i] = 255;
          db.data[i + 1] = 0;
          db.data[i + 2] = 255;
        }
      }
      let image = null;
      if (wantImage && count) {
        ctx.putImageData(db, 0, 0);
        const blob = await c.convertToBlob();
        image = await new Promise(r => {
          const fr = new FileReader();
          fr.onload = () => r(String(fr.result).split(',')[1]);
          fr.readAsDataURL(blob);
        });
      }
      return { count, total: da.data.length / 4, image };
    },
    [toUrl(a), toUrl(b), !!diffOut]
  );
}

const normalizeDom = html =>
  html
    .replace(/data-id="[^"]*"/g, 'data-id=""')
    .replace(/chunks\/scene-[A-Z0-9]+\.js/g, 'chunks/scene.js')
    .replace(/<time>[^<]*<\/time>/g, '<time></time>')
    .replace(/(<div class="alabel[^"]*") style="[^"]*"/g, '$1')
    .replace('src="/app.js"', 'src="/main.js"')
    .replace(/fake-worker-\w+/g, 'fake-worker');

let problems = 0;
for (const s of scenes) {
  const out = [];
  if (!existsSync(join(B, `${s}.png`))) {
    console.log(`${s}: missing in ${B}`);
    problems++;
    continue;
  }
  const px = await pixelDiff(join(A, `${s}.png`), join(B, `${s}.png`));
  if (px.count) out.push(px.size ? 'different size' : `${px.count} px (${((px.count / px.total) * 100).toFixed(3)}%)`);
  if (px.image) writeFileSync(join(diffOut, `${s}.diff.png`), Buffer.from(px.image, 'base64'));
  const domA = join(A, `${s}.dom.html`);
  if (existsSync(domA)) {
    if (normalizeDom(readFileSync(domA, 'utf8')) !== normalizeDom(readFileSync(join(B, `${s}.dom.html`), 'utf8')))
      out.push('DOM differs');
    const sa = JSON.parse(readFileSync(join(A, `${s}.styles.json`), 'utf8'));
    const sb = JSON.parse(readFileSync(join(B, `${s}.styles.json`), 'utf8'));
    const diffs = [];
    for (const [path, style] of Object.entries(sa)) {
      if (path.startsWith('body>div#labels')) continue;
      const other = sb[path];
      if (!other) {
        diffs.push(`${path}: missing`);
        continue;
      }
      for (const [k, v] of Object.entries(style)) if (other[k] !== v) diffs.push(`${path} ${k}: ${v} → ${other[k]}`);
    }
    for (const path of Object.keys(sb)) if (!sa[path]) diffs.push(`${path}: extra`);
    if (diffs.length) out.push(`${diffs.length} style differences\n    ${diffs.slice(0, 8).join('\n    ')}`);
  }
  if (out.length) problems++;
  console.log(`${s}: ${out.length ? out.join('; ') : 'identical'}`);
}
await browser.close();
console.log(problems ? `${problems} of ${scenes.length} scenes differ` : `all ${scenes.length} scenes identical`);
process.exit(problems ? 1 : 0);
