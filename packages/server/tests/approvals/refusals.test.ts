import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { serverText } from '@shared/locales';

import { createAuthenticator } from '../terminal/authenticator';
import { createTouchIdKey } from '../terminal/touch-id-key';
import {
  applied,
  approve,
  ask,
  audit,
  call,
  current,
  enrol,
  enrolTouchId,
  mac,
  phone,
  planned,
  port,
  raw,
  repo,
  tool,
  until,
  useServer,
} from './server';

const { errors } = serverText.approvals;

useServer();

describe('who cannot approve', () => {
  const OWNER_ROUTES = ['passkey/start', 'passkey/finish', 'touch-id/start', 'touch-id/finish', 'decline', 'stop'];

  it('refuses requests without an Origin, from another page or from an unknown login', async () => {
    const { digest, id } = await planned();
    const strangers = [
      tool(),
      { ...tool(), 'sec-fetch-site': 'none' },
      { ...mac(), origin: 'https://evil.example' },
      { ...mac(), origin: `http://127.0.0.1:${port}` },
      phone({ 'tailscale-user-login': 'stranger@example.com' }),
      { ...phone(), origin: '' },
    ];
    for (const headers of strangers) {
      for (const path of OWNER_ROUTES)
        expect((await raw(`approvals/${path}`, headers, { digest, id })).status, path).toBe(403);
    }
    expect(current().state).toBe('waiting');
    /** The other three do not get past the usual guard, which has a log of its own. */
    expect(audit().filter(e => e.event === 'refused')).toHaveLength(3 * OWNER_ROUTES.length);
  });

  it('is not impressed by a forged Origin without the key', async () => {
    await enrol();
    await enrolTouchId();
    const { digest } = await planned();
    await expect(approve(createAuthenticator())).rejects.toThrow(serverText.terminal.errors.unknownPasskey);
    const headers = mac('127.0.0.1');
    const { challenge } = await call('approvals/touch-id/start', headers, { digest });
    const forged = createTouchIdKey().signed('approve', headers.origin!, challenge);
    for (const signature of [forged, '', undefined, true])
      await expect(call('approvals/touch-id/finish', headers, { challenge, signature })).rejects.toThrow();
    expect([current().state, applied()]).toEqual(['waiting', '']);
    expect(audit().some(e => e.event === 'approve-failed')).toBe(true);
  });

  it('wants the user verified, not just present', async () => {
    const device = await enrol();
    await planned();
    device.verified = false;
    await expect(approve(device)).rejects.toThrow(/user verification/i);
    expect([current().state, applied()]).toEqual(['waiting', '']);
  });

  it('keeps the terminal and approvals apart: neither an unlock nor its pass approves, nor the other way round', async () => {
    const device = await enrol();
    const enclave = await enrolTouchId();
    const { digest } = await planned();
    const unlock = await call('terminal/unlock/start', mac());
    const response = device.get(unlock.options, mac().origin!);
    await expect(call('approvals/passkey/finish', mac(), { id: unlock.id, response })).rejects.toThrow();

    const consent = await call('approvals/passkey/start', mac(), { digest });
    const signed = device.get(consent.options, mac().origin!);
    await expect(call('terminal/unlock/finish', mac(), { id: consent.id, response: signed })).rejects.toThrow();

    const app127 = mac('127.0.0.1');
    const touch = await call('approvals/touch-id/start', app127, { digest });
    const signature = enclave.signed('unlock', app127.origin!, touch.challenge);
    await expect(
      call('approvals/touch-id/finish', app127, { challenge: touch.challenge, signature })
    ).rejects.toThrow();

    const open = await call('terminal/touch-id/unlock/start', app127);
    const { pass } = await call('terminal/touch-id/unlock/finish', app127, {
      challenge: open.challenge,
      signature: enclave.signed('unlock', app127.origin!, open.challenge),
    });
    for (const path of ['passkey/finish', 'touch-id/finish']) {
      expect((await raw(`approvals/${path}`, app127, { ...pass, id: pass.token, challenge: pass.token })).status).toBe(
        400
      );
    }
    expect([current().state, applied()]).toEqual(['waiting', '']);
  });

  it('takes a signature once, only for the request it was made for and from the same window', async () => {
    const device = await enrol();
    const first = await planned();
    const { id, options } = await call('approvals/passkey/start', mac(), { digest: first.digest });
    const response = device.get(options, mac().origin!);
    await call('approvals/decline', mac(), { id: first.id });
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000);
    const second = await planned();
    expect(second.digest).not.toBe(first.digest);
    await expect(call('approvals/passkey/finish', mac(), { id, response })).rejects.toThrow(errors.gone);
    await expect(approve(device, mac(), first.digest)).rejects.toThrow(errors.gone);

    const other = await call('approvals/passkey/start', mac(), { digest: second.digest });
    const good = { id: other.id, response: device.get(other.options, mac().origin!) };
    await expect(call('approvals/passkey/finish', mac('127.0.0.1'), good)).rejects.toThrow();
    await expect(call('approvals/passkey/finish', mac(), good)).rejects.toThrow();
    expect([current().state, applied()]).toEqual(['waiting', '']);
    await approve(device);
    await until('done');
    await expect(approve(device, mac(), second.digest)).rejects.toThrow(errors.gone);
    expect(applied()).toBe('applied v1\nafter\n');
  });
});

