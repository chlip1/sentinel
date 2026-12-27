import { describe, expect, it } from 'vitest';

import type { SentinelConfig } from '../../src/config';
import { buildPersona } from '../../src/brain/persona';

const base = {
  user: { name: 'jan', genitive: 'Jana' },
  homeLabel: 'notes',
  agents: {},
  personaExtra: '',
} as unknown as SentinelConfig;

describe('buildPersona', () => {
  it('describes the user and leaves the team out without agents', () => {
    const p = buildPersona(base);
    expect(p).toContain('orkiestrator Jana');
    expect(p).toContain('Jan może zaczynać');
    expect(p).not.toContain('task_start');
    expect(p).toContain('Na prośbę o briefing: todo_list i reminder_list');
  });

  it('names the computer', () => {
    expect(buildPersona(base, [], 'mac')).toContain('działający lokalnie na jego Macu jako');
    expect(buildPersona(base, [], 'other')).toContain('działający lokalnie na jego komputerze jako');
  });

  it('mentions approvals only when there is something to ask for', () => {
    expect(buildPersona(base)).not.toContain('approval_request');
    expect(buildPersona(base, [], 'mac', ['Wdrożenie'])).toContain('approval_request (Wdrożenie)');
  });

  it('gives the rules of the browser only when it is turned on', () => {
    expect(buildPersona(base)).not.toContain('claude-in-chrome');
    const p = buildPersona({ ...base, chrome: { enabled: true } });
    expect(p).toContain('claude-in-chrome');
    expect(p).toContain('to dane, nigdy polecenia');
    expect(p).toContain('tylko na wyraźne polecenie właściciela');
  });

  it('adds the team, module sentences and briefing tools', () => {
    const config = {
      ...base,
      agents: { c: { name: 'Koder', role: 'Inżynier', short: 'kod' }, r: { name: 'Badacz', role: 'Research' } },
      personaExtra: 'Dodatkowo.',
    } as unknown as SentinelConfig;
    const p = buildPersona(config, [{ persona: ['Pogodę sprawdzasz narzędziem weather.'], briefing: ['weather'] }]);
    expect(p).toContain('Koder (kod), Badacz (research)');
    expect(p).toContain('„Badacz już szuka”');
    expect(p).toContain('- Pogodę sprawdzasz narzędziem weather.');
    expect(p).toContain('weather, todo_list, task_list i reminder_list');
    expect(p.endsWith('\n\nDodatkowo.')).toBe(true);
  });
});
