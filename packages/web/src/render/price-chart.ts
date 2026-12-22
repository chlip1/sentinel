import { esc } from '../dom';

export type PricePoint = [time: number, price: number];

export interface PriceChartOptions {
  /** Describes the chart to a screen reader. */
  label: string;
  price: (v: number) => string;
  /** The date under the axis and the full one next to the pointer. */
  axisDate: (time: number) => string;
  pointDate: (time: number) => string;
  /** A dashed line, drawn only when it lies within the prices shown. */
  reference?: { value: number; label: string };
}

const HEIGHT = 250;
/** Room for the readout above the line. */
const TOP = 52;
const BOTTOM = 24;
const DATE_LABEL_WIDTH = 96;

/** Two to five round values inside the range, for the grid. */
export function gridValues(min: number, max: number): number[] {
  const span = max - min;
  if (!(span > 0)) return [min];
  const raw = span / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * power).find(s => s >= raw)!;
  const first = Math.ceil(min / step - 1e-9);
  const last = Math.floor(max / step + 1e-9);
  return Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toPrecision(12)));
}

/** The index of the point under the pointer; points are spaced evenly, so nights and weekends leave no gaps. */
export const nearestIndex = (x: number, left: number, width: number, count: number): number =>
  Math.max(0, Math.min(count - 1, Math.round(((x - left) / Math.max(1, width)) * (count - 1))));

/** A price line with a grid, dates and a readout that follows the mouse or a finger. */
export function priceChart(box: HTMLElement, points: PricePoint[], o: PriceChartOptions): void {
  const width = Math.max(240, box.clientWidth);
  const prices = points.map(p => p[1]);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const pad = (max - min) * 0.06 || Math.abs(max) * 0.01 || 1;
  const grid = gridValues(min, max);
  const left = Math.max(...grid.map(v => o.price(v).length)) * 6.6 + 10;
  const plot = width - left - 8;
  const x = (i: number) => left + (points.length > 1 ? (i / (points.length - 1)) * plot : plot / 2);
  const y = (v: number) => TOP + (1 - (v - min + pad) / (max - min + 2 * pad)) * (HEIGHT - TOP - BOTTOM);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p[1]).toFixed(1)}`).join('');
  const floor = HEIGHT - BOTTOM;
  const dates = Math.max(2, Math.min(5, points.length, Math.floor(plot / DATE_LABEL_WIDTH)));
  const ref = o.reference && o.reference.value >= min && o.reference.value <= max ? o.reference : null;

  box.innerHTML = `<svg viewBox="0 0 ${width} ${HEIGHT}" width="${width}" height="${HEIGHT}" role="img" aria-label="${esc(o.label)}">
    <defs><linearGradient id="pcFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="pcFillTop"/><stop offset="1" class="pcFillEnd"/></linearGradient></defs>
    ${grid.map(v => `<line class="pcGrid" x1="${left}" x2="${width - 8}" y1="${y(v)}" y2="${y(v)}"/><text class="pcTick" x="${left - 8}" y="${y(v) + 4}" text-anchor="end">${esc(o.price(v))}</text>`).join('')}
    ${Array.from({ length: dates }, (_, n) => {
      const i = Math.round((n / (dates - 1)) * (points.length - 1));
      const anchor = n === 0 ? 'start' : n === dates - 1 ? 'end' : 'middle';
      return `<text class="pcTick" x="${x(i)}" y="${HEIGHT - 6}" text-anchor="${anchor}">${esc(o.axisDate(points[i]![0]))}</text>`;
    }).join('')}
    <path d="${path}L${x(points.length - 1)} ${floor}L${x(0)} ${floor}Z" fill="url(#pcFill)"/>
    ${ref ? `<line class="pcRef" x1="${left}" x2="${width - 8}" y1="${y(ref.value)}" y2="${y(ref.value)}"/><text class="pcRefLabel" x="${left + 6}" y="${y(ref.value) - 5}">${esc(ref.label)}</text>` : ''}
    <path class="pcLine" d="${path}"/>
    <g class="pcPointer" visibility="hidden"><line y1="${TOP}" y2="${floor}"/><circle r="4.5"/></g>
  </svg><div class="pcTip" hidden></div>`;

  const svg = box.querySelector('svg')!;
  const pointer = box.querySelector<SVGGElement>('.pcPointer')!;
  const tip = box.querySelector<HTMLElement>('.pcTip')!;
  const show = (e: PointerEvent) => {
    const i = nearestIndex(e.clientX - svg.getBoundingClientRect().left, left, plot, points.length);
    const [time, price] = points[i]!;
    pointer.setAttribute('visibility', 'visible');
    pointer.querySelector('line')!.setAttribute('transform', `translate(${x(i)} 0)`);
    pointer.querySelector('circle')!.setAttribute('transform', `translate(${x(i)} ${y(price)})`);
    tip.innerHTML = `<b>${esc(o.price(price))}</b><span>${esc(o.pointDate(time))}</span>`;
    tip.hidden = false;
    tip.style.left = `${Math.max(0, Math.min(width - tip.offsetWidth, x(i) - tip.offsetWidth / 2))}px`;
  };
  const hide = () => {
    pointer.setAttribute('visibility', 'hidden');
    tip.hidden = true;
  };
  svg.onpointermove = show;
  svg.onpointerdown = show;
  svg.onpointerleave = hide;
  svg.onpointercancel = hide;
}
