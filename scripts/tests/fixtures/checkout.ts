import { cpSync, mkdirSync, mkdtempSync, realpathSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const SCRIPTS = [
  'locale.sh',
  'ensure-build.sh',
  'ensure-build.mjs',
  'language.mjs',
  'messages.mjs',
  'server-process.mjs',
  'start-server.mjs',
  'autostart.mjs',
  'keep-running.mjs',
  'locales',
  'platform',
];

/** A server that only answers, says how it was started, and ends with 0 on SIGTERM like the real one. */
const SERVER = `const http = require('node:http');
console.log('server ' + process.pid + ' supervisor=' + (process.env.SENTINEL_SUPERVISOR || 'none') + ' path=' + process.env.PATH);
http.createServer((q, r) => r.end('[]')).listen(Number(process.env.FAKE_PORT), '127.0.0.1')
  .on('error', e => { console.log('server error ' + e.code); process.exit(1); });
process.on('SIGTERM', () => process.exit(0));
`;
const SDK = `exports.config = { port: Number(process.env.FAKE_PORT), speechPort: Number(process.env.FAKE_SPEECH_PORT) };
exports.platform = { notify: () => {} };
`;

export const freePort = () =>
  new Promise<number>(resolve => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as AddressInfo;
      s.close(() => resolve(port));
    });
  });

export async function until(check: () => boolean | Promise<boolean>) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return true;
    await sleep(100);
  }
  return false;
}

export const answers = (port: string | undefined) =>
  fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1000) }).then(
    () => true,
    () => false
  );

export function put(root: string, path: string, text: string, at?: Date) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
  if (at) utimesSync(join(root, path), at, at);
}

/** A temporary checkout with the real commands and a built stand-in of the server, in a folder called `name`. */
export function makeCheckout(name = 'sentinel') {
  const root = join(realpathSync(mkdtempSync(join(tmpdir(), 'sentinel-restart-'))), name);
  for (const script of SCRIPTS)
    cpSync(join(REPO, 'scripts', script), join(root, 'scripts', script), { recursive: true });
  cpSync(join(REPO, 'bin'), join(root, 'bin'), { recursive: true });
  put(root, 'package-lock.json', '{}', new Date('2026-01-01'));
  put(root, 'node_modules/.package-lock.json', '{}');
  put(root, 'dist/server/index.js', SERVER);
  put(root, 'dist/server/sdk.js', SDK);
  put(root, 'dist/BUILD', '', new Date(Date.now() + 86_400_000));
  return root;
}
