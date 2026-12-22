import type { Hud, HudChart, HudStat } from '@shared/protocol';

import { $, esc } from '../dom';
import { lineChart } from '../render/line-chart';
import { md } from '../render/markdown';

const statTone = (s: HudStat) => (s.tone === 'up' ? 'up' : s.tone === 'down' ? 'down' : '');

const stat = (s: HudStat) =>
  `<div class="stat"><div class="l">${esc(s.label)}</div><div class="n ${statTone(s)}" ${s.tone === 'warn' ? 'style="color:var(--amber)"' : ''}>${esc(String(s.value))}</div>${s.note ? `<div class="note">${esc(s.note)}</div>` : ''}</div>`;

/** The card in the middle of the screen: stat tiles, a chart or markdown. */
export function showHud(h: Partial<Hud>, open: boolean): void {
  $('hudTitle').textContent = h.title || '';
  const body = $('hudBody');
  const chart = h.data as HudChart | undefined;
  if (h.kind === 'stats' && Array.isArray(h.data))
    body.innerHTML = `<div class="stats">${(h.data as HudStat[]).map(stat).join('')}</div>${h.markdown ? md(h.markdown) : ''}`;
  else if (h.kind === 'chart' && chart?.points?.length) {
    body.innerHTML = `<canvas id="hudChart" height="220" style="width:100%"></canvas>${h.markdown ? md(h.markdown) : ''}`;
    requestAnimationFrame(() =>
      lineChart(
        $<HTMLCanvasElement>('hudChart'),
        chart.points.map(p => p.y),
        { labels: chart.points.map(p => p.x), unit: chart.unit }
      )
    );
  } else {
    body.innerHTML = md(
      h.markdown || (typeof h.data === 'string' ? h.data : '```\n' + JSON.stringify(h.data, null, 1) + '\n```')
    );
  }
  if (open) $('hud').hidden = false;
}

export function initHud(): void {
  $('hudClose').onclick = () => ($('hud').hidden = true);
}
