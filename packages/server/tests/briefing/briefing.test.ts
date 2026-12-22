import { describe, expect, it } from 'vitest';

import { serverText } from '@shared/locales';
import type { HudInput, PushNotice } from '@shared/protocol';

import { MorningBriefing } from '../../src/briefing/briefing';
import type { BriefingSource } from '../../src/briefing/briefing';
import { cleanSection, composeBriefing } from '../../src/briefing/compose';
import type { BriefingPlan } from '../../src/briefing/schedule';
import { joinList } from '../../src/util/text';
import { memoryStore } from '../helpers';

const AT_TIME = Date.parse('2026-12-22T06:30:00Z');
const AFTER_SLEEP = Date.parse('2026-12-22T08:40:00Z');
const NEXT_DAY = Date.parse('2026-12-23T07:00:00Z');

const SECRET_LINES = ['Net worth $412,000 (+$1,250)', 'Payment from Acme Ltd: $300', 'Fix the login for Jane Doe'];

function harness(
  o: { sources?: BriefingSource[]; aloud?: boolean; listeners?: string[]; store?: ReturnType<typeof memoryStore> } = {}
) {
  const store = o.store ?? memoryStore();
  const log = {
    shown: [] as HudInput[],
    mac: [] as { title: string; text: string }[],
    phone: [] as PushNotice[],
    activity: [] as string[],
    spoken: [] as { text: string; to: string[] }[],
    since: [] as (number | null)[],
  };
  let screen: HudInput | null = null;
  const plan: BriefingPlan = {
    enabled: true,
    time: '07:30',
    days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
    timeZone: 'Europe/Warsaw',
    catchUpHours: 5,
  };
  const briefing = new MorningBriefing<string>({
    store,
    plan: () => plan,
    aloud: () => o.aloud ?? true,
    sources: since => {
      log.since.push(since);
      return (
        o.sources ?? [
          { name: 'worth', summary: () => ({ title: 'Net worth', lines: SECRET_LINES.slice(0, 1) }) },
          { name: 'shop', summary: async () => ({ title: 'Shop', lines: SECRET_LINES.slice(1) }) },
        ]
      );
    },
    show: card => {
      screen = card;
      log.shown.push(card);
    },
    showing: card => screen === card || screen?.markdown === card.markdown,
    notifyMac: (title, text) => log.mac.push({ title, text }),
    notifyPhone: notice => log.phone.push(notice),
    activity: text => log.activity.push(text),
    listeners: () => o.listeners ?? [],
    speak: (text, to) => log.spoken.push({ text, to }),
    timeoutMs: 50,
  });
  return { briefing, log, store, plan, replaceScreen: (card: HudInput) => (screen = card) };
}

describe('the scheduled briefing', () => {
  it('puts the sections into one card and tells the phone and the Mac', async () => {
    const { briefing, log } = harness();
    expect(await briefing.tick(AT_TIME - 60_000)).toBe(false);
    expect(await briefing.tick(AT_TIME)).toBe(true);
    expect(log.shown).toHaveLength(1);
    const card = log.shown[0]!;
    expect(card.title).toBe(serverText.briefing.title);
    for (const line of SECRET_LINES) expect(card.markdown).toContain(line);
    expect(card.markdown).toContain('### Net worth');
    expect(card.markdown).not.toContain(serverText.briefing.late);
    expect(log.phone).toHaveLength(1);
    expect(log.mac).toHaveLength(1);
    expect(log.activity.at(-1)).toBe(serverText.briefing.activity('Net worth, Shop'));
  });

  it('keeps notifications lean: section names only, no lines, amounts or names', async () => {
    const { briefing, log } = harness({
      sources: [
        { name: 'worth', summary: () => ({ title: 'Net worth', lines: SECRET_LINES.slice(0, 1) }) },
        { name: 'gain', summary: () => ({ title: 'Gain $5,000', lines: ['x'] }) },
        { name: 'shop', summary: () => ({ title: 'Shop', lines: SECRET_LINES.slice(1) }) },
      ],
    });
    await briefing.tick(AT_TIME);
    const notice = log.phone[0]!;
    const visible = [notice.title, notice.body, log.mac[0]!.title, log.mac[0]!.text].join('\n');
    for (const secret of ['412', '1,250', 'Acme', '$300', 'Jane', '5,000']) expect(visible).not.toContain(secret);
    expect(notice.body).toContain('Net worth');
    expect(notice.body).toContain('Shop');
    expect(notice.body.length).toBeLessThanOrEqual(100);
    expect(notice.tag).toBe('briefing');
    expect(briefing.last?.sentence).not.toContain('412');
  });

  it('gives a missed briefing once, marked as late, when the Mac wakes up', async () => {
    const { briefing, log } = harness();
    expect(await briefing.tick(AFTER_SLEEP)).toBe(true);
    expect(log.shown[0]!.markdown).toContain(serverText.briefing.late);
    expect(briefing.last?.late).toBe(true);
    expect(await briefing.tick(AFTER_SLEEP + 30_000)).toBe(false);
    expect(log.phone).toHaveLength(1);
  });

  it('is not given twice: not by overlapping ticks, not after a restart', async () => {
    let release!: () => void;
    const slow = new Promise<void>(r => (release = r));
    const store = memoryStore();
    const { briefing, log } = harness({
      store,
      sources: [{ name: 'slow', summary: async () => (await slow, { title: 'Slow', lines: ['done'] }) }],
    });
    const first = briefing.tick(AT_TIME);
    expect(await briefing.tick(AT_TIME + 1000)).toBe(false);
    const restarted = harness({ store });
    expect(await restarted.briefing.tick(AT_TIME + 2000)).toBe(false);
    release();
    expect(await first).toBe(true);
    expect(log.phone).toHaveLength(1);
    expect(restarted.log.phone).toHaveLength(0);
    expect(await harness({ store }).briefing.tick(AT_TIME + 60_000)).toBe(false);
    expect(await harness({ store }).briefing.tick(NEXT_DAY)).toBe(true);
  });

  it('tells the sources when the previous briefing was', async () => {
    const { briefing, log } = harness();
    await briefing.tick(AT_TIME);
    await briefing.tick(NEXT_DAY);
    expect(log.since).toEqual([null, AT_TIME]);
  });

  it('leaves out a section that fails or takes too long and says so in the work log', async () => {
    const { briefing, log } = harness({
      sources: [
        { name: 'broken', summary: () => Promise.reject(new Error('offline')) },
        { name: 'stuck', summary: () => new Promise(() => {}) },
        { name: 'empty', summary: () => null },
        { name: 'fine', summary: () => ({ title: 'Fine', lines: ['ok'] }) },
      ],
    });
    expect(await briefing.tick(AT_TIME)).toBe(true);
    expect(briefing.last?.card?.markdown).toContain('### Fine');
    expect(log.activity).toContain(serverText.briefing.failed('broken', 'offline'));
    expect(log.activity).toContain(serverText.briefing.failed('stuck', serverText.briefing.timeout));
  });

  it('still gives a card when nothing is urgent', async () => {
    const { briefing, log } = harness({ sources: [] });
    await briefing.tick(AT_TIME);
    expect(log.shown[0]!.markdown).toContain(serverText.briefing.empty);
    expect(log.phone[0]!.body).toBe(serverText.briefing.noticeEmpty);
  });
});

