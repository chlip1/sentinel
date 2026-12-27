// The server for e2e/terminal.mjs, bundled from the sources. The system is a stand-in: passkeys stay in memory and the
// administrator agrees after a moment, unless GET /refuse was called on port + 2. The real server has no such switch.
import { createServer } from 'node:http';
import { join } from 'node:path';

import { createApp } from '../../packages/server/src/app/create-app';
import { DATA, loadConfig, ROOT } from '../../packages/server/src/config';

const work = join(DATA, '..');
const config = loadConfig(work, null);
let passkeys = [];
let prompt = null;
let refuse = false;

const host = {
  loadPasskeys: () => passkeys,
  async savePasskeys(list, reason) {
    prompt = reason;
    await new Promise(r => setTimeout(r, 1200));
    if (refuse) throw new Error('User canceled.');
    passkeys = list;
  },
  systemLog: () => {},
  shell: () => ({ file: '/bin/zsh', args: ['-f'] }),
};

createServer((req, res) => {
  if (req.url === '/refuse') refuse = true;
  res.end(JSON.stringify({ prompt, passkeys }));
}).listen(config.port + 2, '127.0.0.1');

const paths = {
  root: ROOT,
  dataDir: DATA,
  privateDir: null,
  webDir: join(ROOT, 'dist', 'web'),
  mcpEntry: 'mcp.js',
  chromeGuard: 'guard.js',
};
const app = await createApp(config, paths, async () => 201, host);
process.on('SIGTERM', () => {
  app.shutdown();
  process.exit(0);
});
await app.listen();
console.log('READY');
