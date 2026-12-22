import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { desktopText } from '@shared/locales';

import { touchIdHelper } from '../src/platform/touch-id';
import { terminalHelp } from '../src/terminal';

const OWN = 'http://127.0.0.1:7770';
const CHALLENGE = 'c'.repeat(43);
const KEY = 'k'.repeat(300);

const device = {
  works: vi.fn(async () => true),
  create: vi.fn(async () => ({ publicKey: 'p', key: KEY, signature: 's' })),
  sign: vi.fn(async () => ({ signature: 's' })),
};
let origin: string | null;
let inFront: boolean;
const help = () => terminalHelp({ device, origin: () => origin, inFront: () => inFront });

beforeEach(() => {
  vi.clearAllMocks();
  origin = OWN;
  inFront = true;
});

describe('signing for the terminal', () => {
  it('puts the purpose and its own origin into the message', async () => {
    expect(await help().sign(KEY, CHALLENGE)).toEqual({ signature: 's' });
    const message = `sentinel-terminal-v1\nunlock\n${OWN}\n${CHALLENGE}`;
    expect(device.sign).toHaveBeenCalledWith(KEY, message, desktopText.touchId.unlock);
    await help().createKey(CHALLENGE);
    expect(device.create).toHaveBeenCalledWith(message.replace('unlock', 'enrol'), desktopText.touchId.enrol);
  });

  it('signs a consent apart from an unlock and names the action in one short line', async () => {
    await help().approve(KEY, CHALLENGE, `App\n\u202e now ${'x'.repeat(100)}`);
    const reason = desktopText.touchId.approve(`App now ${'x'.repeat(52)}`);
    expect(device.sign).toHaveBeenCalledWith(KEY, `sentinel-terminal-v1\napprove\n${OWN}\n${CHALLENGE}`, reason);
  });

  it('shows no prompt for a window in the back, before the server is known, or for anything but a challenge', async () => {
    for (const bad of ['', 'x', `${CHALLENGE}\nmore`, 'c'.repeat(42) + '\n', 5 as any, null as any])
      expect(await help().sign(KEY, bad)).toEqual({ failure: 'failed' });
    for (const bad of ['', '--flag', null as any])
      expect(await help().sign(bad, CHALLENGE)).toEqual({ failure: 'failed' });
    inFront = false;
    expect(await help().sign(KEY, CHALLENGE)).toEqual({ failure: 'failed' });
    origin = null;
    expect(await help().createKey(CHALLENGE)).toEqual({ failure: 'unavailable' });
    expect([device.sign, device.create].flatMap(f => f.mock.calls)).toEqual([]);
  });

  it('shows one prompt at a time', async () => {
    let finish = (_: { signature: string }) => {};
    device.sign.mockReturnValueOnce(new Promise(r => (finish = r)));
    const terminal = help();
    const first = terminal.sign(KEY, CHALLENGE);
    expect(await terminal.sign(KEY, CHALLENGE)).toEqual({ failure: 'failed' });
    finish({ signature: 'first' });
    expect(await first).toEqual({ signature: 'first' });
    expect(await terminal.sign(KEY, CHALLENGE)).toEqual({ signature: 's' });
  });

  it('has no Touch ID on other systems', async () => {
    const terminal = terminalHelp({ device: null, origin: () => OWN, inFront: () => true });
    expect(await terminal.touchIdWorks()).toBe(false);
    expect(await terminal.sign(KEY, CHALLENGE)).toEqual({ failure: 'unavailable' });
  });
});

it('remembers the unlock for the same server until its end', async () => {
  const terminal = help();
  const pass = { token: 't', until: Date.now() + 60_000 };
  terminal.remember(pass);
  expect(await terminal.recall()).toEqual(pass);
  origin = 'http://127.0.0.1:7771';
  expect(await terminal.recall()).toBeNull();
  origin = OWN;
  terminal.remember({ token: 't', until: Date.now() - 1 });
  expect(await terminal.recall()).toBeNull();
  terminal.remember(pass);
  terminal.remember(null);
  expect(await terminal.recall()).toBeNull();
});

describe.runIf(process.platform !== 'win32')('the helper', () => {
  const program = (script: string) => {
    const file = join(mkdtempSync(join(tmpdir(), 'sentinel-touch-id-')), 'Sentinel');
    writeFileSync(file, `#!/bin/sh\n${script}\n`);
    chmodSync(file, 0o755);
    return touchIdHelper(file);
  };

  it('gets the request on the standard input, not in the arguments', async () => {
    const helper = program('printf \'{"signature":"%s %s"}\' "$#" "$(cat | tr -d \'"{}\')"');
    expect(await helper.sign('key', 'msg', 'why')).toEqual({
      signature: '0 action:sign,key:key,message:msg,reason:why',
    });
  });

  it('reports a refusal, a broken answer and a missing program', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await program('echo \'{"failure":"cancelled"}\'').sign('k', 'm', 'r')).toEqual({ failure: 'cancelled' });
    expect(await program('echo oops').sign('k', 'm', 'r')).toEqual({ failure: 'failed' });
    expect(await program('echo oops').works()).toBe(false);
    expect(await touchIdHelper('/nowhere/Sentinel').create('m', 'r')).toEqual({ failure: 'unavailable' });
    expect(await touchIdHelper('/nowhere/Sentinel').works()).toBe(false);
  });
});
