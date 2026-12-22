import type { TerminalPass } from '@shared/protocol';

/**
 * The unlock that still holds. It stays in memory and never in the browser's storage, which is a file any program could
 * read; the desktop app remembers it for a reloaded window.
 */
let pass: TerminalPass | null = null;

const app = () => window.sentinelDesktop?.terminal;

export function keepPass(next: TerminalPass | null): void {
  pass = next;
  app()?.remember(next);
}

export const hasPass = (): boolean => !!pass && pass.until > Date.now();

export async function currentPass(): Promise<TerminalPass | null> {
  pass ??=
    (await app()
      ?.recall()
      .catch(() => null)) ?? null;
  return hasPass() ? pass : null;
}
