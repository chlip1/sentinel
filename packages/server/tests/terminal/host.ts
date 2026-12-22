import type { StoredPasskey, TerminalHost } from '../../src/terminal/host';

/** A stand-in for the system: passkeys in memory, and a prompt the test answers. */
export function fakeHost() {
  const host = {
    passkeys: [] as StoredPasskey[],
    prompts: [] as string[],
    log: [] as string[],
    agree: true,
    loadPasskeys: () => structuredClone(host.passkeys),
    savePasskeys: async (list: StoredPasskey[], reason: string) => {
      host.prompts.push(reason);
      if (!host.agree) throw new Error('User canceled.');
      host.passkeys = structuredClone(list);
    },
    systemLog: (line: string) => void host.log.push(line),
    shell: () => ({ file: '/bin/sh', args: [] }),
  };
  return host satisfies TerminalHost;
}
