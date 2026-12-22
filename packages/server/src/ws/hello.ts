import { serverText } from '@shared/locales';
import type { HelloMessage } from '@shared/protocol';

import type { Services } from '../app/services';
import { uiConfig } from '../modules/ui-config';
import { projectList } from '../projects/projects';
import { voicesFor } from '../speech/voices';
import { agentCards } from '../team/team';

/**
 * Everything the window needs on connect. Fields returned by modules' `hello` are added as they are, `undefined`
 * turned into `null`: a field that is present switches its panel on.
 */
export function buildHello(s: Services): HelloMessage {
  const panels = Object.assign(
    {},
    ...s.modules.map(mod => Object.fromEntries(Object.entries(mod.hello?.() || {}).map(([k, v]) => [k, v ?? null])))
  ) as Partial<HelloMessage>;
  return {
    type: 'hello',
    brain: s.brain.status(),
    settings: s.settings,
    tasks: s.workers.list(),
    todos: s.todos.snapshot(),
    feed: s.hub.feed,
    hud: s.hud.current,
    reminders: s.reminders.pending(),
    voices: voicesFor(s.config, s.settings.language),
    agents: agentCards(s.config),
    projects: projectList(s.config),
    modules: s.modules.map(mod => mod.name),
    ui: uiConfig(s.modules, s.config.ui, (name, e) =>
      s.hub.activity('system', serverText.activity.moduleError(name, `ui: ${e.message}`))
    ),
    limits: s.limits.current,
    build: s.webBuild(),
    ...panels,
    terminal: s.hasTerminal,
    approval: s.approvals.current(),
    autostart: s.autostart(),
    ...(s.pullRequests?.visible() && { pullRequests: s.pullRequests.visible()! }),
  };
}
