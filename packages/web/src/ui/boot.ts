import { webText } from '@shared/locales';

import { $, qs } from '../dom';
import { MOBILE } from '../env';

type BootStep = 'link' | 'brain' | 'speech' | 'data';

const boot: Record<BootStep, boolean> = { link: false, brain: false, speech: false, data: false };
const ORDER: BootStep[] = ['link', 'brain', 'speech', 'data'];

/** The start screen's progress: the wake button unlocks once the link, the brain and speech are up. */
export function bootStep(k: BootStep, ok = true): void {
  if (boot[k] === ok) return;
  boot[k] = ok;
  qs(`#boot [data-k="${k}"]`)?.classList.toggle('ok', ok);
  const ready = boot.link && boot.brain && boot.speech;
  const wake = $<HTMLButtonElement>('wake');
  wake.disabled = !ready;
  wake.classList.toggle('ready', ready);
  const done = ORDER.filter(x => boot[x]).length;
  $('bootFill').style.width = `${Math.max(6, (done / 4) * 100)}%`;
  const next = ORDER.find(x => !boot[x]);
  $('gateSub').textContent = ready
    ? MOBILE
      ? webText.boot.tapToWake
      : webText.boot.enterToWake
    : next
      ? webText.boot[next]
      : '';
  $('gateSub').classList.toggle('ready', ready);
}
