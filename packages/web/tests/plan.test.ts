import { expect, it } from 'vitest';

import { planHtml, planSummary } from '../src/render/plan';

it('colours a plan and escapes it', () => {
  const html = planHtml('$ tofu plan\n  # a.b will be destroyed\n  - x = "<b>"\n  + y\n  ~ z\nplain');
  expect(html.split('\n')).toEqual([
    '<span class="cmd">$ tofu plan</span>',
    '<span class="loss">  # a.b will be destroyed</span>',
    '<span class="loss">  - x = &quot;&lt;b&gt;&quot;</span>',
    '<span class="gain">  + y</span>',
    '<span class="amber">  ~ z</span>',
    'plain',
  ]);
});

it('finds the last summary of the plan and marks one that destroys something', () => {
  const sum = (n: number) => `Plan: 1 to add, 0 to change, ${n} to destroy.`;
  expect(planSummary(`${sum(9)}\nbuild\n${sum(0)}\nend`)).toBe(sum(0));
  expect(planSummary('No changes. Your infrastructure matches.')).toMatch(/^No changes/);
  expect(planSummary('built')).toBeNull();
  expect([planHtml(sum(0)), planHtml(sum(12))].map(h => h.includes('loss'))).toEqual([false, true]);
});
