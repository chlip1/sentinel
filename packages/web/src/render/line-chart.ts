import { language } from '@shared/locales';

import { formatNumber } from '../format';

export interface LineChartOptions {
  labels?: (string | number)[];
  unit?: string;
}

/** A glowing line chart on a canvas, sized to its CSS width; the peak is labelled in thousands. */
export function lineChart(canvas: HTMLCanvasElement, values: number[], { unit = '' }: LineChartOptions = {}): void {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = canvas.clientWidth;
  const h = Number((canvas.dataset.h ||= canvas.getAttribute('height') || String(canvas.height)));
  canvas.width = w * dpr;
  canvas.style.height = h + 'px';
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!values.length) return;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = (max - min) * 0.12 || 1;
  const lo = min - pad;
  const hi = max + pad;
  const X = (i: number) => 4 + (i / Math.max(1, values.length - 1)) * (w - 8);
  const Y = (v: number) => 6 + (1 - (v - lo) / (hi - lo)) * (h - 14);
  const trace = () => values.forEach((v, i) => (i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v))));

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(166,240,255,0.18)');
  grad.addColorStop(1, 'rgba(140,107,255,0)');
  ctx.beginPath();
  trace();
  ctx.lineTo(X(values.length - 1), h);
  ctx.lineTo(X(0), h);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.beginPath();
  trace();
  const sg = ctx.createLinearGradient(0, 0, w, 0);
  sg.addColorStop(0, '#8c6bff');
  sg.addColorStop(1, '#a6f0ff');
  ctx.strokeStyle = sg;
  ctx.lineWidth = 1.6;
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(166,240,255,0.9)';
  ctx.shadowBlur = 10;
  ctx.stroke();
  ctx.shadowBlur = 0;

  const li = values.length - 1;
  ctx.beginPath();
  ctx.arc(X(li), Y(values[li]!), 4, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = '#a6f0ff';
  ctx.shadowBlur = 14;
  ctx.fill();
  ctx.shadowBlur = 0;

  const peak = values.indexOf(max);
  ctx.fillStyle = 'rgba(214,230,255,0.6)';
  ctx.font = '500 11px "Chakra Petch", sans-serif';
  ctx.textAlign = peak > values.length * 0.7 ? 'right' : 'left';
  ctx.fillText(
    `${formatNumber(max / 1000)} ${language.thousands}${unit ? ' ' + unit : ''}`,
    X(peak) + (ctx.textAlign === 'left' ? 6 : -6),
    Y(max) + 4
  );
}
