import { webText } from '@shared/locales';
import type { Approval, ApprovalState, ApprovalStep } from '@shared/protocol';

import type { Way } from '../approval/confirm';
import { esc, qs, qsa } from '../dom';
import { timeLeft } from '../format';
import { holdWhileShown } from '../reactor/reactor';
import { planHtml, planSummary } from '../render/plan';
import { openTerminalPanel } from './terminal';

const text = webText.approval;
const SHOWN_CHARS = 200_000;
const ACTIVE: ApprovalState[] = ['preparing', 'waiting', 'running'];
const STEP_MARK: Record<ApprovalStep['state'], string> = { pending: '○', running: '◐', done: '●', failed: '✕' };

/** The passkey code is a separate file, loaded with the first request. */
const confirm = () => import('../approval/confirm');

let panel: HTMLElement | null = null;
let strip: HTMLButtonElement;
let current: Approval | null = null;
let way: { way: Way; url: string } | null = null;
let note = '';
let busy = false;
let sureToStop = false;
let stopping = false;

const part = (name: string) => qs(`.appr${name}`, panel!);

function hide(): void {
  panel!.hidden = true;
  drawStrip();
}

function open(): void {
  panel!.hidden = false;
  drawStrip();
  if (document.activeElement === document.body) part('Box').focus({ preventScroll: true });
}

function build(): void {
  panel = document.createElement('section');
  panel.className = 'appr';
  panel.id = 'approval';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', text.title);
  panel.innerHTML = `<div class="apprBox" tabindex="-1"><i class="c tl"></i><i class="c tr"></i><i class="c bl"></i><i class="c br"></i>
    <div class="hudHead"><h3>${text.title}</h3><span class="apprLeft"></span><button class="x apprClose" type="button" aria-label="${webText.panels.hide}">×</button></div>
    <div class="apprBody"><div class="apprAbout"></div><h5>${text.output}</h5><pre class="apprOutput"></pre></div>
    <div class="apprFoot"><p class="apprNote" role="status"></p><div class="apprButtons"></div></div></div>`;
  panel.addEventListener('keydown', e => {
    if (e.key === 'Escape') hide();
    if (e.key === 'Escape' || (e.target as Element).tagName === 'BUTTON') e.stopPropagation();
  });
  strip = document.createElement('button');
  strip.type = 'button';
  strip.className = 'apprStrip';
  strip.hidden = true;
  strip.onclick = open;
  document.body.append(panel, strip);
  holdWhileShown(panel);
  part('Close').onclick = hide;
  setInterval(drawTime, 1000);
}

function drawStrip(): void {
  const state = current && text.strip[current.state];
  strip.hidden = !panel!.hidden || !state;
  if (state) strip.textContent = `${current!.name} · ${state}`;
}

function drawTime(): void {
  part('Left').textContent = current?.expires ? text.left(timeLeft(current.expires - Date.now())) : '';
}

const stepList = (title: string, steps: ApprovalStep[]) =>
  steps.length
    ? `<h5>${title}</h5><ol>${steps.map(s => `<li class="${s.state}"><i aria-hidden="true">${STEP_MARK[s.state]}</i><code>${esc(s.command)}</code></li>`).join('')}</ol>`
    : '';

function drawAbout(a: Approval): void {
  const { code } = a;
  const commit = code && [code.branch, code.commit.slice(0, 8), code.subject].filter(Boolean).join(' · ');
  const warnings = [
    a.firstTime && text.firstTime,
    code ? code.changed > 0 && text.uncommitted(code.changed) : !a.content && a.state !== 'preparing' && text.noGit,
    a.cut && text.cut(a.logFile),
  ].filter((w): w is string => !!w);
  const summary = planSummary(a.output);
  const sends = a.content
    ? `<h5>${text.sends}: ${esc(a.content.label)}</h5><pre class="apprContent">${a.content.text ? esc(a.content.text) : `<i>${text.sendsNothing}</i>`}</pre>`
    : '';
  part('About').innerHTML = `<h4>${esc(a.name)}</h4><p class="apprState ${a.state}">${text.states[a.state]}</p>
    ${a.error ? `<p class="apprWarn">${esc(a.error)}</p>` : ''}${ACTIVE.includes(a.state) ? warnings.map(w => `<p class="apprWarn">${esc(w)}</p>`).join('') : ''}
    <dl>${a.content ? `<dt>${text.target}</dt><dd><code>${esc(a.content.target)}</code></dd>` : ''}<dt>${text.folder}</dt><dd><code>${esc(a.dir)}</code></dd>${commit ? `<dt>${text.code}</dt><dd>${esc(commit)}</dd>` : ''}</dl>
    ${sends}
    ${stepList(
      text.prepared,
      a.steps.filter(s => s.phase === 'prepare')
    )}${stepList(
      text.toRun,
      a.steps.filter(s => s.phase === 'run')
    )}
    ${summary ? `<p class="apprSummary">${planHtml(summary)}</p>` : ''}`;
}

