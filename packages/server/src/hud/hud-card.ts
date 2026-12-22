import type { Hud, HudInput } from '@shared/protocol';

import type { JsonStore } from '../store/json-store';

const FILE = 'hud.json';

/** The card in the middle of the screen; it survives restarts (data/hud.json). */
export class HudCard {
  current: Hud | null;

  constructor(
    private readonly store: JsonStore,
    private readonly onChange: (hud: Hud | null) => void
  ) {
    this.current = store.load<Hud | null>(FILE, null);
  }

  show(input: HudInput): void {
    this.current = { ...input, at: Date.now() };
    this.store.save(FILE, this.current);
    this.onChange(this.current);
  }

  clear(): void {
    this.current = null;
    this.store.save(FILE, this.current);
    this.onChange(null);
  }
}
