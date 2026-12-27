import { browserSupportsWebAuthn } from '@simplewebauthn/browser';

import { language, webText } from '@shared/locales';
import { TOUCH_ID } from '@shared/protocol';
import type { TerminalStatus, Unlocked } from '@shared/protocol';

import { esc, qs, qsa } from '../dom';
import { MOBILE } from '../env';
import { holdWhileShown } from '../reactor/reactor';
import {
  claimHandoff,
  enrol,
  enrolTouchId,
  fetchStatus,
  readableCode,
  removePasskey,
  reopen,
  startHandoff,
  TouchIdError,
  unlock,
  unlockWithTouchId,
  wasCancelled,
} from './api';
import { currentPass, hasPass, keepPass } from './pass';
import { openTerminal } from './view';
import type { LiveTerminal, TerminalEnd } from './view';

const CLAIM_EVERY_MS = 1000;
const text = webText.terminal;

interface Screen {
  title: string;
  html?: string;
  /** What happened a moment ago. */
  note?: string;
  buttons?: { label: string; run: () => unknown }[];
}

let panel: HTMLElement | null = null;
let live: LiveTerminal | null = null;
/** Grows with every new screen, so an answer that comes too late changes nothing. */
let step = 0;

const part = (name: string) => qs(`.term${name}`, panel!);
const message = (e: unknown) => {
  if (wasCancelled(e)) return text.cancelled;
  return e instanceof TouchIdError ? text.touchId.failed : (e as Error)?.message || String(e);
};
const clock = (at: number) => new Date(at).toLocaleTimeString(language.tag, { hour: '2-digit', minute: '2-digit' });

function build(): HTMLElement {
  const el = document.createElement('section');
  el.className = 'term';
  el.id = 'terminal';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', text.title);
  el.innerHTML = `<div class="termBox"><i class="c tl"></i><i class="c tr"></i><i class="c bl"></i><i class="c br"></i>
    <div class="hudHead"><h3>${text.title}</h3><span class="termState"></span><button class="link termLock" type="button" hidden>${text.lock}</button><button class="x termClose" type="button" aria-label="${webText.panels.hide}">×</button></div>
    <div class="termAsk"></div><div class="termScreen" hidden></div><div class="termKeys" role="toolbar" aria-label="${text.keys.label}" hidden></div></div>`;
  for (const type of ['keydown', 'keyup', 'keypress', 'paste'] as const) {
    el.addEventListener(type, e => {
      e.stopPropagation();
      if (type === 'keydown' && (e as KeyboardEvent).key === 'Escape' && !live) close();
    });
  }
  document.body.append(el);
  holdWhileShown(el);
  return el;
}

function show({ title, html = '', note, buttons = [] }: Screen): void {
  step++;
  part('Screen').hidden = part('Keys').hidden = part('Lock').hidden = true;
  part('State').textContent = '';
  const ask = part('Ask');
  ask.hidden = false;
  ask.innerHTML = `${note ? `<p class="termNote" role="status">${esc(note)}</p>` : ''}<h4>${esc(title)}</h4>${html}<div class="termButtons">${buttons.map(b => `<button type="button">${esc(b.label)}</button>`).join('')}</div>`;
  qsa<HTMLButtonElement>('.termButtons button', ask).forEach((b, i) => {
    b.onclick = () => void buttons[i]!.run();
  });
  ask.querySelector<HTMLButtonElement>('.termButtons button')?.focus();
}

const paragraph = (s: string) => `<p>${esc(s)}</p>`;
const codeBlock = (code: string) => `<div class="termCode">${readableCode(code)}</div>`;

