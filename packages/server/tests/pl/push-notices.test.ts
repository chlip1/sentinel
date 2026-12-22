import { describe, expect, it } from 'vitest';

import type { WorkerTask } from '@shared/protocol';

import { alertNotice, forLockScreen, reminderNotice, taskNotice } from '../../src/push/notices';

const task = (extra: Partial<WorkerTask>) =>
  ({ id: 'w1', title: 'Naprawa logowania', status: 'done', result: 'Konto: 12 345 zł', ...extra }) as WorkerTask;

describe('forLockScreen', () => {
  it.each([
    ['Zapłać 1 200 zł za kurs', 'Zapłać … za kurs'],
    ['Zapłać 1\u00a0200,50\u00a0zł', 'Zapłać …'],
    ['Odłóż 30 tys. zł na lokatę', 'Odłóż … na lokatę'],
    ['Odłóż 30 tys. na lokatę', 'Odłóż … na lokatę'],
    ['Majątek 1,2 mln', 'Majątek …'],
    ['Przelew 500 złotych', 'Przelew …'],
    ['Próg 60 000 dolarów', 'Próg …'],
    ['Kup 0,05 BTC', 'Kup …'],
    ['O 15:30 oddaj 300 zł', 'O 15:30 oddaj …'],
    ['Pay $1,200 today', 'Pay … today'],
    ['Pay 5k EUR today', 'Pay … today'],
  ])('hides the amount in %s', (text, shown) => expect(forLockScreen(text)).toBe(shown));

  it.each([
    'Spotkanie o 15:30, sala 204',
    'Zadzwoń 600 700 800',
    'Biegaj 5 km przez 30 min',
    'Zabierz 3 złączki',
    'Faktura 12/2026',
  ])('keeps %s', text => expect(forLockScreen(text)).toBe(text));

  it('fits in one short line', () => {
    expect(forLockScreen('a\n\n  b')).toBe('a b');
    expect(forLockScreen('x'.repeat(500))).toHaveLength(100);
  });
});

describe('notices', () => {
  it('say who finished what, never the result', () => {
    expect(taskNotice(task({}), 'Koder', 'skończone')).toEqual({
      title: 'Koder · skończone',
      body: 'Naprawa logowania',
      tag: 'task-w1',
    });
    expect(taskNotice(task({ status: 'failed' }), null, 'zakończone błędem')!.title).toBe(
      'Zadanie · zakończone błędem'
    );
    expect(taskNotice(task({ status: 'stopped' }), 'Koder', 'zatrzymane')).toBeNull();
  });

  it('show the reminder, and only the title of an alert', () => {
    const r = { id: 'r1', text: 'Oddaj Janowi 50 zł', at: 0, fired: true };
    expect(reminderNotice(r)).toEqual({ title: 'Przypomnienie', body: 'Oddaj Janowi …', tag: 'reminder-r1' });
    expect(alertNotice('Duży ruch majątku')).toEqual({
      title: 'Duży ruch majątku',
      body: 'Szczegóły w Sentinelu.',
      tag: 'alert-Duży ruch majątku',
    });
  });
});
