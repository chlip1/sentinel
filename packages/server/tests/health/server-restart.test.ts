import { describe, expect, it, vi } from 'vitest';

import { serverText } from '@shared/locales';

import { RESTARTED_ENV, reportServerRestart } from '../../src/health/server-restart';

describe('a server started again by keep-running.mjs', () => {
  const report = (value?: string) => {
    const log = vi.fn();
    const notify = vi.fn();
    reportServerRestart(value === undefined ? {} : { [RESTARTED_ENV]: value }, log, notify);
    return { log, notify };
  };

  it('says why in the work log and with one notification', () => {
    const crashed = report('{"attempt":2,"code":1}');
    const text = serverText.health.serverRecovered(serverText.health.exited(1), 2);
    expect(crashed.log).toHaveBeenCalledWith(text);
    expect(crashed.notify).toHaveBeenCalledExactlyOnceWith(serverText.health.notification, text);
    const hung = report('{"attempt":1,"hung":true}');
    expect(hung.log).toHaveBeenCalledWith(serverText.health.serverRecovered(serverText.health.notAnswering, 1));
  });

  it('says nothing after an ordinary start or with a broken value', () => {
    for (const value of [undefined, '', 'x', '{"attempt":0}', '{"code":1}']) {
      const { log, notify } = report(value);
      expect(log).not.toHaveBeenCalled();
      expect(notify).not.toHaveBeenCalled();
    }
  });
});
