import { webText } from '@shared/locales';
import type { Toast } from '@shared/protocol';

import { $, esc } from '../dom';
import { S } from '../state';
import { openAgent } from './agent-modal';

const TONES = { amber: 'var(--amber)', loss: 'var(--loss)', gain: 'var(--gain)' };

/** A notice above the input; an agent's notice opens the agent when clicked. */
export function toast(m: Toast | string): void {
  const t: Toast = typeof m === 'string' ? { title: m, tone: 'amber' } : m;
  const el = document.createElement('div');
  el.className = 'toast';
  const color = t.agent
    ? S.agents[t.agent]?.color
    : t.tone === 'amber'
      ? TONES.amber
      : t.tone === 'loss'
        ? TONES.loss
        : TONES.gain;
  el.style.setProperty('--c', color as string);
  el.innerHTML = `<div><b>${esc(t.title)}</b><span>${esc(t.text || '')}</span></div><span>${t.agent ? webText.toast.show : ''}</span>`;
  el.onclick = () => {
    if (t.agent) void openAgent(t.agent);
    el.remove();
  };
  $('toasts').appendChild(el);
  setTimeout(
    () => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 320);
    },
    t.agent ? 9000 : 12000
  );
}
