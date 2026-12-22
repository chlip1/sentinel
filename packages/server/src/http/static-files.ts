import { readFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import { extname, join, normalize } from 'node:path';

import { language } from '@shared/locales';

const MIME: Record<string, string> = {
  '.woff2': 'font/woff2',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.onnx': 'application/octet-stream',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

/** Nobody may put the window in a frame and trick the owner into clicking or typing there. */
const NO_FRAMES = { 'content-security-policy': "frame-ancestors 'none'" };
const isPage = (file: string) => extname(file) === '.html';

/** URL prefix → folder. The first folder that has the file wins; nothing outside a folder is ever served. */
export type StaticMounts = [prefix: string, dir: string | (() => string)][];

/** The page and its stylesheet come from `locales/<code>`, or from the window's folder in the default language. */
export function staticMounts(root: string, webDir: string): StaticMounts {
  const modules = join(root, 'node_modules');
  return [
    ['/vendor/vad/', join(modules, '@ricky0123', 'vad-web', 'dist')],
    ['/vendor/ort/', join(modules, 'onnxruntime-web', 'dist')],
    ['/vendor/three/', join(modules, 'three')],
    ['/vendor/fonts/', join(modules, '@fontsource')],
    ['/', () => join(webDir, 'locales', language.code)],
    ['/', webDir],
  ];
}

/** The hash the build stored with the window files, read each time, as a build may replace them under the server. */
export function readWebBuild(webDir: string): string | null {
  try {
    return readFileSync(join(webDir, 'build.txt'), 'utf8').trim() || null;
  } catch {
    return null;
  }
}

/** Serves the file and resolves to `true`, or `false` when no mount has it. */
export async function serveStatic(mounts: StaticMounts, res: ServerResponse, path: string): Promise<boolean> {
  for (const [prefix, folder] of mounts) {
    if (!path.startsWith(prefix)) continue;
    const dir = typeof folder === 'string' ? folder : folder();
    const rel = path.slice(prefix.length) || 'index.html';
    const file = normalize(join(dir, rel));
    if (!file.startsWith(dir)) break;
    try {
      const s = await stat(file);
      if (!s.isFile()) continue;
      const type = MIME[extname(file)] || 'application/octet-stream';
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache', ...(isPage(file) && NO_FRAMES) });
      res.end(await readFile(file));
      return true;
    } catch {
      continue;
    }
  }
  return false;
}