function drawOutput(a: Approval): void {
  const output = part('Output');
  if (a.state === 'waiting') output.innerHTML = planHtml(a.output);
  else output.textContent = a.output || text.noOutput;
}

interface Button {
  label: string;
  run(): unknown;
  main?: boolean;
  disabled?: boolean;
}

/** Adding the key happens in the terminal's panel, so afterwards the owner has this window look again. */
function addKey(): void {
  way = null;
  drawFoot();
  openTerminalPanel();
}

function waitingButtons(a: Approval): Button[] {
  const no = { label: text.decline, run: () => tell(async c => void (await c.decline(a.id))), disabled: busy };
  if (!way) return [{ label: webText.terminal.retry, run: lookForWay }, no];
  const { url } = way;
  const yes: Record<Way, Button> = {
    touchId: { label: text.approveTouchId, run: () => approve(a, 'touchId') },
    passkey: { label: text.approve, run: () => approve(a, 'passkey') },
    browser: { label: text.approveInBrowser, run: () => window.open(url, '_blank', 'noreferrer') },
    addKey: { label: text.addKey, run: addKey },
  };
  return [{ ...yes[way.way], main: true, disabled: busy }, no];
}

function buttons(a: Approval): Button[] {
  if (a.state === 'waiting') return waitingButtons(a);
  if (a.state === 'preparing')
    return [{ label: text.decline, run: () => tell(async c => void (await c.decline(a.id))) }];
  if (a.state !== 'running') return [{ label: text.close, run: hide }];
  if (stopping) return [{ label: text.stopping, run: () => {}, disabled: true }];
  const ask = () => {
    sureToStop = true;
    drawFoot();
  };
  const stop = () => {
    stopping = true;
    void tell(async c => void (await c.stop(a.id)));
  };
  return [{ label: sureToStop ? text.stopSure : text.stop, run: sureToStop ? stop : ask }];
}

function drawFoot(): void {
  const a = current!;
  const hint =
    a.state !== 'waiting'
      ? ''
      : way?.way === 'browser'
        ? text.browserText
        : way?.way === 'addKey'
          ? text.addKeyText
          : '';
  part('Note').textContent = note || hint;
  const list = buttons(a);
  const box = part('Buttons');
  box.innerHTML = list
    .map(
      b =>
        `<button type="button" class="${b.main ? 'main' : ''}" ${b.disabled ? 'disabled' : ''}>${esc(b.label)}</button>`
    )
    .join('');
  qsa<HTMLButtonElement>('button', box).forEach((b, i) => (b.onclick = () => void list[i]!.run()));
}

async function tell(run: (c: Awaited<ReturnType<typeof confirm>>) => Promise<void>): Promise<void> {
  const c = await confirm();
  try {
    await run(c);
  } catch (e) {
    const why = c.whatHappened(e);
    note = why === 'cancelled' ? text.cancelled : why === 'touchId' ? text.touchIdFailed : why;
  }
  busy = false;
  drawFoot();
}

/** The digest is of what this window shows. If the request has changed since, the server refuses. */
function approve(a: Approval, by: 'touchId' | 'passkey'): void {
  busy = true;
  note = text.confirming;
  drawFoot();
  void tell(async c => {
    await (by === 'touchId' ? c.approveWithTouchId(a.digest!, a.name) : c.approveWithPasskey(a.digest!));
    note = '';
  });
}

async function lookForWay(): Promise<void> {
  const id = current!.id;
  const found = await confirm()
    .then(c => c.findWay())
    .catch((e: Error) => {
      note = e.message;
      return null;
    });
  if (current?.id !== id) return;
  way = found;
  drawFoot();
}

/** A new request, and a plan that has just got ready, come to the front. Later changes leave a hidden window hidden. */
export function showApproval(a: Approval): void {
  if (!panel) build();
  const before = current;
  current = a;
  const isNew = before?.id !== a.id;
  const moved = isNew || before.state !== a.state;
  if (isNew) stopping = false;
  if (moved) {
    note = '';
    busy = sureToStop = false;
  }
  drawAbout(a);
  drawOutput(a);
  drawTime();
  drawFoot();
  if (moved && (isNew || a.state === 'waiting')) {
    open();
    part('Body').scrollTop = 0;
    void lookForWay();
  }
  if (moved && a.state === 'running') part('Body').scrollTop = part('Body').scrollHeight;
  drawStrip();
}

export function addApprovalOutput(id: string, added: string): void {
  if (current?.id !== id) return;
  const body = part('Body');
  const atEnd = body.scrollHeight - body.scrollTop - body.clientHeight < 60;
  current.output = (current.output + added).slice(-SHOWN_CHARS);
  drawOutput(current);
  if (atEnd) body.scrollTop = body.scrollHeight;
}

/** After connecting: a request that is still on comes back, and one the server no longer knows about is over. */
export function followApproval(a: Approval | null): void {
  if (a && (ACTIVE.includes(a.state) || current?.id === a.id)) showApproval(a);
  else if (current && ACTIVE.includes(current.state)) showApproval({ ...current, state: 'interrupted', expires: null });
}
