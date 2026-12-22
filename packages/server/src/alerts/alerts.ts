import type { ToastTone } from '@shared/protocol';

import type { JsonStore } from '../store/json-store';

const FILE = 'alerts.json';

export interface AlertSinks {
  activity(text: string): void;
  toast(title: string, text: string, tone: ToastTone): void;
  notifyMac(title: string, text: string): void;
  notifyPhone(title: string): void;
  speak(text: string): void;
  speaking(): boolean;
}

/** Module alerts: their shared memory of what was announced (data/alerts.json) and one way to raise them. */
export class Alerts {
  readonly state: Record<string, unknown>;

  constructor(
    private readonly store: JsonStore,
    private readonly sinks: AlertSinks
  ) {
    this.state = store.load<Record<string, unknown>>(FILE, {});
  }

  save = (): void => this.store.save(FILE, this.state);

  /** Work log, toast, macOS notification, a phone notification with the title only and, when the voice is on, a spoken sentence. */
  raise = (title: string, text: string, tone: ToastTone = 'amber'): void => {
    this.sinks.activity(`${title}: ${text}`);
    this.sinks.toast(title, text, tone);
    this.sinks.notifyMac(`Sentinel · ${title}`, text);
    this.sinks.notifyPhone(title);
    if (this.sinks.speaking()) this.sinks.speak(`${title}. ${text}`);
  };
}
