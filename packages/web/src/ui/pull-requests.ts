import { reviewText, webText } from '@shared/locales';
import type {
  PullRequestAction,
  PullRequestActRequest,
  PullRequestDetail,
  PullRequestItem,
  PullRequestMergeMethod,
  PullRequestReviews,
  PullRequestsState,
  QualityResult,
  ReviewBadge,
  ReviewKind,
  ReviewRun,
  SecurityResult,
} from '@shared/protocol';
import { PULL_REQUEST_REFRESH_GAP_MS, PULL_REQUEST_SEARCH_LIMIT, REVIEW_KINDS } from '@shared/protocol';

import { $, $maybe, esc, qs, qsa } from '../dom';
import { relTime } from '../format';

const text = webText.pullRequests;
const API = '/api/pull-requests';

let state: PullRequestsState | null = null;
let open: { repo: string; number: number } | null = null;
let detail: PullRequestDetail | null = null;
/** Both reviews of the open pull request in full, and the stamps they were read for. */
let reviews: PullRequestReviews | null = null;
let reviewsFor = '';
let note = '';
let draft = '';
let method: PullRequestMergeMethod = 'squash';
let busy = false;
/** Which review cards the owner opened or closed, so a redraw keeps them so. */
const kept = new Map<string, boolean>();
let asked = 0;
let shown = false;

