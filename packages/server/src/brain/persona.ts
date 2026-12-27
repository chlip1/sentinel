import { personaText } from '@shared/locales';

import type { SentinelConfig } from '../config';
import type { SentinelModule } from '../modules/types';
import { platform } from '../platform';
import { capitalize, joinList } from '../util/text';
import { chromeEnabled } from './chrome';

/** The brain's system prompt, built from the config (user, team) and the modules (their tools and sentences). */
export function buildPersona(
  config: SentinelConfig,
  modules: Pick<SentinelModule, 'briefing' | 'persona'>[] = [],
  computer = platform.computer,
  approvals: string[] = []
): string {
  const { name, genitive } = config.user;
  const agents = Object.values(config.agents);
  const team = agents.map(a => `${a.name} (${a.short || a.role.toLowerCase()})`).join(', ');
  const briefing = [
    ...modules.flatMap(m => m.briefing || []),
    'todo_list',
    ...(agents.length ? ['task_list'] : []),
    'reminder_list',
  ];
  return personaText.brain({
    name,
    nameCapitalized: capitalize(name),
    genitive,
    computer,
    homeLabel: config.homeLabel,
    does: [
      personaText.basics,
      ...modules.flatMap(m => m.persona || []),
      ...(agents.length
        ? [personaText.team(team, agents.at(-1)!.name), personaText.queue, personaText.finishedTasks]
        : []),
      personaText.reminders,
      ...(approvals.length ? [personaText.approvals(approvals.join(', '))] : []),
      ...(chromeEnabled(config) ? [personaText.chrome] : []),
      personaText.briefing(joinList(briefing)),
    ],
    extra: config.personaExtra,
  });
}
