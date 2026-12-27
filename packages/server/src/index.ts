import { join } from 'node:path';

import { createApp } from './app/create-app';
import { installProcessGuards } from './app/process-guards';
import { config, DATA, PRIVATE, PUSH_RELAY, ROOT } from './config';
import { httpDeliver } from './push/deliver';

installProcessGuards();

const app = await createApp(
  config,
  {
    root: ROOT,
    dataDir: DATA,
    privateDir: PRIVATE,
    webDir: join(ROOT, 'dist', 'web'),
    mcpEntry: join(ROOT, 'dist', 'mcp', 'index.js'),
    chromeGuard: join(ROOT, 'dist', 'server', 'chrome-guard.js'),
  },
  httpDeliver(PUSH_RELAY)
);

/** Without a handler this signal, which any local program can send, opens Node's debugger with the server inside. */
const refuseDebugger = () => console.warn('[terminal] refused SIGUSR1 (the debugger)');

const shutdown = () => {
  app.shutdown();
  process.exit(0);
};
process.on('exit', () => {
  app.speechService.stop();
  app.services.brain.kill();
});
if (app.services.hasTerminal) process.on('SIGUSR1', refuseDebugger);
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

app.server.on('error', (e: NodeJS.ErrnoException) => {
  console.error(
    e.code === 'EADDRINUSE' ? `Port ${config.port} is in use: is Sentinel already running? (sentinel stop)` : e.message
  );
  process.exit(1);
});
await app.listen();
