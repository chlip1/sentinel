import { language, serverText } from '@shared/locales';
import type { BriefingSection, HudInput, PushNotice } from '@shared/protocol';

import { forLockScreen } from '../push/notices';
import { joinList, short } from '../util/text';

const MAX_TITLE = 60;
const MAX_LINE = 200;
const MAX_LINES = 8;

/** What the briefing gives out: a card for the window, a sentence to say and a notice fit for a locked screen. */
export interface ComposedBriefing {
  card: HudInput;
  sentence: string;
  notice: PushNotice;
  titles: string[];
}

const oneLine = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

/** A section as a module returned it, made safe to show: text only, short, at most a few lines; `null` when empty. */
export function cleanSection(raw: unknown): BriefingSection | null {
  if (!raw || typeof raw !== 'object') return null;
  const { title, lines } = raw as Partial<BriefingSection>;
  const name = short(oneLine(title), MAX_TITLE);
  const kept = (Array.isArray(lines) ? lines : [])
    .map(oneLine)
    .filter(Boolean)
    .map(l => short(l, MAX_LINE));
  if (!name || !kept.length) return null;
  if (kept.length > MAX_LINES) {
    return {
      title: name,
      lines: [...kept.slice(0, MAX_LINES - 1), serverText.briefing.more(kept.length - MAX_LINES + 1)],
    };
  }
  return { title: name, lines: kept };
}

/** The date as a heading, e.g. "Tuesday, 22 December", in the briefing's time zone. */
export function dateLabel(now: number, timeZone: string | null): string {
  return new Intl.DateTimeFormat(language.tag, {
    timeZone: timeZone ?? undefined,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(now));
}

/**
 * The card holds every line; the sentence and both notifications name only the sections. A section's lines may carry
 * amounts, names of clients or titles of work, so they stay in the window.
 */
export function composeBriefing(
  sections: BriefingSection[],
  o: { now: number; timeZone: string | null; late: boolean }
): ComposedBriefing {
  const text = serverText.briefing;
  const titles = sections.map(s => s.title);
  const heading = `*${dateLabel(o.now, o.timeZone)}${o.late ? ` · ${text.late}` : ''}*`;
  const body = sections.length
    ? sections.map(s => [`### ${s.title}`, ...s.lines.map(l => `- ${l}`)].join('\n'))
    : [text.empty];
  const names = joinList(titles);
  return {
    card: { title: text.title, kind: 'markdown', markdown: [heading, ...body].join('\n\n') },
    sentence: titles.length ? text.spoken(names) : text.spokenEmpty,
    notice: {
      title: text.title,
      body: forLockScreen(titles.length ? text.notice(names) : text.noticeEmpty),
      tag: 'briefing',
    },
    titles,
  };
}
