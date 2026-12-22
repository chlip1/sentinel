import { WEEKDAYS } from '@shared/protocol';
import type { LanguageCode, Weekday } from '@shared/protocol';

import { ask } from '../actions';
import { stopSpeech } from '../audio/playback';
import { toggleContinuous } from '../audio/ptt';
import { $, $maybe } from '../dom';
import { MOBILE } from '../env';
import { send } from '../net/socket';
import { S } from '../state';
import { setView } from '../mobile/nav';
import { renderReply, toggleHistory } from './conversation';
import { renderLanguageOptions, renderParallel } from './header';
import { openPalette } from './palette';

export function closeSettings(): void {
  $('settings').hidden = true;
  $('settingsBtn').classList.remove('open');
}

/** The message field, the settings menu and its pills, and the header buttons. */
export function initControls(): void {
  $<HTMLFormElement>('ask').onsubmit = e => {
    e.preventDefault();
    const input = $<HTMLInputElement>('input');
    const v = input.value.trim();
    if (!v) return;
    if (MOBILE) setView('talk');
    stopSpeech();
    send({ type: 'say', text: v });
    input.value = '';
  };
  $('mode').onclick = () => send({ type: 'mode', mode: S.brain.mode === 'deep' ? 'fast' : 'deep' });
  $('newSession').onclick = () => {
    S.reply = '';
    $('you').textContent = '';
    renderReply(false);
    send({ type: 'newSession' });
  };
  $('voiceChip').onclick = () => send({ type: 'settings', settings: { speak: !S.settings.speak } });
  $('micChip').onclick = () => {
    if (!S.continuous) toggleContinuous();
    else if (!S.settings.wake) send({ type: 'settings', settings: { wake: true } });
    else {
      send({ type: 'settings', settings: { wake: false } });
      toggleContinuous();
    }
  };
  $maybe('quick')
    ?.querySelectorAll<HTMLElement>('[data-q]')
    .forEach(b => (b.onclick = () => ask(b.dataset.q!)));
  $('historyBtn').onclick = () => {
    $('settings').hidden = true;
    toggleHistory();
  };
  $('settingsBtn').onclick = e => {
    e.stopPropagation();
    $('settings').hidden = !$('settings').hidden;
    $('settingsBtn').classList.toggle('open', !$('settings').hidden);
  };
  addEventListener('click', e => {
    if (!$('settings').hidden && !$('settings').contains(e.target as Node) && e.target !== $('settingsBtn'))
      closeSettings();
  });
  $('stateBtn').onclick = e => {
    e.stopPropagation();
    $('settingsBtn').click();
  };
  $<HTMLSelectElement>('voiceSelect').onchange = () =>
    send({ type: 'settings', settings: { voice: $<HTMLSelectElement>('voiceSelect').value } });
  renderLanguageOptions();
  $<HTMLSelectElement>('languageSelect').onchange = () =>
    send({
      type: 'settings',
      settings: { language: $<HTMLSelectElement>('languageSelect').value as LanguageCode },
    });
  renderParallel();
  $<HTMLSelectElement>('parallelSelect').onchange = () =>
    send({ type: 'settings', settings: { maxParallel: Number($<HTMLSelectElement>('parallelSelect').value) } });
  $('briefChip').onclick = () => send({ type: 'settings', settings: { briefing: S.settings.briefing === false } });
  $<HTMLInputElement>('briefTime').onchange = () => {
    const time = $<HTMLInputElement>('briefTime').value;
    if (/^\d{2}:\d{2}$/.test(time)) send({ type: 'settings', settings: { briefingTime: time } });
  };
  $('briefDays').onclick = e => {
    const day = (e.target as HTMLElement).closest<HTMLElement>('[data-day]')?.dataset.day as Weekday | undefined;
    if (!day) return;
    const days = S.settings.briefingDays ?? [...WEEKDAYS];
    const next = days.includes(day) ? days.filter(d => d !== day) : [...days, day];
    send({ type: 'settings', settings: { briefingDays: WEEKDAYS.filter(d => next.includes(d)) } });
  };
  $('briefAloudChip').onclick = () =>
    send({ type: 'settings', settings: { briefingAloud: S.settings.briefingAloud === false } });
  $('alertChip').onclick = () => send({ type: 'settings', settings: { alerts: S.settings.alerts === false } });
  $('paletteBtn').onclick = () => openPalette();
}
