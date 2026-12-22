import { language, webText } from '@shared/locales';
import type { Portfolio } from '@shared/protocol';

import { $, esc, qs, qsa } from '../dom';
import { dayMonth, formatNumber, pct, signed, tone } from '../format';
import { lineChart } from '../render/line-chart';
import { S } from '../state';
import type { PositionSort } from '../state';
import { bootStep } from './boot';
import { openPositionCard, prefetchPositionCard } from './position-card';
import { setLeftTab } from './tabs';

/** Allocation colours: `ui.allocColors` by key, the rest in turn from this palette (minus colours already taken). */
const ALLOC_PALETTE = ['#a6f0ff', '#ffc46b', '#8c6bff', '#5cf2b0', '#ff5ad6', '#c3d3e6'];

const text = webText.portfolio;

interface PositionRow {
  t: string;
  n: string;
  v: number;
  d: number;
  dp: number;
  pnl: number;
  pnlPln: number;
  qty: number;
  avg: number;
  price: number | null;
  cur: string;
  div: number;
  est?: boolean;
}

export let lastPortfolio: Portfolio | null = null;

const money = (v: number) => `${formatNumber(v)} ${language.currency}`;

/** A percentage without the plus sign. */
const share = (v: number) => pct(v).replace('+', '');

function renderKpis(p: Portfolio) {
  const sm = p.summary;
  if (!sm) return;
  $('kpis').innerHTML = `
    <div class="kpi"><span>${text.stockResult}</span><b class="${tone(sm.pnlGpw)}">${signed(sm.pnlGpw)}</b><i>${text.ofCost(pct(sm.pnlPctGpw, 0), formatNumber(sm.costGpw / 1000, 0))}</i></div>
    <div class="kpi"><span>${text.dividends}</span><b>${money(sm.divNet)}</b><i>${text.dividendsMonthly(formatNumber(sm.divNet / 12), share(sm.divYieldGpw))}</i></div>
    <div class="kpi"><span>${text.cash}</span><b>${money(sm.cash)}</b><i>${text.ofWorth(share(sm.cash / p.total))}</i></div>`;
}

const SORT_KEYS: Record<PositionSort, (r: PositionRow) => number> = {
  value: r => -r.v,
  day: r => -Math.abs(r.dp),
  pnl: r => -r.pnl,
};

function positionRows(p: Portfolio): PositionRow[] {
  return [
    ...p.stocks.map(s => ({
      t: s.t,
      n: s.name,
      v: s.value,
      d: s.dayPct,
      dp: s.dayPln,
      pnl: s.pnlPct,
      pnlPln: s.pnlPln,
      qty: s.shares,
      avg: s.avg,
      price: s.price,
      cur: language.currency,
      div: s.divN,
    })),
    ...p.etps.map(e => ({
      t: e.t,
      n: e.short || e.name.replace(/\s*\([^)]*\)\s*$/, '').replace(/^iShares\s+/, ''),
      v: e.value,
      d: e.dayPct,
      dp: e.dayPln,
      pnl: e.pnlPct,
      pnlPln: e.pnlPln,
      qty: e.qty,
      avg: e.avgEur,
      price: e.price,
      cur: '€',
      div: 0,
      est: e.estimated,
    })),
  ];
}

function renderPositions() {
  const p = lastPortfolio;
  if (!p) return;
  const rows = positionRows(p);
  const key = SORT_KEYS[S.sort];
  rows.sort((a, b) => key(a) - key(b));
  const max = Math.max(...rows.map(r => r.v));
  $('positions').innerHTML = rows
    .map(r => {
      const open = !p.cards && S.openPos === r.t;
      return `<div class="pos ${open ? 'open' : ''}" data-t="${r.t}"${p.cards ? ' role="button" tabindex="0" aria-haspopup="dialog"' : ''}>
        <div class="pmain"><span class="t">${r.t}</span><span class="nm">${esc(r.n)}</span><span class="v">${formatNumber(r.v / 1000, 1)} ${language.thousands}</span><span class="d ${tone(r.d)}">${pct(r.d)}</span></div>
        <div class="pbar"><i style="width:${(r.v / max) * 100}%"></i></div>
        <div class="psub"><span>${text.ofPortfolio(share(r.v / p.total))}</span><span class="${tone(r.pnl)}">${text.sincePurchase(pct(r.pnl, 0))}</span></div>
        ${
          open
            ? `<div class="pdet">
          <div><span>${text.quantity}</span><b>${formatNumber(r.qty, r.qty % 1 ? 2 : 0)}</b></div>
          <div><span>${text.average}</span><b>${formatNumber(r.avg, 2)} ${r.cur}</b></div>
          <div><span>${text.price}</span><b>${formatNumber(r.price, 2)} ${r.cur}${r.est ? ' ~' : ''}</b></div>
          <div><span>${text.result}</span><b class="${tone(r.pnlPln)}">${signed(r.pnlPln)}</b></div>
          <div><span>${text.today}</span><b class="${tone(r.dp)}">${signed(r.dp)}</b></div>
          <div><span>${text.netDividend}</span><b>${r.div ? text.perYear(formatNumber(r.div)) : '—'}</b></div>
        </div>`
            : ''
        }
      </div>`;
    })
    .join('');
  if (p.cards) {
    const { ranges } = p.cards;
    qsa('.pos', $('positions')).forEach(el => {
      const r = rows.find(x => x.t === el.dataset.t)!;
      el.onclick = () => void openPositionCard(r.t, r.n, ranges);
      el.onpointerenter = el.onfocus = () => prefetchPositionCard(r.t);
      el.onkeydown = e => {
        if (e.key === 'Enter') el.click();
      };
    });
    return;
  }
  qsa('.pos', $('positions')).forEach(
    el =>
      (el.onclick = () => {
        S.openPos = S.openPos === el.dataset.t ? null : el.dataset.t!;
        renderPositions();
      })
  );
}

