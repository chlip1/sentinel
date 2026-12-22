import { esc } from '../dom';

const DESTROYS = /\b(destroyed|replaced|[1-9]\d* to destroy)\b/;

const lineTone = (line: string): string => {
  if (DESTROYS.test(line) || /^\s*-(\/\+)?\s/.test(line)) return 'loss';
  if (/^\s*\+(\/-)?\s/.test(line)) return 'gain';
  if (/^\s*~\s/.test(line)) return 'amber';
  return line.startsWith('$ ') ? 'cmd' : '';
};

/** Output of a plan with additions, changes and removals in colour. */
export const planHtml = (output: string): string =>
  output
    .split('\n')
    .map(line => {
      const tone = lineTone(line);
      return tone ? `<span class="${tone}">${esc(line)}</span>` : esc(line);
    })
    .join('\n');

/** The sentence `tofu` and `terraform` sum the plan up with; `null` for other programs. */
export const planSummary = (output: string): string | null =>
  output.match(/^(Plan: .+|No changes\. .+)$/gm)?.at(-1) ?? null;
