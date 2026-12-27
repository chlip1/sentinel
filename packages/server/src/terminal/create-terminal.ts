import { serverText } from '@shared/locales';

import type { Services } from '../app/services';
import { terminalNotice } from '../push/notices';
import type { OwnerAccess } from './access';
import type { TerminalHost } from './host';
import { keyName } from './key-store';
import { Terminal } from './terminal';

/**
 * The terminal, or `null` when the configuration leaves it off or the system has no adapter for it. The owner hears about
 * every change of the passkeys (also on the phone) and every opened terminal (on the Mac).
 */
export function createTerminal(
  s: Services,
  dataDir: string,
  host: TerminalHost | null,
  notifyMac: (title: string, text: string) => void,
  owner: OwnerAccess
): Terminal | null {
  if (s.config.terminal?.enabled !== true) return null;
  if (!host) {
    console.warn('[terminal] not available on this system');
    return null;
  }
  return new Terminal({
    config: s.config,
    guard: s.guard,
    host,
    dataDir,
    ...owner,
    notify: (event, caller, passkey) => {
      const where = passkey ? keyName(passkey.rpId) : (caller.login ?? new URL(caller.origin).host);
      const text = serverText.terminal.notice[event](where);
      s.hub.activity('system', text);
      notifyMac(serverText.terminal.notice.title, text);
      if (event !== 'opened') void s.push.send(terminalNotice(text));
    },
  });
}