describe('reading the briefing aloud', () => {
  it('reads it at once to the windows that listen', async () => {
    const { briefing, log } = harness({ listeners: ['mac'] });
    await briefing.tick(AT_TIME);
    expect(log.spoken).toEqual([{ text: briefing.last!.sentence, to: ['mac'] }]);
    expect(briefing.seen('phone', AT_TIME + 60_000)).toBe(false);
  });

  it('otherwise waits for a window to wake up, reads it once and brings the card back', async () => {
    const { briefing, log, replaceScreen, store } = harness();
    await briefing.tick(AT_TIME);
    expect(log.spoken).toEqual([]);
    replaceScreen({ title: 'Something else', markdown: 'x' });
    expect(briefing.seen('phone', AT_TIME + 3600_000)).toBe(true);
    expect(log.spoken).toEqual([{ text: briefing.last!.sentence, to: ['phone'] }]);
    expect(log.shown).toHaveLength(2);
    expect(briefing.seen('mac', AT_TIME + 3700_000)).toBe(false);
    expect(harness({ store }).briefing.seen('mac', AT_TIME + 3800_000)).toBe(false);
  });

  it('says nothing about yesterday', async () => {
    const { briefing, log } = harness();
    await briefing.tick(AT_TIME);
    expect(briefing.seen('mac', NEXT_DAY - 3 * 3600_000)).toBe(false);
    expect(log.spoken).toEqual([]);
  });

  it('stays on the screen only when reading aloud is off', async () => {
    const { briefing, log } = harness({ aloud: false, listeners: ['mac'] });
    await briefing.tick(AT_TIME);
    expect(briefing.seen('mac', AT_TIME + 60_000)).toBe(false);
    expect(log.spoken).toEqual([]);
  });
});

describe('module sections', () => {
  it('are text only, on one line each, and cut to eight lines', () => {
    const lines = Array.from({ length: 12 }, (_, i) => `line ${i}\nmore`);
    const s = cleanSection({ title: '  Shop  ', lines: [...lines, 42, null, ''] })!;
    expect(s.title).toBe('Shop');
    expect(s.lines).toHaveLength(8);
    expect(s.lines[0]).toBe('line 0 more');
    expect(s.lines.at(-1)).toBe(serverText.briefing.more(5));
  });

  it('are left out when they have no title or no lines', () => {
    for (const raw of [null, 'text', { title: '', lines: ['x'] }, { title: 'x', lines: [] }, { title: 'x' }])
      expect(cleanSection(raw)).toBeNull();
  });

  it('give a sentence that names them', () => {
    const out = composeBriefing(
      [
        { title: 'A', lines: ['1'] },
        { title: 'B', lines: ['2'] },
      ],
      { now: AT_TIME, timeZone: 'Europe/Warsaw', late: false }
    );
    expect(out.sentence).toBe(serverText.briefing.spoken(joinList(['A', 'B'])));
    expect(out.titles).toEqual(['A', 'B']);
  });
});
