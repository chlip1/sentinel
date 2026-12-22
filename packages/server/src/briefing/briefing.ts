import { serverText } from '@shared/locales';
import type { BriefingSection, HudInput, PushNotice } from '@shared/protocol';

import type { JsonStore } from '../store/json-store';
import { cleanSection, composeBriefing } from './compose';
import { dueBriefing, localClock } from './schedule';
import type { BriefingPlan } from './schedule';

const FILE = 'briefing.json';
const SECTION_TIMEOUT_MS = 15_000;

/** Where a section comes from: a core source or a module's `briefingSummary`. */
export interface BriefingSource {
  name: string;
  summary(): BriefingSection | null | undefined | Promise<BriefingSection | null | undefined>;
}

/** The last briefing, kept in data/briefing.json so a restart neither repeats it nor forgets it was read aloud. */
export interface BriefingState {
  /** Local date in the plan's time zone. */
  date: string;
  at: number;
  late: boolean;
  card: HudInput | null;
  sentence: string;
  /** Its sentence was read aloud (or nobody wanted it read). */
  spoken: boolean;
}

export interface BriefingDeps<Listener> {
  store: JsonStore;
  plan(): BriefingPlan;
  aloud(): boolean;
  /** `since`: when the previous briefing was given, if ever. */
  sources(since: number | null): BriefingSource[];
  show(card: HudInput): void;
  /** The card on the screen is still this briefing's. */
  showing(card: HudInput): boolean;
  notifyMac(title: string, text: string): void;
  notifyPhone(notice: PushNotice): void;
  activity(text: string): void;
  /** Windows awake and listening right now. */
  listeners(): Listener[];
  speak(text: string, to: Listener[]): void;
  timeoutMs?: number;
}

/** A source's section, or `null` when it has none, fails or takes too long; failures go to the work log. */
async function collect(source: BriefingSource, timeoutMs: number, log: (text: string) => void) {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(serverText.briefing.timeout)), timeoutMs);
  });
  try {
    return cleanSection(await Promise.race([Promise.resolve().then(() => source.summary()), timeout]));
  } catch (e) {
    log(serverText.briefing.failed(source.name, (e as Error).message));
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The morning briefing at a set time: the sections of the core and the modules go into one card, the phone and the
 * Mac get a notice that names only the sections, and the sentence is read aloud once a window listens. The day is
 * marked as done before anything is gathered, so a restart or a second tick never gives it twice.
 */
export class MorningBriefing<Listener = unknown> {
  private state: BriefingState | null;
  private running = false;

  constructor(private readonly d: BriefingDeps<Listener>) {
    this.state = d.store.load<BriefingState | null>(FILE, null);
  }

  get last(): BriefingState | null {
    return this.state;
  }

  private save() {
    this.d.store.save(FILE, this.state);
  }

  /** Gives the briefing when it is due; resolves to `true` when it did. */
  async tick(now = Date.now()): Promise<boolean> {
    if (this.running) return false;
    const plan = this.d.plan();
    const due = dueBriefing(now, plan, this.state?.date ?? null);
    if (!due) return false;
    this.running = true;
    const since = this.state?.at ?? null;
    this.state = { date: due.date, at: now, late: due.late, card: null, sentence: '', spoken: false };
    this.save();
    try {
      const sources = this.d.sources(since);
      const timeoutMs = this.d.timeoutMs ?? SECTION_TIMEOUT_MS;
      const found = await Promise.all(sources.map(s => collect(s, timeoutMs, this.d.activity)));
      const sections = found.filter((s): s is BriefingSection => !!s);
      const out = composeBriefing(sections, { now, timeZone: plan.timeZone, late: due.late });
      this.state = { ...this.state, card: out.card, sentence: out.sentence, spoken: !this.d.aloud() };
      this.save();
      this.d.show(out.card);
      this.d.activity(serverText.briefing.activity(out.titles.join(', ')));
      this.d.notifyMac(`Sentinel · ${out.notice.title}`, out.notice.body);
      this.d.notifyPhone(out.notice);
      const listening = this.d.listeners();
      if (!this.state.spoken && listening.length) this.readAloud(listening);
      return true;
    } finally {
      this.running = false;
    }
  }

  /**
   * A window woke up: today's briefing comes back to the screen if something else took its place, and its sentence
   * is read aloud to that window, once.
   */
  seen(window: Listener, now = Date.now()): boolean {
    const s = this.state;
    if (!s?.card || s.spoken || !this.d.aloud()) return false;
    if (s.date !== localClock(now, this.d.plan().timeZone).date) return false;
    if (!this.d.showing(s.card)) this.d.show(s.card);
    this.readAloud([window]);
    return true;
  }

  private readAloud(to: Listener[]) {
    if (!this.state) return;
    this.state.spoken = true;
    this.save();
    this.d.speak(this.state.sentence, to);
  }
}
