import { serverText } from '@shared/locales';
import { TOUCH_ID } from '@shared/protocol';

import type { StoredPasskey, TerminalHost } from './host';

/** After a refused system prompt, so nobody is worn down with prompts until they agree to one. */
const PROMPT_PAUSE_MS = 60_000;

/** What the owner reads: the address of a passkey, or that it is the key of the desktop app. */
export const keyName = (rpId: string): string => (rpId === TOUCH_ID ? serverText.terminal.touchId : rpId);

const inGroups = (code: string) => code.replace(/^\d{3}/, '$& ');

/** The keys that open the terminal. They change only after the administrator agrees in a system prompt. */
export class KeyStore {
  private prompting = false;
  private promptAfter = 0;

  constructor(private readonly host: Pick<TerminalHost, 'loadPasskeys' | 'savePasskeys'>) {}

  list(): StoredPasskey[] {
    return this.host.loadPasskeys();
  }

  at(rpId: string): StoredPasskey[] {
    return this.list().filter(p => p.rpId === rpId);
  }

  has(id: string): boolean {
    return this.list().some(p => p.id === id);
  }

  /** The prompt shows the code from the window. The Touch ID key replaces the one from before. */
  async add(key: StoredPasskey, code: string): Promise<void> {
    const stays = (p: StoredPasskey) => p.id !== key.id && !(key.rpId === TOUCH_ID && p.rpId === TOUCH_ID);
    const reason = serverText.terminal.prompt.add(keyName(key.rpId), inGroups(code));
    await this.save(list => [...list.filter(stays), key], reason);
  }

  async remove(id: string): Promise<StoredPasskey> {
    const key = this.list().find(p => p.id === id);
    if (!key) throw new Error(serverText.terminal.errors.unknownPasskey);
    await this.save(list => list.filter(p => p.id !== id), serverText.terminal.prompt.remove(keyName(key.rpId)));
    return key;
  }

  /** One system prompt at a time, and a pause after a refused one. */
  private async save(change: (list: StoredPasskey[]) => StoredPasskey[], reason: string): Promise<void> {
    if (this.prompting || Date.now() < this.promptAfter) throw new Error(serverText.terminal.errors.promptBusy);
    this.prompting = true;
    try {
      await this.host.savePasskeys(change(this.list()), reason);
    } catch (e) {
      this.promptAfter = Date.now() + PROMPT_PAUSE_MS;
      console.warn(`[terminal] passkeys not saved: ${(e as Error).message}`);
      throw new Error(serverText.terminal.errors.notConfirmed, { cause: e });
    } finally {
      this.prompting = false;
    }
  }
}
