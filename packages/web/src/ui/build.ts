import { $, qs } from '../dom';
import { MOBILE } from '../env';
import { S } from '../state';
import { shouldReload } from './build-check';

const ASKED_KEY = 'sentinel.reloadedForBuild';

/**
 * A phone keeps the page of an installed app in memory for days, so after an update it would run the old scripts.
 * It reloads when it reconnects to a server with a newer window, but not while you type or talk. The Mac's window
 * stays as it is: a reload would bring back the start screen and stop hands-free listening.
 */
export function followBuild(server: string | null | undefined): boolean {
  if (!MOBILE) return false;
  const page = qs<HTMLMetaElement>('meta[name="sentinel-build"]')?.content ?? '';
  const busy = S.ptt || !!$<HTMLInputElement>('input').value.trim();
  if (!shouldReload({ page, server, asked: sessionStorage.getItem(ASKED_KEY), busy })) return false;
  sessionStorage.setItem(ASKED_KEY, server!);
  location.reload();
  return true;
}
