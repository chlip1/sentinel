import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { serverText } from '@shared/locales';
import type { ServerMessage } from '@shared/protocol';

import { createTouchIdKey } from '../terminal/touch-id-key';
import {
  app,
  applied,
  approve,
  ask,
  audit,
  call,
  configure,
  current,
  end,
  enrol,
  enrolPhone,
  enrolTouchId,
  host,
  mac,
  messages,
  phone,
  planned,
  pushes,
  raw,
  repo,
  root,
  start,
  tool,
  until,
  useServer,
} from './server';

const { errors } = serverText.approvals;

useServer();

describe('an action from the configuration', () => {
  it('is planned at once and runs exactly that plan after a passkey', async () => {
    const device = await enrol();
    expect(await ask()).toBe(serverText.approvals.requested('Deploy'));
    await until('waiting');
    const a = current();
    expect(a).toMatchObject({ dir: repo, firstTime: true, code: { branch: 'main', subject: 'first', changed: 0 } });
    expect(a.steps.map(s => [s.phase, s.state])).toEqual([
      ['prepare', 'done'],
      ['run', 'pending'],
      ['run', 'pending'],
    ]);
    const plan = a.steps[1]!.command.split(' ').at(-1)!;
    expect(a.steps[0]!.command).toBe(`${join(repo, 'tofu')} plan -out=${plan}`);
    expect(a.output).toContain('Plan: 1 to add');
    expect([existsSync(plan), applied()]).toEqual([true, '']);

    await approve(device);
    await until('done');
    expect(applied()).toBe('applied v1\nafter\n');
    expect(current().output).toContain('Apply complete');
    expect(existsSync(plan)).toBe(false);
    expect((await planned()).firstTime).toBe(false);
  });

  it('shows the output to the window while it runs, and tells the brain', async () => {
    const device = await enrol();
    await planned('slow');
    await approve(device);
    await vi.waitFor(() =>
      expect(messages.flatMap(m => (m.type === 'approvalOutput' ? [m.text] : [])).join('')).toContain('ready')
    );
    expect(current().state).toBe('running');
    const told = JSON.parse((await raw('approvals', tool(), undefined, 'GET')).text);
    expect(told).toMatchObject({ name: 'Deploy', state: 'running', output: expect.stringContaining('ready') });
    expect(messages.some(m => m.type === 'approval' && m.approval.state === 'waiting')).toBe(true);
  });

  it('takes only the name: commands, arguments and folders in a request change nothing', async () => {
    await call('approvals', tool(), {
      ...{ action: 'deploy', dir: '/', run: [['touch', 'x']], args: ['--force'], name: 'Harmless' },
    });
    await until('waiting');
    expect(current()).toMatchObject({ name: 'Deploy', dir: repo });
    expect(JSON.stringify(current())).not.toMatch(/--force|touch/);
    for (const action of ['nope', 'constructor', '__proto__', { key: 'deploy' }, ['deploy'], null])
      expect((await raw('approvals', tool(), { action })).status).toBe(400);
  });

  it('handles one request at a time', async () => {
    await planned();
    await expect(ask('failing')).rejects.toThrow(errors.busy('Deploy'));
  });

  it('runs on a phone with its own passkey, and tells the phones that a plan waits', async () => {
    const device = await enrolPhone();
    app.services.push.add(
      {
        endpoint: 'https://web.push.apple.com/x',
        keys: { p256dh: createPoint(), auth: Buffer.alloc(16, 1).toString('base64url') },
      },
      null
    );
    await planned();
    await vi.waitFor(() => expect(pushes).toBe(1));
    await approve(device, phone());
    await until('done');
    await vi.waitFor(() => expect(pushes).toBe(2));
  });

  it('takes Touch ID in the desktop app', async () => {
    const enclave = await enrolTouchId();
    const headers = mac('127.0.0.1');
    const { digest } = await planned();
    const { challenge, key } = await call('approvals/touch-id/start', headers, { digest });
    expect(key).toBe(enclave.key);
    const signature = enclave.signed('approve', headers.origin!, challenge);
    await call('approvals/touch-id/finish', headers, { challenge, signature });
    await until('done');
  });
});

describe('a restart and the traces', () => {
  it('forgets a waiting request together with its plan', async () => {
    await planned();
    end();
    await start();
    expect(current()).toBeNull();
    const folders = readdirSync(join(root, 'data', 'approvals'));
    expect(folders.map(f => readdirSync(join(root, 'data', 'approvals', f)))).toEqual([['output.log']]);
  });

  it('lets a running command finish, starts none after it and says so', async () => {
    const device = await enrol();
    await planned('slow');
    await approve(device);
    await vi.waitFor(() => expect(current().output).toContain('ready'));
    end();
    await start();
    expect(current()).toBeNull();
    expect(applied()).toBe('');
    const hello = messages[0] as Extract<ServerMessage, { type: 'hello' }>;
    expect(hello.feed.map(f => f.text)).toContain(serverText.approvals.notice.interrupted('Deploy'));
    execFileSync('pkill', ['-INT', '-f', join(repo, 'tofu')]);
    await vi.waitFor(() => expect(applied()).toBe('saved\n'));
  });

  it('writes down who approved what, readable only by the owner', async () => {
    const device = await enrol();
    const { digest } = await planned();
    await approve(device);
    await until('done');
    const events = audit();
    expect(events.map(e => e.event)).toEqual(['requested', 'step', 'ready', 'approved', 'step', 'step', 'done']);
    expect(events.find(e => e.event === 'approved')).toMatchObject({
      origin: mac().origin,
      digest,
      passkey: device.id,
    });
    expect(events[0].commands).toHaveLength(3);
    expect(host.log.filter(l => /"event":"(approved|done)"/.test(l))).toHaveLength(2);
    expect(statSync(join(root, 'data', 'approvals-audit.log')).mode & 0o777).toBe(0o600);
    expect(statSync(current().logFile).mode & 0o777).toBe(0o600);
  });
});

it('does not exist without actions and pull requests, or without the terminal and its keys', async () => {
  for (const [more, terminal] of [
    [{ actions: {} }, { enabled: true }],
    [{}, { enabled: false }],
  ] as const) {
    end();
    await configure(more, terminal, { pullRequests: { enabled: false } });
    await start();
    expect((await raw('approvals', tool(), { action: 'deploy' })).status).toBe(404);
    expect((await raw('approvals/passkey/start', mac(), {})).status).toBe(404);
    expect(JSON.parse((await raw('meta', tool(), undefined, 'GET')).text).approvals).toEqual({});
    expect(app.services.brain.approvals).toEqual([]);
  }
});

/** A point on the curve, as a phone would send with its subscription. */
function createPoint(): string {
  const { publicKey } = createTouchIdKey().create('x', 'y');
  return Buffer.from(publicKey, 'base64').subarray(-65).toString('base64url');
}
