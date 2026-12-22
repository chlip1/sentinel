import type { TranscriptEntry } from '@shared/protocol';

import type { JsonStore } from '../store/json-store';

const FILE = 'transcript.json';
const KEEP = 300;
const HISTORY = 120;

/** The conversation as text (data/transcript.json), for the history drawer. */
export class Transcript {
  private readonly entries: TranscriptEntry[];

  constructor(private readonly store: JsonStore) {
    this.entries = store.load<TranscriptEntry[]>(FILE, []);
  }

  remember(role: TranscriptEntry['role'], text: string): void {
    this.entries.push({ role, text, at: Date.now() });
    if (this.entries.length > KEEP) this.entries.splice(0, this.entries.length - KEEP);
    this.store.save(FILE, this.entries);
  }

  recent(): TranscriptEntry[] {
    return this.entries.slice(-HISTORY);
  }
}
