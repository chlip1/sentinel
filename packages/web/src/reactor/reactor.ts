import type { AgentCard, TaskSummary } from '@shared/protocol';

import { MOBILE } from '../env';

export type ReactorState = 'idle' | 'listening' | 'hearing' | 'thinking' | 'speaking';

/** What an agent is doing, for the scene's agent points and labels. */
export interface AgentWork {
  busy: boolean;
  queued: boolean;
  now: string;
  started: number | null;
  ended: number | null;
  task: TaskSummary;
  elapsed: string;
}

/** The visual heart of the window: the 3D planet on desktop, a CSS stand-in on the phone. */
export interface Reactor {
  state: ReactorState;
  /** Voice level 0–1 (speaking or listening). */
  level: number;
  setAgents(agents: Record<string, AgentCard>): void;
  setWork(work: Record<string, AgentWork>): void;
  /** A shock wave when a tool runs. */
  spark(): void;
  focus(id: string | null): void;
  /** Space taken at the bottom by the agent cards, so the planet moves up. */
  setInset(px: number): void;
  /** Stops drawing while any reason holds: an overlay covers the scene, so every frame would only cost the GPU. */
  hold(reason: string, on: boolean): void;
}

/** Phone: no Three.js; the state goes to `body[data-rstate]`, the level to `--lvl`. */
function liteReactor(): Reactor {
  let state: ReactorState = 'idle';
  let level = 0;
  return {
    get state() {
      return state;
    },
    set state(v) {
      if (v !== state) document.body.dataset.rstate = state = v;
    },
    get level() {
      return level;
    },
    set level(v) {
      const q = Math.round(v * 20) / 20;
      if (q !== level) document.body.style.setProperty('--lvl', String((level = q)));
    },
    setAgents() {},
    setWork() {},
    spark() {},
    focus() {},
    setInset() {},
    hold() {},
  };
}

export let reactor: Reactor;

/** Creates the reactor; the scene (and Three.js) is loaded only on desktop. */
export async function initReactor(canvas: HTMLCanvasElement, labels: HTMLElement): Promise<void> {
  reactor = MOBILE ? liteReactor() : new (await import('../scene/scene')).Scene(canvas, labels);
}

/** Holds the scene while one of the overlays is shown; they cover it and blur what is under them. */
export function holdWhileShown(...overlays: HTMLElement[]): void {
  overlays.forEach((el, i) => {
    const reason = el.id || `overlay${i}`;
    const sync = () => reactor.hold(reason, !el.hidden && el.isConnected);
    new MutationObserver(sync).observe(el, { attributes: true, attributeFilter: ['hidden'] });
    sync();
  });
}
