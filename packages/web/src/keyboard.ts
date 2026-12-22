import { pttDown, pttUp } from './audio/ptt';
import { stopSpeech } from './audio/playback';
import { $ } from './dom';
import { clientLog, send } from './net/socket';
import { S } from './state';
import { toggleHistory } from './ui/conversation';
import { closeLimits } from './ui/limits';
import { closePalette, openPalette } from './ui/palette';

/** Typing in a field (an empty message field does not count, so space still talks). */
const typing = () => {
  const el = document.activeElement as HTMLInputElement | null;
  if (el?.id === 'input' && !el.value) return false;
  return ['INPUT', 'TEXTAREA'].includes(el?.tagName ?? '');
};

/** Hold space to talk, V continuous listening, M mute, H history, ⌘K commands, Esc stops everything. */
export function initKeyboard(): void {
  addEventListener('keydown', e => {
    if (e.code === 'Space' && !typing()) (document.activeElement as HTMLElement | null)?.blur?.();
  });
  addEventListener('keydown', e => {
    const gate = $('gate');
    if (
      !gate.hidden &&
      !gate.classList.contains('leaving') &&
      (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space')
    ) {
      e.preventDefault();
      if (!e.repeat) $('wake').click();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.code === 'KeyK') {
      e.preventDefault();
      if ($('palette').hidden) openPalette();
      else closePalette();
      return;
    }
    if (e.code === 'Escape') {
      closePalette();
      $('settings').hidden = true;
      closeLimits();
      stopSpeech();
      send({ type: 'interrupt' });
      $('modal').hidden = true;
      $('drawer').hidden = true;
      return;
    }
    if (typing()) {
      if (e.code === 'Space' && !e.repeat)
        clientLog(`space in a text field (${document.activeElement?.id || document.activeElement?.tagName})`);
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) pttDown();
    } else if (e.code === 'KeyV') $('micChip').click();
    else if (e.code === 'KeyM') send({ type: 'settings', settings: { speak: !S.settings.speak } });
    else if (e.code === 'KeyH') toggleHistory();
  });
  addEventListener('keyup', e => {
    if (e.code === 'Space' && !typing()) {
      e.preventDefault();
      pttUp();
    }
  });
}
