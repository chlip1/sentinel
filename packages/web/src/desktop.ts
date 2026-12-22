import type { DesktopBridge } from '@shared/protocol';

import { mic } from './audio/mic';
import { onPtt, pttCancel, pttDown, pttUp } from './audio/ptt';
import { $ } from './dom';
import { S } from './state';

declare global {
  interface Window {
    sentinelDesktop?: DesktopBridge;
  }
}

/** How long the first press waits for the microphone after waking the window up. */
const MIC_WAIT_MS = 10_000;
/** The shortcut has no key-up, so a recording left running is dropped rather than sent. */
const MAX_TALK_MS = 120_000;

let waiting = false;

async function micReady(): Promise<boolean> {
  const gate = $('gate');
  if (!gate.hidden && !gate.classList.contains('leaving')) $('wake').click();
  for (let left = MIC_WAIT_MS; !mic.vad && left > 0; left -= 100) await new Promise(r => setTimeout(r, 100));
  return !!mic.vad;
}

/** The first press talks, the second one sends. */
async function toggleTalk() {
  if (S.ptt) return pttUp();
  if (waiting) return;
  waiting = true;
  const ready = await micReady();
  waiting = false;
  if (ready) pttDown();
}

/** Connects push-to-talk with the desktop app; in a browser it does nothing. */
export function initDesktop(): void {
  const app = window.sentinelDesktop;
  if (!app) return;
  let limit: ReturnType<typeof setTimeout> | undefined;
  onPtt(on => {
    app.talking(on);
    clearTimeout(limit);
    if (on) limit = setTimeout(pttCancel, MAX_TALK_MS);
  });
  app.onToggleTalk(() => void toggleTalk());
}