const keyOf = (repo: string, number: number) => `${repo}#${number}`;

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API}/${path}`, { method: 'POST', body: JSON.stringify(body) });
  if (!res.ok) throw new Error(await res.text());
  return res.json() as Promise<T>;
}

const sinceMs = (t: number) => relTime(t / 1000);

/** On the list waiting for the owner, a pull request nobody has decided on yet waits for them, whatever GitHub requires. */
function badges(p: PullRequestItem, requested = false): string {
  const waits = requested && (p.review === 'none' || p.review === 'required');
  const decision = waits
    ? `<span class="prDecision required">${text.requested}</span>`
    : `<span class="prDecision ${p.review}">${text.decision[p.review]}</span>`;
  return `<span class="prCi ${p.ci}">${text.ci[p.ci]}</span>${decision}${p.draft ? `<span class="prDraft">${text.draft}</span>` : ''}`;
}

const r = text.review;

/** The stamp, or what happened instead: in progress, failed, refused, skipped. */
const stampLabel = (b: Pick<ReviewBadge, 'status' | 'stamp'>) =>
  b.status === 'done' && b.stamp ? reviewText.stamps[b.stamp] : r.status[b.status as Exclude<typeof b.status, 'done'>];

/** One badge of a review: its kind and stamp; dimmed when it is of an older commit than the head. */
function stampBadge(kind: ReviewKind, b: ReviewBadge, head: string): string {
  const stale = !!head && b.head !== head;
  const state = b.status === 'done' && b.stamp ? b.stamp : b.status;
  const title = [reviewText.kinds[kind], stale ? r.stale : '', b.light ? r.light : ''].filter(Boolean).join(' · ');
  return `<span class="prStamp ${state}${stale ? ' stale' : ''}" title="${esc(title)}">${r.kindShort[kind]}: ${esc(stampLabel(b))}</span>`;
}

/** The stamps of both reviews of a pull request, those it has. */
function stampBadges(p: PullRequestItem): string {
  const stamps = state?.stamps[keyOf(p.repo, p.number)];
  if (!stamps) return '';
  return REVIEW_KINDS.flatMap(k => (stamps[k] ? [stampBadge(k, stamps[k], p.head)] : [])).join('');
}

const size = (p: PullRequestItem) =>
  `<span class="prSize"><b class="add">+${p.additions}</b> <b class="del">−${p.deletions}</b> · ${text.files(p.changedFiles)}</span>`;

const author = (p: PullRequestItem) => `${esc(p.author)}${p.bot ? ` <span class="prBot">${text.bot}</span>` : ''}`;

/** `grouped`: under a heading with the repository, which the row then leaves out. */
const row = (p: PullRequestItem, { requested = false, grouped = false } = {}) =>
  `<li><button type="button" class="prRow" data-repo="${esc(p.repo)}" data-number="${p.number}">
    <span class="prTitle">${esc(p.title)}</span>
    <span class="prMeta">${grouped ? '' : `${esc(p.repo)} `}#${p.number} · ${author(p)} · ${sinceMs(p.created)}</span>
    <span class="prBadges">${badges(p, requested)}${size(p)}</span>${stampBadges(p) ? `<span class="prStamps">${stampBadges(p)}</span>` : ''}</button></li>`;

const section = (title: string, list: PullRequestItem[], requested = false) =>
  `<section><div class="kicker">${title} <span class="hint">${list.length}</span></div><ul class="prList">${list.length ? list.map(p => row(p, { requested })).join('') : `<li class="empty">${text.none}</li>`}</ul></section>`;

/** The other open pull requests, by repository; the one updated last leads, and so does its repository. */
function othersSection(s: PullRequestsState): string {
  if (!s.others.length) return '';
  const repos = new Map<string, PullRequestItem[]>();
  for (const p of s.others) repos.set(p.repo, [...(repos.get(p.repo) ?? []), p]);
  const groups = [...repos]
    .map(
      ([repo, list]) =>
        `<div class="prRepo">${esc(repo)} <span class="hint">${list.length}</span></div><ul class="prList">${list.map(p => row(p, { grouped: true })).join('')}</ul>`
    )
    .join('');
  return `<section class="prOthers"><div class="kicker">${text.others} <span class="hint">${s.others.length}</span></div>
    <p class="prHint">${text.othersHint(!s.repos.length)}</p>${groups}</section>`;
}

function drawList(s: PullRequestsState): void {
  const pane = $('prPane');
  const head = [
    s.login ? text.as(esc(s.login)) : '',
    s.repos.length ? '' : text.everywhere,
    s.checked ? text.checked(sinceMs(s.checked)) : text.never,
  ]
    .filter(Boolean)
    .join(' · ');
  const empty = s.checked && !s.problems.length && !s.mine.length && !s.toReview.length && !s.others.length;
  const lists = empty
    ? `<p class="prHint prEmpty">${text.allClear}</p>`
    : `${section(text.toReview, s.toReview, true)}${section(text.mine, s.mine)}${othersSection(s)}`;
  pane.innerHTML = `<div class="prHead"><span>${head}</span><button type="button" class="prRefresh">${text.refresh}</button></div>
    ${s.problems.map(p => `<p class="prWarn">${p.repo ? `${esc(p.repo)}: ` : ''}${esc(p.message)}</p>`).join('')}
    ${lists}${s.more ? `<p class="prHint">${text.more(PULL_REQUEST_SEARCH_LIMIT)}</p>` : ''}`;
  qs<HTMLButtonElement>('.prRefresh', pane).onclick = () => void refresh();
  qsa<HTMLButtonElement>('.prRow', pane).forEach(
    b => (b.onclick = () => void openPullRequest(b.dataset.repo!, Number(b.dataset.number)))
  );
}

const place = (file: string | null, line: number | null) =>
  file ? ` <code class="prPlace">${esc(file)}${line ? `:${line}` : ''}</code>` : '';

const dots = (score: number | null) =>
  score === null
    ? `<span class="prScore na">${r.notApplicable}</span>`
    : `<span class="prScore s${score}" aria-label="${score}/5">${'●'.repeat(score)}${'○'.repeat(5 - score)}<b>${score}</b></span>`;

function qualityBody(q: QualityResult): string {
  const scores = q.ratings
    .map(
      x => `<li><span class="prScale">${reviewText.scales[x.scale].name}</span>${dots(x.score)}
        <span class="prScaleNote">${esc(x.note)}${x.evidence.map(e => place(e.file, e.line)).join('')}</span></li>`
    )
    .join('');
  const findings = q.findings.length
    ? q.findings
        .map(
          f => `<li class="prFinding ${f.severity}"><span class="prSeverity">${reviewText.severities[f.severity].name}</span>
          <b>${esc(f.title)}</b>${place(f.file, f.line)} <span class="hint">${reviewText.scales[f.scale].name}</span>
          ${f.detail ? `<p>${esc(f.detail)}</p>` : ''}${f.suggestion ? `<p class="prSuggestion">→ ${esc(f.suggestion)}</p>` : ''}</li>`
        )
        .join('')
    : `<li class="empty">${r.noFindings}</li>`;
  const strengths = q.strengths.map(x => `<li>${esc(x.text)}${place(x.file, x.line)}</li>`).join('');
  return `<p class="prSummary">${esc(q.summary)}</p>
    <div class="kicker">${r.scores}</div><ul class="prScores">${scores}</ul>
    <div class="kicker">${r.findings}</div><ul class="prFindings">${findings}</ul>
    ${strengths ? `<div class="kicker">${r.strengths}</div><ul class="prStrengths">${strengths}</ul>` : ''}`;
}

function securityBody(sec: SecurityResult): string {
  const findings = sec.findings.length
    ? sec.findings
        .map(
          f => `<li class="prFinding ${f.severity}"><span class="prSeverity">${reviewText.securitySeverities[f.severity]}</span>
          <b>${esc(f.title)}</b>${place(f.file, f.line)}${f.detail ? `<p>${esc(f.detail)}</p>` : ''}</li>`
        )
        .join('')
    : `<li class="empty">${r.noFindings}</li>`;
  return `<p class="prSummary">${esc(sec.summary)}</p>${sec.injection ? `<p class="prWarn">${r.injection}</p>` : ''}
    <div class="kicker">${r.findings}</div><ul class="prFindings">${findings}</ul>`;
}

/** One review, as a badge that opens into its detail. */
function reviewCard(kind: ReviewKind, run: ReviewRun | null, head: string): string {
  if (!run) return `<div class="prStampCard"><span class="prStamp none">${r.kindShort[kind]}: ${r.none}</span></div>`;
  const badge = stampBadge(kind, run, head);
  const notes = [
    run.auto ? r.automatic : '',
    run.light ? r.light : '',
    run.head !== head ? r.stale : '',
    `<code>${esc(run.head.slice(0, 8))}</code>`,
  ].filter(Boolean);
  const why = run.reasons.length
    ? `<p class="prHint">${r.why}: ${run.reasons.map(x => reviewText.reasons[x]).join(', ')}</p>`
    : '';
  const body =
    run.status === 'done' && run.result
      ? `${why}${run.partial ? `<p class="prNote">${r.partial}</p>` : ''}${run.result.kind === 'quality' ? qualityBody(run.result) : securityBody(run.result)}`
      : run.status === 'invalid'
        ? `<p class="prWarn">${esc(r.invalid(run.error ?? ''))}</p>`
        : run.status === 'failed'
          ? `<p class="prWarn">${esc(run.error ?? '')}</p>`
          : run.status === 'skipped'
            ? `<p class="prHint">${r.skipped}</p>`
            : '';
  const open = kind === 'quality' && run.status === 'done' ? ' open' : '';
  return `<details class="prStampCard" data-kind="${kind}"${open}><summary>${badge}<span class="prHint">${notes.join(' · ')}</span></summary>${body}</details>`;
}

function reviewSection(d: PullRequestDetail): string {
  const stamps = state?.stamps[keyOf(d.repo, d.number)];
  const running = REVIEW_KINDS.some(k => stamps?.[k]?.status === 'running');
  const ready = REVIEW_KINDS.some(k => stamps?.[k]?.status === 'done' && stamps[k].head === d.head);
  const published = stamps?.published?.head === d.head ? stamps.published : null;
  const cards = REVIEW_KINDS.map(k => reviewCard(k, reviews?.[k] ?? null, d.head)).join('');
  const publish =
    state?.canAct && ready && !published
      ? `<button type="button" class="prPublishBtn" ${busy ? 'disabled' : ''}>${r.publish}</button>`
      : '';
  return `<section class="prReview"><div class="kicker">${r.title}</div>
    <p class="prHint">${r.hint}${state?.autoReview ? ` ${r.auto}` : ''}</p>
    <div class="prStampCards">${cards}</div>
    ${published ? `<p class="prHint">${r.published(published.auto)}</p>` : ''}
    <div class="prButtons"><button type="button" class="pdelegate prReviewBtn" ${running || busy ? 'disabled' : ''}>${stamps ? r.again : r.button}</button>${publish}</div>
    ${publish ? `<p class="prHint">${r.publishHint}</p>` : ''}</section>`;
}

const METHODS: PullRequestMergeMethod[] = ['squash', 'merge', 'rebase'];

function actSection(d: PullRequestDetail): string {
  if (!state?.canAct)
    return `<section><div class="kicker">${text.reply}</div><p class="prHint">${text.noActions}</p></section>`;
  const disabled = busy ? 'disabled' : '';
  return `<section class="prAct"><div class="kicker">${text.reply}</div>
    <textarea class="prText" rows="4" placeholder="${text.placeholder}" ${disabled}>${esc(draft)}</textarea>
    <div class="prButtons">
      <button type="button" data-act="comment" ${disabled}>${text.comment}</button>
      <button type="button" data-act="approve" ${disabled}>${text.approve}</button>
      <button type="button" data-act="requestChanges" ${disabled}>${text.requestChanges}</button>
    </div>
    <div class="prButtons"><select class="prMethod" aria-label="${text.method}" ${disabled}>${METHODS.map(m => `<option value="${m}" ${m === method ? 'selected' : ''}>${m}</option>`).join('')}</select>
      <button type="button" data-act="merge" ${disabled || (d.mergeable === 'CONFLICTING' ? 'disabled' : '')}>${text.merge}</button></div>
    <p class="prHint">${text.actHint}</p></section>`;
}

const waitsForMe = (d: PullRequestDetail) => !!state?.toReview.some(i => i.repo === d.repo && i.number === d.number);

function drawDetail(d: PullRequestDetail): void {
  const pane = $('prPane');
  const files = d.files
    .map(
      f =>
        `<li><code>${esc(f.path)}</code><span class="w"><b class="add">+${f.additions}</b> <b class="del">−${f.deletions}</b></span></li>`
    )
    .join('');
  const checks = d.checks.length
    ? d.checks
        .map(
          c => `<li><span>${esc(c.name)}</span><span class="w prCheck ${c.state}">${text.check[c.state]}</span></li>`
        )
        .join('')
    : `<li class="empty">${text.noChecks}</li>`;
  const reviews = d.reviews.length
    ? d.reviews
        .map(r => `<li><span>${esc(r.author)}</span><span class="w">${esc(r.state.toLowerCase())}</span></li>`)
        .join('')
    : `<li class="empty">${text.noReviews}</li>`;
  pane.innerHTML = `<div class="prHead"><button type="button" class="prBack">${text.back}</button>${d.url ? `<a href="${esc(d.url)}" target="_blank" rel="noreferrer">${text.open}</a>` : ''}</div>
    <div><h4 class="prName">${esc(d.title)}</h4>
      <div class="prMeta">${esc(d.repo)} #${d.number} · ${author(d)} · ${sinceMs(d.created)} · <code>${esc(text.branch(d.branch, d.base))}</code></div>
      <div class="prBadges">${badges(d, waitsForMe(d))}${size(d)}${text.mergeable[d.mergeable] ? `<span class="prMergeable ${esc(d.mergeable)}">${text.mergeable[d.mergeable]}</span>` : ''}</div></div>
    ${note ? `<p class="prNote" role="status">${esc(note)}</p>` : ''}
    ${reviewSection(d)}
    <section><div class="kicker">${text.description}</div><p class="prHint">${text.untrusted}</p><div class="prBody">${d.body.trim() ? esc(d.body) : text.noDescription}</div></section>
    <section><div class="kicker">${text.filesTitle} <span class="hint">${d.files.length}</span></div><ul class="plist prFiles">${files}</ul></section>
    <section><div class="kicker">${text.checks}</div><ul class="plist">${checks}</ul></section>
    <section><div class="kicker">${text.reviews}</div><ul class="plist">${reviews}</ul></section>
    ${actSection(d)}`;
  qs<HTMLButtonElement>('.prBack', pane).onclick = closePullRequest;
  qs<HTMLButtonElement>('.prReviewBtn', pane).onclick = () => void review(d);
  const publish = pane.querySelector<HTMLButtonElement>('.prPublishBtn');
  if (publish) publish.onclick = () => void act(d, 'publishReview');
  qsa<HTMLDetailsElement>('.prStampCard[data-kind]', pane).forEach(card => {
    const kind = card.dataset.kind!;
    if (kept.has(kind)) card.open = kept.get(kind)!;
    card.ontoggle = () => kept.set(kind, card.open);
  });
  const area = pane.querySelector<HTMLTextAreaElement>('.prText');
  if (area) area.oninput = () => (draft = area.value);
  const select = pane.querySelector<HTMLSelectElement>('.prMethod');
  if (select) select.onchange = () => (method = select.value as PullRequestMergeMethod);
  qsa<HTMLButtonElement>('[data-act]', pane).forEach(
    b => (b.onclick = () => void act(d, b.dataset.act as PullRequestAction))
  );
}

/** Unless `typing` is off, the open form is left alone while the owner writes in it: news can wait for the next one. */
function draw(typing = true): void {
  if (!$maybe('prPane') || !state) return;
  const field = document.activeElement;
  if (typing && field && ['TEXTAREA', 'SELECT'].includes(field.tagName) && $('prPane').contains(field)) return;
  if (open && detail) drawDetail(detail);
  else if (open) $('prPane').innerHTML = `<p class="prHint">${text.loading}</p>`;
  else drawList(state);
}

async function refresh(): Promise<void> {
  try {
    renderPullRequests(await post<PullRequestsState>('refresh', {}));
  } catch {}
}

export async function openPullRequest(repo: string, number: number): Promise<void> {
  open = { repo, number };
  detail = null;
  reviews = null;
  reviewsFor = '';
  kept.clear();
  note = draft = '';
  method = 'squash';
  draw(false);
  $('prPane').scrollTop = 0;
  try {
    const res = await fetch(`${API}/detail?repo=${encodeURIComponent(repo)}&number=${number}`);
    if (!res.ok) throw new Error(await res.text());
    const found = (await res.json()) as PullRequestDetail;
    if (open?.repo !== repo || open.number !== number) return;
    detail = found;
    void loadReviews();
  } catch (e) {
    if (open?.repo !== repo || open.number !== number) return;
    $('prPane').innerHTML =
      `<button type="button" class="prBack">${text.back}</button><p class="prWarn">${esc((e as Error).message)}</p>`;
    qs<HTMLButtonElement>('.prBack', $('prPane')).onclick = closePullRequest;
    return;
  }
  draw(false);
}

/** Both reviews of the open pull request in full, read again whenever its stamps change. */
async function loadReviews(): Promise<void> {
  if (!open) return;
  const { repo, number } = open;
  reviewsFor = JSON.stringify(state?.stamps[keyOf(repo, number)] ?? null);
  try {
    const res = await fetch(`${API}/reviews?repo=${encodeURIComponent(repo)}&number=${number}`);
    if (!res.ok) return;
    const got = (await res.json()) as PullRequestReviews;
    if (open?.repo !== repo || open.number !== number) return;
    reviews = got;
    draw();
  } catch {}
}

function closePullRequest(): void {
  open = detail = null;
  reviews = null;
  note = draft = '';
  draw(false);
}

async function review(d: PullRequestDetail): Promise<void> {
  busy = true;
  draw(false);
  try {
    await post('review', { repo: d.repo, number: d.number });
    note = text.review.started;
  } catch (e) {
    note = (e as Error).message;
  }
  busy = false;
  draw(false);
}

/** Only asks: the approval window that follows shows the exact text, and the owner's key sends it. */
async function act(d: PullRequestDetail, action: PullRequestAction): Promise<void> {
  const body: PullRequestActRequest = { repo: d.repo, number: d.number, action, head: d.head, body: draft };
  if (action === 'merge') Object.assign(body, { method, body: '' });
  if (action === 'publishReview') body.body = '';
  busy = true;
  note = text.asking;
  draw(false);
  try {
    await post('act', body);
    note = text.asked;
  } catch (e) {
    note = (e as Error).message;
  }
  busy = false;
  draw(false);
}

/** New lists from the server; an open pull request stays open. */
export function renderPullRequests(s: PullRequestsState | null | undefined): void {
  if (!s) return;
  const first = !state;
  state = { ...s, others: s.others ?? [], stamps: s.stamps ?? {} };
  if (open && JSON.stringify(state.stamps[keyOf(open.repo, open.number)] ?? null) !== reviewsFor) void loadReviews();
  draw();
  if (first) followPane();
}

/** The pull requests are on the screen: their tab or view is open and the window is in front. */
const onScreen = (): boolean => {
  const pane = $maybe('prPane');
  return !!pane && !document.hidden && pane.getClientRects().length > 0;
};

/**
 * Opening the pull requests (their tab, their view on the phone, the window coming back to the front) reads them
 * again, so a pull request opened a moment ago shows within seconds. At most once in the server's gap between two
 * refreshes, and not when the lists are that fresh anyway.
 */
function freshen(): void {
  const now = Date.now();
  if (!state || now - asked < PULL_REQUEST_REFRESH_GAP_MS) return;
  if (state.checked && now - state.checked < PULL_REQUEST_REFRESH_GAP_MS) return;
  asked = now;
  void refresh();
}

/** Freshens when the pull requests come into view. */
function followPane(): void {
  const look = () => {
    const now = onScreen();
    if (now && !shown) freshen();
    shown = now;
  };
  const left = document.querySelector('.side.left');
  if (left) new MutationObserver(look).observe(left, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(look).observe(document.body, { attributes: true, attributeFilter: ['class', 'data-mview'] });
  document.addEventListener('visibilitychange', look);
  window.addEventListener('focus', () => {
    shown = false;
    look();
  });
  look();
}

export const pullRequestsWaiting = (): number => state?.toReview.length ?? 0;
