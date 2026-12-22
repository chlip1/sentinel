import { webText } from '@shared/locales';

import { ask } from '../actions';
import { mic, restartMic } from '../audio/mic';
import { audio, resumeAudio } from '../audio/playback';
import { pttCancel, pttDown, pttUp } from '../audio/ptt';
import { $, qs } from '../dom';
import { send } from '../net/socket';
import { S } from '../state';
import { lastPortfolio } from '../ui/portfolio';
import { setTab } from '../ui/tabs';
import { toast } from '../ui/toasts';
import { keepAwake } from './lifecycle';
import { mCurrent, setView, syncMhead, syncMhello, syncMnav } from './nav';
import { setupPush } from './push';

const TAP_MS = 300;
const text = webText.phone;

const PTT_BUTTON = `<span class="pttLvl" aria-hidden="true"></span>
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>
    <span class="pttText"><span class="t-idle">${text.ptt.idle}</span><span class="t-listen">${text.ptt.listening}</span><span class="t-hear">${text.ptt.hearing}</span><span class="t-think">${text.ptt.thinking}</span><span class="t-speak">${text.ptt.speaking}</span></span>`;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, id: string, html = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.id = id;
  el.className = id;
  el.innerHTML = html;
  return el;
}

/** The tab bar, the "more" sheet, the panel title and the empty-conversation hint. */
function buildChrome() {
  const nav = element('nav', 'mnav');
  nav.setAttribute('aria-label', text.views);
  $('ask').closest('.dock')!.after(nav);

  const more = element(
    'div',
    'mmore',
    `<div class="mmoreSheet" role="menu"><div class="mmoreHead">${webText.views.more}</div><div class="mmoreList"></div></div>`
  );
  more.hidden = true;
  document.body.appendChild(more);

  $('tabs').after(element('div', 'mhead'));
  const prsHead = element('div', 'mheadPrs');
  prsHead.className = 'mhead';
  $('prPane').before(prsHead);

  const hello = element(
    'div',
    'mhello',
    `<span class="mhOrb" aria-hidden="true"></span><b>${text.hello.title}</b><span>${text.hello.text}</span><div class="mchips"></div>`
  );
  qs('.talk').prepend(hello);
  hello.onclick = e => {
    const b = (e.target as Element).closest<HTMLElement>('[data-ask]');
    if (b) ask(b.dataset.ask!);
  };

  const go = (m: string) => {
    if (m === 'more') {
      more.hidden = !more.hidden;
      return;
    }
    if (m === 'talk' || m === 'worth' || m === 'prs') return setView(m);
    const prev = mCurrent();
    setTab(m);
    setView('panel', prev);
  };
  nav.onclick = e => {
    const b = (e.target as Element).closest<HTMLElement>('[data-m]');
    if (b) go(b.dataset.m!);
  };
  more.onclick = e => {
    const b = (e.target as Element).closest<HTMLElement>('[data-m]');
    if (b) go(b.dataset.m!);
    else if (!(e.target as Element).closest('.mmoreSheet')) more.hidden = true;
  };
}

/** Keeps the tab bar, titles and hint in step with tabs, panels and lists changing underneath. */
function observe() {
  const sync = () => {
    syncMnav();
    syncMhello();
  };
  new MutationObserver(sync).observe($('tabs'), {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['class', 'hidden'],
  });
  new MutationObserver(sync).observe($('ltabs'), { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(() => syncMhead(mCurrent())).observe($('todos'), { childList: true });
  new MutationObserver(() => syncMhead(mCurrent())).observe($('habitPane'), { childList: true });
  new MutationObserver(() => syncMhead(mCurrent())).observe($('prPane'), { childList: true });
  new MutationObserver(() => syncMhead(mCurrent())).observe($('queuePane'), { childList: true });
  const worthWait = () => qs('.side.left').classList.toggle('mwait', !lastPortfolio);
  new MutationObserver(worthWait).observe($('total'), { childList: true });
  worthWait();
}

/** Hold to talk, release to send; a short tap only interrupts the voice. */
function buildPttButton(): HTMLButtonElement {
  const ptt = document.createElement('button');
  ptt.type = 'button';
  ptt.id = 'ptt';
  ptt.className = 'ptt';
  ptt.innerHTML = PTT_BUTTON;
  ptt.setAttribute('aria-label', text.ptt.label);
  $('ask').after(ptt);
  let downAt = 0;
  let wasSpeaking = false;
  ptt.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    e.preventDefault();
    try {
      ptt.setPointerCapture(e.pointerId);
    } catch {}
    resumeAudio();
    if (!mic.vad) {
      toast({ ...webText.mic.notReady, tone: 'amber' });
      return;
    }
    wasSpeaking = S.speaking;
    downAt = Date.now();
    setView('talk');
    pttDown();
    ptt.classList.add('down');
    navigator.vibrate?.(12);
  });
  const release = () => {
    if (!ptt.classList.contains('down')) return;
    ptt.classList.remove('down');
    if (Date.now() - downAt < TAP_MS) {
      pttCancel();
      if (!wasSpeaking) toast({ ...webText.mic.tapped, tone: 'amber' });
      return;
    }
    pttUp();
  };
  ptt.addEventListener('pointerup', release);
  ptt.addEventListener('pointercancel', release);
  ptt.addEventListener('lostpointercapture', release);
  ptt.addEventListener('contextmenu', e => e.preventDefault());
  return ptt;
}

/**
 * The phone layout: the conversation view (agent cards and the replies), the net worth, the pull requests or a panel
 * with the right panel's tabs, talking with the hold-to-talk button. The screen stays on (Wake Lock), and coming back
 * from the background resumes audio and the microphone (iOS suspends them with the page).
 */
export function setupMobile(): void {
  buildChrome();
  observe();
  setView('talk');
  const ptt = buildPttButton();
  setupPush();

  qs('span', $('paletteBtn')).textContent = '⌘';
  $<HTMLInputElement>('input').placeholder = text.placeholder;
  $('input').setAttribute('enterkeyhint', 'send');

  document.addEventListener('visibilitychange', () => {
    if (!audio.ready) return;
    send({ type: 'audioOut', on: !document.hidden });
    if (document.hidden) {
      if (S.ptt) pttCancel();
      ptt.classList.remove('down');
      return;
    }
    resumeAudio();
    void keepAwake();
    if (!mic.stream || mic.stream.getAudioTracks().every(t => t.readyState === 'ended'))
      void restartMic('back from the background');
  });
}