/** The passkeys, shown on the Mac only: remove one, add another, and where to add one for the phone. */
function passkeyList(s: TerminalStatus): string {
  if (!s.onThisMac || !s.passkeys.length) return '';
  const { passkeys } = text;
  const rows = s.passkeys.map(p => {
    const added = passkeys.added(new Date(p.added).toLocaleDateString(language.tag));
    return `<li><span><b>${esc(p.rpId === TOUCH_ID ? passkeys.touchId : p.rpId)}</b><small>${added}${p.synced ? ` · ${passkeys.synced}` : ''}</small></span><button type="button" class="link" data-remove="${esc(p.id)}">${passkeys.remove}</button></li>`;
  });
  const missing = s.remoteUrls.filter(url => !s.passkeys.some(p => p.rpId === new URL(url).hostname));
  const links = missing.map(url => `<a href="${esc(url)}/?terminal" target="_blank" rel="noreferrer">${esc(url)}</a>`);
  const add = s.rpId && s.enrolled ? `<button type="button" class="link" data-add>${passkeys.addAnother}</button>` : '';
  return `<details class="termPasskeys"><summary>${passkeys.title} (${rows.length})</summary><ul>${rows.join('')}</ul>${add}${links.length ? `<p>${passkeys.forPhone} ${links.join(', ')}</p>` : ''}</details>`;
}

const connect = ({ ticket, pass }: Unlocked, idleMinutes: number) => {
  step++;
  keepPass(pass);
  part('Ask').hidden = true;
  part('Screen').hidden = part('Keys').hidden = part('Lock').hidden = false;
  part('State').textContent = text.connecting;
  live = openTerminal(part('Screen'), part('Keys'), ticket!, {
    ready: () => (part('State').textContent = pass ? text.liveUntil(clock(pass.until)) : text.live(idleMinutes)),
    ended: (why: TerminalEnd) => {
      live = null;
      if (['user', 'expired', 'revoked'].includes(why)) keepPass(null);
      if (!panel!.hidden) void refresh(text.reasons[why]);
    },
  });
};

async function onUnlock(s: TerminalStatus, ask: () => Promise<Unlocked>) {
  const now = step;
  try {
    const unlocked = await ask();
    if (step === now && unlocked.ticket) connect(unlocked, s.idleMinutes);
  } catch (e) {
    if (step === now) await refresh(message(e));
  }
}

/** Within an unlock that still holds. The server may have ended it earlier, e.g. with a restart. */
async function onReopen(s: TerminalStatus) {
  const now = step;
  const pass = await currentPass();
  const unlocked = pass && (await reopen(pass).catch(() => null));
  if (step !== now) return;
  if (unlocked) return connect(unlocked, s.idleMinutes);
  keepPass(null);
  await refresh();
}

async function onEnrol(add = enrol) {
  const now = step;
  try {
    await add(code => {
      if (step !== now) return;
      show({ title: text.enrol.confirm, html: paragraph(text.enrol.confirmText) + codeBlock(code) });
    });
    if (!panel!.hidden) await refresh();
  } catch (e) {
    if (!panel!.hidden) await refresh(message(e));
  }
}

/** The app without Touch ID: a page in the browser unlocks it, and the code ties that page to this window. */
async function onHandoff(s: TerminalStatus) {
  try {
    const { code, secret, url } = await startHandoff();
    window.open(url, '_blank', 'noreferrer');
    show({
      title: text.browser.waiting,
      html: paragraph(text.browser.waitingText) + codeBlock(code),
      buttons: [{ label: text.browser.cancel, run: () => refresh() }],
    });
    for (const now = step; step === now; await new Promise(r => setTimeout(r, CLAIM_EVERY_MS))) {
      const unlocked = await claimHandoff(secret);
      if (unlocked.ticket && step === now) connect(unlocked, s.idleMinutes);
    }
  } catch (e) {
    if (!panel!.hidden && !live) await refresh(message(e));
  }
}

const openPage = (url: string) => window.open(`${url}/?terminal`, '_blank', 'noreferrer');

function openScreen(s: TerminalStatus, until: number, note?: string): Screen {
  const { title, text: about, button } = text.open;
  const html = paragraph(about(clock(until))) + passkeyList(s);
  return { title, note, html, buttons: [{ label: button, run: () => onReopen(s) }] };
}

function touchIdScreen(s: TerminalStatus, note?: string): Screen {
  const { locked, touchId } = text;
  const browser = s.enrolled && !s.appOnly ? [{ label: touchId.browser, run: () => onHandoff(s) }] : [];
  return s.touchId
    ? {
        title: locked.title,
        note,
        html: paragraph(touchId.text) + passkeyList(s),
        buttons: [{ label: touchId.button, run: () => onUnlock(s, unlockWithTouchId) }, ...browser],
      }
    : {
        title: touchId.enrolTitle,
        note,
        html: paragraph(touchId.enrolText) + passkeyList(s),
        buttons: [{ label: touchId.enrol, run: () => onEnrol(enrolTouchId) }, ...browser],
      };
}

