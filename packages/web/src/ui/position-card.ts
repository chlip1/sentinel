import { language, webText } from '@shared/locales';
import type {
  CardDividend,
  CardHolding,
  CardLink,
  CardMetric,
  CardResults,
  CardSection,
  CardSource,
  PositionCard,
  PriceChart,
} from '@shared/protocol';

import { $, esc, qs, qsa } from '../dom';
import { formatNumber, pct, tone } from '../format';
import { fetchPositionCard, fetchPriceChart } from '../net/api';
import { priceChart } from '../render/price-chart';

const text = webText.positionCard;
const DEFAULT_RANGE = '1y';
const INTRADAY = new Set(['1d', '5d']);
const SYMBOLS: Record<string, string> = { PLN: language.currency, EUR: '€', USD: '$', GBP: '£' };

const PREFETCH_MS = 60_000;
const early = new Map<string, { at: number; card: Promise<PositionCard> }>();

/** Starts loading a card when the pointer or the focus reaches its position, so a click finds it on the way. */
export function prefetchPositionCard(ticker: string): void {
  const hit = early.get(ticker);
  if (hit && Date.now() - hit.at < PREFETCH_MS) return;
  const card = fetchPositionCard(ticker);
  card.catch(() => early.delete(ticker));
  early.set(ticker, { at: Date.now(), card });
}

function takeCard(ticker: string): Promise<PositionCard> {
  const hit = early.get(ticker);
  early.delete(ticker);
  return hit && Date.now() - hit.at < PREFETCH_MS ? hit.card : fetchPositionCard(ticker);
}

const symbol = (currency: string) => SYMBOLS[currency] ?? currency.replace(/[^A-Za-z]/g, '');

/** A price: two decimals, up to four below ten, where cents hide the difference. */
export const cardPrice = (v: number, currency: string): string =>
  `${v.toLocaleString(language.tag, { minimumFractionDigits: 2, maximumFractionDigits: Math.abs(v) < 10 ? 4 : 2 })} ${symbol(currency)}`;

/** An amount: without cents from a thousand up. */
export const cardAmount = (v: number, currency: string): string =>
  `${formatNumber(v, Math.abs(v) >= 1000 ? 0 : 2)} ${symbol(currency)}`;

const signedAmount = (v: number, currency: string) =>
  (v > 0 ? '+' : v < 0 ? '−' : '') + cardAmount(Math.abs(v), currency);

/** Large company figures: "12.34bn PLN". */
export const compactAmount = (v: number, currency: string): string =>
  `${v.toLocaleString(language.tag, { notation: 'compact', maximumFractionDigits: 2 })} ${symbol(currency)}`;

/** An ISO day or moment. A bare day never shifts with the time zone. */
export function cardDate(iso: string): string {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(iso);
  const date = new Date(day ? `${iso}T00:00` : iso);
  if (isNaN(date.getTime())) return iso;
  const parts = { day: '2-digit', month: '2-digit', year: 'numeric' } as const;
  return day
    ? date.toLocaleDateString(language.tag, parts)
    : date.toLocaleString(language.tag, { ...parts, hour: '2-digit', minute: '2-digit' });
}

/** Only web links may leave the card. */
export const webLink = (url: string | null | undefined): string | null =>
  /^https?:\/\//i.test(url ?? '') ? url! : null;