function renderBtc(p: Portfolio) {
  const btcTab = qs('#ltabs [data-ltab="btc"]');
  btcTab.hidden = !p.btc?.levels?.length;
  if (btcTab.hidden && btcTab.classList.contains('on')) setLeftTab('pos');
  if (!p.btc?.levels?.length) return;
  const btc = p.btc;
  const lv = btc.levels.map(l => l.price);
  const lo = Math.min(...lv) * 0.92;
  const hi = Math.max(btc.price * 1.08, Math.max(...lv) * 1.4);
  const pos = (v: number) => ((v - lo) / (hi - lo)) * 100;
  const ib = p.etps.find(e => e.estimated);
  const first = btc.levels[0]!;
  $('btc').innerHTML =
    `<div class="btcTop"><span class="btcPrice">${formatNumber(btc.price)} $</span><span class="${tone(btc.dayPct)}">${pct(btc.dayPct, 2)} 24h</span></div>
      <div class="gauge"><div class="track"></div>${btc.levels.map(l => `<div class="tick" style="left:${pos(l.price)}%"><b>${formatNumber(l.price / 1000, 0)}k</b></div>`).join('')}<div class="now" style="left:${pos(btc.price)}%"></div></div>
      <div class="btcNote">${text.btcNote(formatNumber(btc.exposure), formatNumber(first.price), pct(first.price / btc.price - 1))}${ib ? ` · ${text.btcEstimated(esc(ib.t))}` : ''}</div>`;
}

/** The left panel: net worth, the year's chart, allocation, the Bitcoin gauge, results and positions. */
export function renderPortfolio(p: Portfolio): void {
  lastPortfolio = p;
  bootStep('data');
  $('total').innerHTML = `${formatNumber(p.total)}<small>${language.currency}</small>`;
  $('day').innerHTML =
    `<span class="${tone(p.dayPln)}">${signed(p.dayPln)} · ${pct(p.dayPct, 2)}</span> <span style="color:var(--dim)">${text.lastSession}</span>`;
  const fromPeak = p.total / p.peak - 1;
  $('worthMeta').innerHTML =
    `${text.sinceSnapshot(dayMonth(p.lastSnapshot.d))} <span class="${tone(p.sinceSnapshot)}">${signed(p.sinceSnapshot)}</span><br>${text.peak(formatNumber(p.peak))} · ${fromPeak >= 0 ? `<span class="up">${text.newPeak}</span>` : text.fromPeak(pct(fromPeak))}`;
  const year = String(new Date().getFullYear());
  const pts = p.history.filter(h => h.d.startsWith(year));
  lineChart($<HTMLCanvasElement>('spark'), [...pts.map(h => h.v), p.total]);
  $('sparkLegend').innerHTML =
    `<span>${pts[0] ? dayMonth(pts[0].d) : ''}</span><span>${year} · ${pct(p.total / (pts[0]?.v || p.total) - 1)}</span><span>${text.now}</span>`;

  const fixed = S.ui.allocColors || {};
  const free = ALLOC_PALETTE.filter(c => !Object.values(fixed).includes(c));
  let oi = 0;
  const colorOf = (key: string) => fixed[key] || free[oi++ % free.length] || ALLOC_PALETTE[0]!;
  const alloc = p.allocation.map(a => ({ ...a, color: colorOf(a.key) }));
  $('allocBar').innerHTML = alloc
    .map(a => `<span style="flex:${a.share};background:${a.color};color:${a.color}" title="${esc(a.label)}"></span>`)
    .join('');
  $('allocRows').innerHTML = alloc
    .map(
      a =>
        `<div class="row"><span class="name"><span class="sw" style="background:${a.color}"></span>${esc(a.label)}</span><span class="v">${formatNumber(a.value / 1000, 1)} ${language.thousands}</span><span class="p">${share(a.share)}</span></div>`
    )
    .join('');

  renderBtc(p);
  renderKpis(p);
  renderPositions();
  $('posHint').textContent =
    `${new Date(p.at).toLocaleTimeString(language.tag, { hour: '2-digit', minute: '2-digit' })}`;
}

/** Sorting of positions. */
export function initPortfolio(): void {
  qsa('#sortbar [data-sort]').forEach(
    b =>
      (b.onclick = () => {
        S.sort = b.dataset.sort as PositionSort;
        qsa('#sortbar [data-sort]').forEach(x => x.classList.toggle('on', x === b));
        renderPositions();
      })
  );
}
