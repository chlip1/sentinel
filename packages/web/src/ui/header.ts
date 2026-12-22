import { language, LOCALES, webText } from '@shared/locales';
import { MAX_PARALLEL, WEEKDAYS } from '@shared/protocol';
import type { AutostartState, BrainStatus } from '@shared/protocol';

import { $, esc } from '../dom';
import { MOBILE } from '../env';
import { reactor } from '../reactor/reactor';
import { S } from '../state';
import { bootStep } from './boot';

const text = webText.settings;

/** A pill in the settings menu: its state class and label. */
export function setChip(id: string, cls: '' | 'on' | 'warm', label: string): void {
  const el = $(id);
  el.classList.remove('on', 'warm');
  if (cls) el.classList.add(cls);
  el.querySelector('span:last-child')!.textContent = label;
}

/** The state button in the header: offline, thinking, speaking or online with the model. */
export function renderState(): void {
  const el = $('stateBtn');
  el.classList.remove('ok', 'busy', 'err');
  if (!S.online) {
    el.classList.add('err');
    $('stateText').textContent = webText.state.offline;
  } else if (S.thinking || S.brain.busy) {
    el.classList.add('busy');
    $('stateText').textContent = webText.state.thinking;
  } else if (S.speaking) {
    el.classList.add('ok');
    $('stateText').textContent = webText.state.speaking;
  } else {
    el.classList.add('ok');
    $('stateText').textContent = webText.state.online(S.brain.mode === 'deep' ? 'Opus' : 'Sonnet');
  }
}

/** Header, microphone dot and the reactor follow the conversation state. */
export function updateState(): void {
  renderState();
  $('micDot')?.classList.toggle('live', !!(S.ptt || S.vadActive || S.continuous));
  reactor.state =
    S.ptt || S.vadActive
      ? 'listening'
      : S.hearing
        ? 'hearing'
        : S.speaking
          ? 'speaking'
          : S.thinking
            ? 'thinking'
            : S.continuous
              ? 'listening'
              : 'idle';
}

export function renderBrain(st: BrainStatus): void {
  S.brain = st;
  bootStep('brain', !!st.running);
  const deep = st.mode === 'deep';
  setChip('mode', st.running ? (deep ? 'warm' : 'on') : '', text.brain(deep, !!st.running));
  if (!st.busy && S.thinking && !S.reply) S.thinking = false;
  if (st.busy) S.thinking = true;
  updateState();
}

/** Voices by name: `ui.voiceLabels` first, then the built-in ones; `vox:<name>` (a cloned voice) shows as <Name>. */
export function renderVoiceOptions(voices: string[] | undefined): void {
  const list = voices?.length ? voices : Object.keys(text.voices);
  const label = (v: string) =>
    S.ui.voiceLabels?.[v] ||
    text.voices[v] ||
    (v.startsWith('vox:') ? v.slice(4).replace(/^./, c => c.toUpperCase()) : v);
  $('voiceSelect').innerHTML = list.map(v => `<option value="${esc(v)}">${esc(label(v))}</option>`).join('');
}

/** Languages by their own names, so the switch can be found in any of them. */
export function renderLanguageOptions(): void {
  const select = $<HTMLSelectElement>('languageSelect');
  select.innerHTML = Object.values(LOCALES)
    .map(({ language: l }) => `<option value="${l.code}">${l.name}</option>`)
    .join('');
  select.value = language.code;
}

/** The briefing's switch, time, days and voice; the details hide while it is off. */
function renderBriefing(): void {
  const on = S.settings.briefing !== false;
  const time = S.settings.briefingTime || '07:30';
  const days = S.settings.briefingDays ?? [...WEEKDAYS];
  const label = !days.length
    ? text.briefingNoDays
    : days.length === WEEKDAYS.length
      ? text.briefingOn(time)
      : text.briefingSomeDays(time);
  setChip('briefChip', on ? 'on' : '', on ? label : text.briefingOff);
  for (const row of document.querySelectorAll<HTMLElement>('.srow.brief')) row.hidden = !on;
  const input = $<HTMLInputElement>('briefTime');
  if (document.activeElement !== input) input.value = time;
  $('briefDays').innerHTML = WEEKDAYS.map(
    d => `<button class="day${days.includes(d) ? ' on' : ''}" data-day="${d}">${esc(text.weekdays[d])}</button>`
  ).join('');
  const aloud = S.settings.briefingAloud !== false;
  setChip('briefAloudChip', aloud ? 'on' : '', aloud ? text.briefingAloudOn : text.briefingAloudOff);
}

/** The settings pills: voice, briefing, alerts, chosen voice and microphone mode. */
export function renderVoice(): void {
  setChip('voiceChip', S.settings.speak ? 'on' : '', S.settings.speak ? text.voiceOn : text.voiceOff);
  renderBriefing();
  setChip(
    'alertChip',
    S.settings.alerts !== false ? 'on' : '',
    S.settings.alerts !== false ? S.ui.alerts || text.alertsOn : text.alertsOff
  );
  if (S.settings.voice) $<HTMLSelectElement>('voiceSelect').value = S.settings.voice;
  renderParallel();
  setChip(
    'micChip',
    S.continuous ? (S.settings.wake ? 'warm' : 'on') : '',
    S.continuous ? (S.settings.wake ? text.micWakeWord : text.micContinuous) : MOBILE ? text.micButton : text.micSpace
  );
}

/** The number of agents at once (1–10): the window's own setting, or what the server works with now. */
export function renderParallel(): void {
  const select = $<HTMLSelectElement>('parallelSelect');
  if (!select.options.length) {
    select.innerHTML = Array.from(
      { length: MAX_PARALLEL },
      (_, i) => `<option value="${i + 1}">${i + 1}</option>`
    ).join('');
  }
  const n = S.settings.maxParallel ?? S.tasks.slots?.limit;
  if (n) select.value = String(n);
}

/**
 * “Start at login”, read-only: the window never changes the system, so the pill only says the state and its title
 * names the command. Hidden where the server cannot start at login (and with an older server).
 */
export function renderAutostart(state: AutostartState | null | undefined): void {
  const row = $('autostartChip').closest<HTMLElement>('.srow')!;
  row.hidden = $('autostartHint').hidden = !state;
  if (!state) return;
  const label = state.supervised ? text.autostartRunning : state.enabled ? text.autostartOn : text.autostartOff;
  setChip('autostartChip', state.supervised ? 'on' : state.enabled ? 'warm' : '', label);
  row.title = text.autostartHint;
  $('autostartHint').textContent = state.enabled ? text.autostartDisable : text.autostartEnable;
}