const link = (url: string | null | undefined, label: string) => {
  const href = webLink(url);
  return href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>` : esc(label);
};

function sourceLine(s: CardSource | CardSource[] | undefined): string {
  if (!s) return '';
  if (Array.isArray(s)) return s.map(sourceLine).join('');
  const parts = [
    text.source(link(s.url, s.name)),
    s.at && esc(text.dataFrom(cardDate(s.at))),
    s.report && esc(text.report(s.report)),
    s.readAt && esc(text.readAt(cardDate(new Date(s.readAt).toISOString()))),
  ];
  return `<div class="pcSource">${parts.filter(Boolean).join(' · ')}</div>`;
}

const noData = (failed?: boolean) => `<p class="pcNone">${text.noData}${failed ? ` · ${text.unreadable}` : ''}</p>`;

function section<T>(title: string, s: CardSection<T> | undefined, draw: (data: T) => string, wide = false): string {
  if (!s) return '';
  return `<section class="pcSection${wide ? ' wide' : ''}"><h4>${title}</h4>${s.data == null ? noData(s.failed) : draw(s.data)}${sourceLine(s.source)}</section>`;
}

const row = (label: string, value: string, cls = '') =>
  `<div class="pcRow"><span>${esc(label)}</span><b class="${cls}">${value}</b></div>`;

const known = (v: number | null, format: (v: number) => string) => (v == null ? text.noData : format(v));

const figure = (key: string, label: string) => text.figures[key] ?? label;

const ownRows = (o: CardHolding) => {
  const signedOr = (v: number | null) => known(v, n => signedAmount(n, o.currency));
  return [
    row(webText.portfolio.quantity, formatNumber(o.quantity, o.quantity % 1 ? 4 : 0)),
    row(text.averagePrice, cardPrice(o.average, o.currency)),
    row(text.cost, cardAmount(o.cost, o.currency)),
    row(
      text.value,
      known(o.value, v => cardAmount(v, o.currency))
    ),
    row(
      webText.portfolio.result,
      signedOr(o.result) + (o.resultPct == null ? '' : ` · ${pct(o.resultPct)}`),
      tone(o.result)
    ),
    row(text.lastSession, signedOr(o.dayResult), tone(o.dayResult)),
    row(
      webText.portfolio.netDividend,
      known(o.netDividendYear, v => webText.portfolio.perYear(formatNumber(v, 2)))
    ),
  ].join('');
};

const metricValue = (m: CardMetric) =>
  m.unit === 'share'
    ? pct(m.value, 2).replace('+', '')
    : m.unit === 'money'
      ? compactAmount(m.value, m.currency ?? '')
      : formatNumber(m.value, 2);

const metricRows = (metrics: CardMetric[]) => metrics.map(m => row(figure(m.key, m.label), metricValue(m))).join('');

const resultRows = (r: CardResults) =>
  r.rows
    .map(x =>
      row(
        figure(x.key, x.label),
        `${compactAmount(x.value, r.currency)}${x.change == null ? '' : ` <i class="${tone(x.change)}">${esc(text.yearOnYear(pct(x.change)))}</i>`}`
      )
    )
    .join('');

const dividendRows = (dividends: CardDividend[]) =>
  dividends
    .map(d => {
      const payments = d.payments.map(p =>
        [
          p.amount != null && d.payments.length > 1 && cardPrice(p.amount, d.currency),
          p.advance && text.advance,
          p.status && (text.paymentStatus[p.status] ?? p.status),
          p.paidOn && text.paidOn(cardDate(p.paidOn)),
          p.lastDayWithRight && text.lastDayWithRight(cardDate(p.lastDayWithRight)),
        ]
          .filter(Boolean)
          .join(' · ')
      );
      return `<div class="pcDividend">${row(text.forYear(d.year), cardPrice(d.perShare, d.currency))}${payments.map(p => `<small>${esc(p)}</small>`).join('')}</div>`;
    })
    .join('');

const links = (items: CardLink[]) =>
  `<ul class="pcLinks">${items.map(i => `<li><time>${esc(cardDate(i.at))}</time>${link(i.url, i.title)}</li>`).join('')}</ul>`;

function rangeBar(card: PositionCard): string {
  return section(text.yearRange, card.range, r => {
    const price = card.quote?.data?.price;
    const at = price != null && r.high > r.low ? ((price - r.low) / (r.high - r.low)) * 100 : null;
    const marker = at != null && at >= 0 && at <= 100 ? `<i style="left:${at}%"></i>` : '';
    return `<div class="pcRange"><div class="track">${marker}</div><div class="ends"><span>${text.low}<b>${cardPrice(r.low, r.currency)}</b></span><span>${text.high}<b>${cardPrice(r.high, r.currency)}</b></span></div></div>`;
  });
}

function quoteHead(card: PositionCard): string {
  const q = card.quote;
  if (!q) return '';
  const price = q.data
    ? `<span class="pcPrice">${cardPrice(q.data.price, q.data.currency)}</span>${q.data.dayPct == null ? '' : `<span class="${tone(q.data.dayPct)}">${pct(q.data.dayPct, 2)}</span>`}<span class="pcDim">${webText.portfolio.lastSession}</span>`
    : noData(q.failed);
  return `<div class="pcQuote">${price}${card.sector ? `<span class="pcSector">${esc(card.sector)}</span>` : ''}</div>${sourceLine(q.source)}`;
}

/** The card's sections below the chart. */
export const cardSections = (card: PositionCard): string =>
  [
    section(text.own, card.own, ownRows),
    rangeBar(card),
    section(text.metrics, card.metrics, metricRows),
    section(card.results?.data ? text.results(card.results.data.period) : text.latestResults, card.results, resultRows),
    section(text.dividends, card.dividends, dividendRows, true),
    section(text.reports, card.reports, links, true),
    section(text.news, card.news, links, true),
  ].join('');

/** Loads and draws the chart of the chosen range; a slower answer to an earlier choice is dropped. */
function initChart(root: HTMLElement, ticker: string, average: () => CardHolding | null | undefined) {
  const box = qs('.pcChart', root);
  const note = qs('.pcChartNote', root);
  let latest = 0;
  let shown: PriceChart | null = null;

  const draw = () => {
    const data = shown?.data;
    if (!data) return;
    const intraday = INTRADAY.has(shown!.range);
    const format = (options: Intl.DateTimeFormatOptions) => (time: number) =>
      new Date(time).toLocaleString(language.tag, options);
    const [first, last] = [data.points[0]!, data.points.at(-1)!];
    const own = average();
    const price = (v: number) => cardPrice(v, data.currency);
    priceChart(box, data.points, {
      label: text.chartLabel(ticker, text.ranges[shown!.range] ?? shown!.range, price(first[1]), price(last[1])),
      price,
      axisDate: format(
        shown!.range === '1d'
          ? { hour: '2-digit', minute: '2-digit' }
          : ['1y', '5y', 'max'].includes(shown!.range)
            ? { month: '2-digit', year: 'numeric' }
            : { day: '2-digit', month: '2-digit' }
      ),
      pointDate: format({
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        ...(intraday ? ({ hour: '2-digit', minute: '2-digit' } as const) : {}),
      }),
      ...(own?.currency === data.currency
        ? { reference: { value: own.average, label: text.yourAverage(price(own.average)) } }
        : {}),
    });
  };

  const load = async (range: string) => {
    const mine = ++latest;
    qsa('[data-range]', root).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.range === range)));
    box.classList.add('loading');
    const chart = await fetchPriceChart(ticker, range).catch((): PriceChart => ({ range, data: null, failed: true }));
    if (mine !== latest || !root.isConnected) return;
    box.classList.remove('loading');
    shown = chart;
    const points = chart.data?.points;
    if (points?.length) draw();
    else box.innerHTML = noData(chart.failed);
    const change = points && points.length > 1 ? points.at(-1)![1] / points[0]![1] - 1 : null;
    note.innerHTML = `${change == null ? '' : `<div class="pcChange">${text.sinceChartStart(`<b class="${tone(change)}">${pct(change)}</b>`)}</div>`}${sourceLine(chart.source)}`;
  };

  qsa('[data-range]', root).forEach(b => (b.onclick = () => void load(b.dataset.range!)));
  let width = box.clientWidth;
  const resized = new ResizeObserver(() => {
    if (!root.isConnected) return resized.disconnect();
    if (!box.clientWidth || box.clientWidth === width) return;
    width = box.clientWidth;
    draw();
  });
  resized.observe(box);
  return { load, draw };
}

/** Opens the card of a position over the window: the chart and the module's figures load side by side. */
export async function openPositionCard(ticker: string, name: string, ranges: string[]): Promise<void> {
  const start = ranges.includes(DEFAULT_RANGE) ? DEFAULT_RANGE : ranges[0];
  $('modalTitle').textContent = `${ticker} · ${name}`;
  const root = document.createElement('div');
  root.className = 'positionCard';
  root.innerHTML = `<div class="pcHead"><p class="pcNone">${text.loading}</p></div>
    ${start ? `<div class="pcRanges" role="group" aria-label="${text.rangeLabel}">${ranges.map(r => `<button type="button" data-range="${esc(r)}" aria-pressed="false">${esc(text.ranges[r] ?? r)}</button>`).join('')}</div><div class="pcChart loading"></div><div class="pcChartNote"></div>` : ''}
    <div class="pcSections"></div>`;
  $('modalBody').replaceChildren(root);
  $('modal').hidden = false;
  $('modalBody').scrollTop = 0;

  let own: CardHolding | null | undefined;
  const chart = start ? initChart(root, ticker, () => own) : null;
  if (chart) void chart.load(start!);
  try {
    const card = await takeCard(ticker);
    if (!root.isConnected) return;
    own = card.own?.data;
    qs('.pcHead', root).innerHTML = quoteHead(card);
    qs('.pcSections', root).innerHTML = cardSections(card);
    chart?.draw();
  } catch {
    if (root.isConnected) qs('.pcHead', root).innerHTML = `<p class="pcNone">${text.failed}</p>`;
  }
}
