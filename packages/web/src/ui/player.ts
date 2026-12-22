import { webText } from '@shared/locales';
import type { Player } from '@shared/protocol';
import type { PlayerAction } from '@shared/protocol';

import { $maybe, qs, setText } from '../dom';
import { MOBILE } from '../env';
import { send } from '../net/socket';

const text = webText.player;

const DESKTOP_PLAYER = `<button data-a="previous" title="${text.previous}">⏮</button><button data-a="toggle"></button><button data-a="next" title="${text.next}">⏭</button><span></span>`;

/** Phone: SVG icons instead of ⏮ ▶ ⏸ (iOS may show those as emoji). */
const MINI_PLAYER = `<span class="mpEq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
  <span class="mpText"><b class="mpTrack"></b><span class="mpArtist"></span></span>
  <button data-a="previous" aria-label="${text.previous}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 6v12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M19 6.5v11a.6.6 0 0 1-.9.5L9.8 12.5a.6.6 0 0 1 0-1l8.3-5.5a.6.6 0 0 1 .9.5Z" fill="currentColor"/></svg></button>
  <button data-a="toggle" class="mpPlay" aria-label="${text.play}"><svg class="i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.6v12.8a.8.8 0 0 0 1.2.7l10-6.4a.8.8 0 0 0 0-1.4l-10-6.4a.8.8 0 0 0-1.2.7Z" fill="currentColor"/></svg><svg class="i-pause" viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/></svg></button>
  <button data-a="next" aria-label="${text.next}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 6v12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M5 6.5v11a.6.6 0 0 0 .9.5l8.3-5.5a.6.6 0 0 0 0-1L5.9 6a.6.6 0 0 0-.9.5Z" fill="currentColor"/></svg></button>`;

/** Created on first use: in the header on desktop, under it on the phone (no room in the header). */
function createPlayer(): HTMLElement {
  const box = document.createElement('div');
  box.id = 'player';
  box.innerHTML = MOBILE ? MINI_PLAYER : DESKTOP_PLAYER;
  box.onclick = e => {
    const b = (e.target as Element).closest<HTMLElement>('[data-a]');
    if (!b) return;
    const a = b.dataset.a!;
    const action = (a === 'toggle' ? (box.dataset.playing ? 'pause' : 'play') : a) as PlayerAction;
    send({ type: 'player', action });
    b.blur();
  };
  const right = qs('.top .right');
  if (MOBILE) qs('.top').after(box);
  else right.parentElement!.insertBefore(box, right);
  return box;
}

/** The music widget from a module (`player` panel); `null` hides it. */
export function renderPlayer(p: Player | null | undefined): void {
  const box = $maybe('player') ?? createPlayer();
  box.hidden = !p;
  document.body.classList.toggle('hasPlayer', !!p);
  if (!p) return;
  box.dataset.playing = p.playing ? '1' : '';
  if (MOBILE) {
    setText(qs('.mpTrack', box), p.track || '');
    setText(qs('.mpArtist', box), p.artist || '');
    qs('[data-a="toggle"]', box).setAttribute('aria-label', p.playing ? text.pause : text.play);
    return;
  }
  qs('[data-a="toggle"]', box).textContent = p.playing ? '⏸' : '▶';
  qs('span', box).textContent = `${p.track} · ${p.artist}`;
}
