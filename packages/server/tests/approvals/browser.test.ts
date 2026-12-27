import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';

import { serverText } from '@shared/locales';
import { APP_KEY_FILE, APP_KEY_HEADER } from '@shared/protocol';

import { createAuthenticator } from '../terminal/authenticator';
import { createTouchIdKey } from '../terminal/touch-id-key';
import {
  applied,
  audit,
  call,
  configure,
  current,
  end,
  host,
  mac,
  phone,
  planned,
  port,
  raw,
  root,
  start,
  until,
  useServer,
} from './server';

const { onlyInApp } = serverText.terminal.errors;
const APPROVING = ['passkey/start', 'passkey/finish', 'touch-id/start', 'touch-id/finish', 'decline', 'stop'];
const TERMINAL = [
  ...['status', 'enrol/start', 'enrol/finish', 'passkeys/remove', 'unlock/start', 'unlock/finish', 'reopen'],
  ...['touch-id/enrol/start', 'touch-id/enrol/finish', 'touch-id/unlock/start', 'touch-id/unlock/finish'],
  ...['handoff/start', 'handoff/claim'],
];

useServer();

const keyFile = () => join(root, 'data', APP_KEY_FILE);
/** The window of the desktop app: the only one that shows the key of this run of the server. */
const desktop = (): Record<string, string> => ({
  ...mac('127.0.0.1'),
  [APP_KEY_HEADER]: readFileSync(keyFile(), 'utf8'),
});

async function restart(chrome: object) {
  end();
  await configure({}, { enabled: true }, { chrome });
  await start();
}

/** Whether a socket of the terminal was let in at all, before any ticket. */
const socketOpens = (headers: Record<string, string>) =>
  new Promise<boolean>(resolve => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/terminal`, { headers });
    ws.on('error', () => resolve(false));
    ws.on('open', () => {
      ws.close();
      resolve(true);
    });
  });

describe('while the brain has a browser', () => {
  beforeEach(() => restart({ enabled: true }));

  /** Everything a page of Sentinel in a browser can send: the right origin, and a key it could only make up. */
  const browsers = () => [
    mac(),
    mac('127.0.0.1'),
    phone(),
    phone({ 'x-forwarded-for': '127.0.0.1' }),
    { ...mac(), [APP_KEY_HEADER]: '' },
    { ...mac(), [APP_KEY_HEADER]: 'k'.repeat(43) },
  ];

  it('refuses every route of the terminal and of approving to a browser, and says why', async () => {
    const { digest, id } = await planned();
    const paths = [...TERMINAL.map(p => `terminal/${p}`), ...APPROVING.map(p => `approvals/${p}`)];
    for (const headers of browsers()) {
      for (const path of paths)
        expect(await raw(path, headers, { digest, id }), path).toEqual({ status: 403, text: onlyInApp });
    }
    expect(current().state).toBe('waiting');
    expect(host.prompts).toEqual([]);
    expect(audit().at(-1)).toMatchObject({ event: 'refused', why: expect.stringContaining('desktop app') });
  });

  it('does not open the socket of the terminal to a browser', async () => {
    for (const headers of browsers()) expect(await socketOpens(headers)).toBe(false);
    expect(await socketOpens(desktop())).toBe(true);
  });

  it('is of no use to a browser that has a passkey from before', async () => {
    await restart({ enabled: false });
    const device = createAuthenticator();
    const { id, options } = await call('terminal/enrol/start', mac());
    await call('terminal/enrol/finish', mac(), { id, response: device.create(options, mac().origin!) });
    expect((await call('terminal/unlock/start', mac())).options.challenge).toBeTruthy();
    await restart({ enabled: true });
    expect(await raw('terminal/unlock/start', mac(), {})).toEqual({ status: 403, text: onlyInApp });
  });

  it('still lets the desktop app unlock and approve, with its Touch ID key as always', async () => {
    const headers = desktop();
    const own = headers.origin!;
    expect(await call('terminal/status', headers)).toMatchObject({ appOnly: true, onThisMac: true });
    const enclave = createTouchIdKey();
    const enrolment = await call('terminal/touch-id/enrol/start', headers);
    const key = enclave.create(own, enrolment.challenge);
    await call('terminal/touch-id/enrol/finish', headers, { challenge: enrolment.challenge, key });
    const unlock = await call('terminal/touch-id/unlock/start', headers);
    const signature = enclave.signed('unlock', own, unlock.challenge);
    const { ticket } = await call('terminal/touch-id/unlock/finish', headers, { ...unlock, signature });
    expect(ticket).toEqual(expect.any(String));

    const { digest } = await planned();
    const asked = await call('approvals/touch-id/start', headers, { digest });
    const unsigned = { challenge: asked.challenge, signature: '' };
    expect((await raw('approvals/touch-id/finish', headers, unsigned)).status).toBe(400);
    const again = await call('approvals/touch-id/start', headers, { digest });
    const consent = enclave.signed('approve', own, again.challenge);
    await call('approvals/touch-id/finish', headers, { challenge: again.challenge, signature: consent });
    await until('done');
    expect(applied()).toContain('applied');
  });

  it('keeps the key from other users and from every page, and makes another one at each start', async () => {
    const key = readFileSync(keyFile(), 'utf8');
    if (process.platform !== 'win32') expect(statSync(keyFile()).mode & 0o777).toBe(0o600);
    for (const path of [`/${APP_KEY_FILE}`, `/data/${APP_KEY_FILE}`, `/..%2fdata%2f${APP_KEY_FILE}`, '/', '/api/meta'])
      expect(await (await fetch(`http://127.0.0.1:${port}${path}`)).text(), path).not.toContain(key);
    await restart({ enabled: true });
    expect(readFileSync(keyFile(), 'utf8')).not.toBe(key);
    expect((await raw('terminal/status', { ...mac(), [APP_KEY_HEADER]: key }, {})).status).toBe(403);
  });
});

describe('without the browser of the brain', () => {
  it('works in every window of the owner, as before', async () => {
    for (const headers of [mac(), mac('127.0.0.1'), phone()])
      expect(await call('terminal/status', headers)).toMatchObject({ appOnly: false });
    expect(await socketOpens(mac())).toBe(true);
  });
});
