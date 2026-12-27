// Builds dist/ (server, MCP server, window) from the TypeScript sources.
//
//   node scripts/build.mjs            typecheck, bundle into a temporary folder, then swap it in as dist/
//   node scripts/build.mjs --no-check bundle without the typecheck
//
// The running Sentinel serves dist/web and starts dist/mcp, so dist/ is replaced only after a complete build:
// a failed typecheck or bundle leaves the previous dist/ untouched.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST = join(ROOT, 'dist');
const TMP = join(ROOT, `dist.tmp-${process.pid}`);
const OLD = join(ROOT, `dist.old-${process.pid}`);
const PROJECTS = [
  'shared/protocol',
  'shared/locales',
  'packages/server',
  'packages/mcp',
  'packages/web',
  'packages/web/worker',
];

/** Bundles our own code (and @shared/*); leaves npm packages as imports resolved from node_modules. */
const externalPackages = {
  name: 'external-packages',
  setup(b) {
    b.onResolve({ filter: /^[^./]/ }, args =>
      args.path.startsWith('@shared/') || args.kind === 'entry-point' ? undefined : { path: args.path, external: true }
    );
  },
};

/** Loads the texts for the static files from the TypeScript sources. */
async function loadLocale() {
  const { outputFiles } = await build({
    entryPoints: ['shared/locales/src/index.ts'],
    absWorkingDir: ROOT,
    bundle: true,
    write: false,
    format: 'esm',
    logLevel: 'warning',
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`);
}

/** Fills `{{section.key}}` in the stylesheets. */
const filledStyles = fill => ({
  name: 'filled-styles',
  setup(b) {
    b.onLoad({ filter: /\.css$/ }, args => ({ contents: fill(readFileSync(args.path, 'utf8')), loader: 'css' }));
  },
});

function typecheck() {
  // TypeScript 7 is installed as @typescript/native; the `typescript` name holds the TypeScript 6 API for typescript-eslint.
  const tsc = join(ROOT, 'node_modules', '@typescript', 'native', 'bin', 'tsc');
  const options = { stdio: 'inherit', windowsHide: true };
  for (const p of PROJECTS) execFileSync(process.execPath, [tsc, '-p', join(ROOT, p, 'tsconfig.json')], options);
}

/**
 * Marks the pages with a hash of all window files and leaves it in build.txt for the server. A phone keeps an old page
 * alive for days; when the server's hash differs, that page knows it should reload.
 */
function stampBuild(web) {
  const files = readdirSync(web, { recursive: true, withFileTypes: true })
    .filter(f => f.isFile())
    .map(f => join(f.parentPath, f.name))
    .sort();
  const hash = createHash('sha256');
  for (const f of files) hash.update(relative(web, f)).update(readFileSync(f));
  const id = hash.digest('hex').slice(0, 12);
  const empty = '<meta name="sentinel-build" content="">';
  for (const f of files.filter(f => f.endsWith('index.html'))) {
    const page = readFileSync(f, 'utf8');
    if (!page.includes(empty)) throw new Error(`No build mark in ${relative(web, f)}`);
    writeFileSync(f, page.replace(empty, empty.replace('""', `"${id}"`)));
  }
  writeFileSync(join(web, 'build.txt'), `${id}\n`);
}

/** The page and the stylesheet are built once per language: the default one in web/, the others in web/locales/<code>. */
async function bundle(out) {
  const { DEFAULT_LANGUAGE, fillTemplate, LOCALES } = await loadLocale();
  const node = {
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    plugins: [externalPackages],
    logLevel: 'warning',
  };
  await build({
    ...node,
    entryPoints: {
      index: 'packages/server/src/index.ts',
      sdk: 'packages/server/src/sdk.ts',
      'chrome-guard': 'packages/server/src/brain/chrome-guard.ts',
    },
    outdir: join(out, 'server'),
    absWorkingDir: ROOT,
  });
  await build({
    ...node,
    entryPoints: { index: 'packages/mcp/src/index.ts' },
    outdir: join(out, 'mcp'),
    absWorkingDir: ROOT,
  });
  await build({
    entryPoints: { main: 'packages/web/src/main.ts', unlock: 'packages/web/src/terminal/unlock-page.ts' },
    outdir: join(out, 'web'),
    absWorkingDir: ROOT,
    bundle: true,
    splitting: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    chunkNames: 'chunks/[name]-[hash]',
    external: ['three', 'three/*', '/vendor/*'],
    logLevel: 'warning',
  });
  await build({
    entryPoints: { sw: 'packages/web/worker/sw.ts' },
    outdir: join(out, 'web'),
    absWorkingDir: ROOT,
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    logLevel: 'warning',
  });
  const page = readFileSync(join(ROOT, 'packages/web/index.html'), 'utf8');
  const unlock = readFileSync(join(ROOT, 'packages/web/unlock.html'), 'utf8');
  const manifest = readFileSync(join(ROOT, 'packages/web/manifest.webmanifest'), 'utf8');
  for (const [code, { pageText }] of Object.entries(LOCALES)) {
    const fill = source => fillTemplate(source, pageText);
    const dir = code === DEFAULT_LANGUAGE ? join(out, 'web') : join(out, 'web/locales', code);
    await build({
      entryPoints: { style: 'packages/web/src/styles/index.css' },
      outdir: dir,
      absWorkingDir: ROOT,
      bundle: true,
      target: 'es2022',
      external: ['/vendor/*'],
      plugins: [filledStyles(fill)],
      logLevel: 'warning',
    });
    writeFileSync(join(dir, 'index.html'), fill(page));
    writeFileSync(join(dir, 'unlock.html'), fill(unlock));
    writeFileSync(join(dir, 'manifest.webmanifest'), fill(manifest));
  }
  cpSync(join(ROOT, 'packages/web/public'), join(out, 'web'), { recursive: true });
  stampBuild(join(out, 'web'));
  writeFileSync(join(out, 'BUILD'), `${new Date().toISOString()}\n`);
}

/** On Windows an antivirus or an open file may hold the folder for a moment. */
async function rename(from, to, tries = 20) {
  try {
    renameSync(from, to);
  } catch (e) {
    if (tries <= 1 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
    await sleep(250);
    await rename(from, to, tries - 1);
  }
}

const check = !process.argv.includes('--no-check');
try {
  if (check) typecheck();
  rmSync(TMP, { recursive: true, force: true });
  mkdirSync(TMP, { recursive: true });
  await bundle(TMP);
} catch (e) {
  rmSync(TMP, { recursive: true, force: true });
  console.error(`Build failed, dist/ unchanged${e?.message ? `: ${e.message.split('\n')[0]}` : ''}`);
  process.exit(1);
}
if (existsSync(DIST)) await rename(DIST, OLD);
await rename(TMP, DIST);
rmSync(OLD, { recursive: true, force: true, maxRetries: 10 });
console.log('Build ready: dist/');