function lockedScreen(s: TerminalStatus, touchIdWorks: boolean, note?: string): Screen {
  const { locked, browser, localhost, onMac } = text;
  const list = passkeyList(s);
  if (touchIdWorks) return touchIdScreen(s, note);
  if (window.sentinelDesktop && s.appOnly) return { title: locked.title, note, html: paragraph(text.touchId.needed) };
  if (window.sentinelDesktop) {
    return s.enrolled
      ? {
          title: locked.title,
          note,
          html: paragraph(browser.text) + list,
          buttons: [{ label: browser.unlock, run: () => onHandoff(s) }],
        }
      : {
          title: text.enrol.title,
          note,
          html: paragraph(browser.text) + list,
          buttons: [
            { label: browser.enrol, run: () => openPage(s.localUrl) },
            { label: text.retry, run: () => refresh() },
          ],
        };
  }
  if (!s.rpId) {
    return {
      title: localhost.title,
      note,
      html: paragraph(localhost.text),
      buttons: [{ label: localhost.button, run: () => openPage(s.localUrl) }],
    };
  }
  if (!browserSupportsWebAuthn()) return { title: text.unsupported, note };
  if (s.enrolled) {
    return {
      title: locked.title,
      note,
      html: paragraph(locked.text) + list,
      buttons: [{ label: locked.button, run: () => onUnlock(s, unlock) }],
    };
  }
  if (s.onThisMac) {
    return {
      title: text.enrol.title,
      note,
      html: paragraph(text.enrol.text) + list,
      buttons: [{ label: text.enrol.button, run: () => onEnrol() }],
    };
  }
  return {
    title: onMac.title,
    note,
    html: paragraph(onMac.text(location.origin)),
    buttons: [{ label: text.retry, run: () => refresh() }],
  };
}

/** `enter`: goes straight in while an unlock still holds. */
async function refresh(note?: string, enter = false): Promise<void> {
  if (part('Ask').hidden) show({ title: text.checking });
  const now = ++step;
  try {
    const [s, pass, touchIdWorks] = await Promise.all([
      fetchStatus(),
      currentPass(),
      window.sentinelDesktop?.terminal?.touchIdWorks().catch(() => false) ?? false,
    ]);
    if (step !== now) return;
    if (pass && enter) return await onReopen(s);
    show(pass ? openScreen(s, pass.until, note) : lockedScreen(s, touchIdWorks, note));
    qsa('[data-remove]', panel!).forEach(b => {
      b.onclick = () =>
        void removePasskey(b.dataset.remove!).then(
          () => refresh(),
          e => refresh(message(e))
        );
    });
    const add = panel!.querySelector<HTMLElement>('[data-add]');
    if (add) add.onclick = () => void onEnrol();
  } catch (e) {
    if (step === now)
      show({ title: text.title, note: message(e), buttons: [{ label: text.retry, run: () => refresh() }] });
  }
}

/** The phone's keyboard covers the page instead of shrinking it, so the panel follows the part that stays visible. */
function followKeyboard() {
  const view = window.visualViewport;
  if (!MOBILE || !view) return;
  const place = () => {
    panel!.style.setProperty('--term-top', `${view.offsetTop}px`);
    panel!.style.setProperty('--term-height', `${view.height}px`);
    panel!.classList.toggle('withKeyboard', innerHeight - view.height > 120);
  };
  view.addEventListener('resize', place);
  view.addEventListener('scroll', place);
  place();
}

/** On the phone closing locks. On the Mac the unlock holds until its end or “Lock”. The programs keep running. */
function close(): void {
  step++;
  panel!.hidden = true;
  if (hasPass()) live?.leave();
  else live?.lock();
}

export function open(): void {
  if (!panel) {
    panel = build();
    part('Close').onclick = close;
    part('Lock').onclick = () => live?.lock();
    followKeyboard();
  } else if (!panel.hidden) return;
  panel.hidden = false;
  void refresh(undefined, true);
}