describe('a request that must not run', () => {
  it('expires by the clock, also with a signature on the way', async () => {
    const device = await enrol();
    const { digest, expires } = await planned();
    const { id, options } = await call('approvals/passkey/start', mac(), { digest });
    const response = device.get(options, mac().origin!);
    vi.spyOn(Date, 'now').mockReturnValue(expires! + 1);
    await expect(call('approvals/passkey/finish', mac(), { id, response })).rejects.toThrow();
    await expect(approve(device, mac(), digest)).rejects.toThrow(errors.gone);
    expect(applied()).toBe('');
  });

  it('stops when the code, the plan or a pinned file changed after the plan', async () => {
    const device = await enrol();
    for (const change of [
      () => writeFileSync(join(repo, 'source.txt'), 'v2'),
      () => writeFileSync(current().steps[1]!.command.split(' ').at(-1)!, 'another plan'),
      () => writeFileSync(join(repo, 'api.zip'), 'other'),
    ]) {
      await planned();
      change();
      await approve(device);
      await until('failed');
      expect(current().error).toBe(errors.changed);
      execFileSync('git', ['-C', repo, 'checkout', '-q', '.']);
    }
    expect(applied()).toBe('');
  });

  it('refuses uncommitted code, another branch and a plan that changes the code itself', async () => {
    await ask('selfChanging');
    await until('failed');
    expect(current().error).toBe(errors.changed);
    await ask();
    await until('failed');
    expect(current().error).toBe(errors.uncommitted(1));
    execFileSync('git', ['-C', repo, 'checkout', '-q', '.']);
    execFileSync('git', ['-C', repo, 'checkout', '-q', '-b', 'feature']);
    await ask();
    await until('failed');
    expect(current().error).toBe(errors.branch('main', 'feature'));
  });

  it('never gets to the consent without its plan', async () => {
    await ask('unplanned');
    await until('failed');
    expect(current()).toMatchObject({ digest: null, error: expect.stringContaining('tofu fail: ') });
    expect(current().steps.map(s => s.state)).toEqual(['failed', 'pending', 'pending', 'pending']);
  });

  it('starts nothing after a failed command', async () => {
    const device = await enrol();
    await planned('failing');
    await approve(device);
    await until('failed');
    expect(current().output).toContain('broken');
    expect(applied()).toBe('');
  });

  it('is over after a refusal, and the next one has to wait', async () => {
    const { id, digest } = await planned();
    await call('approvals/decline', mac(), { id });
    expect(current().state).toBe('declined');
    await expect(call('approvals/passkey/start', mac(), { digest })).rejects.toThrow(errors.gone);
    await expect(ask()).rejects.toThrow(errors.paused);
  });

  it('can be declined in the middle of the plan', async () => {
    await ask('slowPlan');
    await vi.waitFor(() => expect(current().output).toContain('ready'));
    await call('approvals/decline', mac(), { id: current().id });
    await vi.waitFor(() => expect(applied()).toBe('saved\n'));
    expect(current().state).toBe('declined');
  });

  it('stops a running command the gentle way and starts none after it', async () => {
    const device = await enrol();
    await planned('slow');
    await approve(device);
    await vi.waitFor(() => expect(current().output).toContain('ready'));
    await call('approvals/stop', mac(), { id: current().id });
    await until('stopped');
    expect(applied()).toBe('saved\n');
  });
});
