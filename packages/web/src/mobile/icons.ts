/**
 * The phone's tab bar; `queue` is the agents' queue, `worth` and `habits` need their modules, `prs` the pull requests panel, `more` opens the sheet
 * with the rest.
 */
export type MobileItem = 'talk' | 'todo' | 'queue' | 'worth' | 'habits' | 'proj' | 'work' | 'notes' | 'prs' | 'more';

const PATHS: Record<MobileItem, string> = {
  talk: '<path d="M4.5 5.5h15a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4.5 3.5v-3.5h-1a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z"/><path d="M8 10h8M8 13h5"/>',
  todo: '<path d="M10 6.5h10M10 12h10M10 17.5h10"/><path d="m3.8 6.5 1.6 1.6 2.6-2.8M3.8 12l1.6 1.6 2.6-2.8M3.8 17.5l1.6 1.6 2.6-2.8"/>',
  queue:
    '<rect x="3.5" y="4.5" width="7" height="6" rx="1.2"/><rect x="13.5" y="4.5" width="7" height="6" rx="1.2"/><rect x="8.5" y="14.5" width="7" height="6" rx="1.2"/><path d="M7 10.5v1.5a1.5 1.5 0 0 0 1.5 1.5H12v1M17 10.5v1.5a1.5 1.5 0 0 1-1.5 1.5H12"/>',
  worth: '<path d="M3.5 20h17"/><path d="m4.5 15.5 4.8-5 3.6 3 6.6-7"/><path d="M15 6.5h4.5V11"/>',
  habits: '<circle cx="12" cy="12" r="8.5"/><path d="m8.2 12.3 2.7 2.7 5-5.6"/>',
  proj: '<path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8Z"/><path d="m3.5 12 8.5 4.5 8.5-4.5"/><path d="m3.5 16 8.5 4.5 8.5-4.5"/>',
  work: '<path d="M3 12h4l2.6-6.5 4.6 13 2.6-6.5H21"/>',
  notes: '<path d="M6 3.5h8.5l4 4v13H6Z"/><path d="M14 3.5V8h4.5M9 12.5h6.5M9 16h4.5"/>',
  prs: '<circle cx="6.5" cy="5.5" r="2"/><circle cx="6.5" cy="18.5" r="2"/><circle cx="17.5" cy="18.5" r="2"/><path d="M6.5 7.5v9M17.5 16.5V9.5a3 3 0 0 0-3-3H11"/><path d="m13 4.5-2 2 2 2"/>',
  more: '<circle cx="5.5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18.5" cy="12" r="1.5"/>',
};

export const icon = (k: MobileItem): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[k]}</svg>`;

export const CHEVRON =
  '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m9.5 6 6 6-6 6"/></svg>';
