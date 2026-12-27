import type { Server } from 'node:http';
import { join } from 'node:path';

import { language, serverText, setLanguage } from '@shared/locales';

import { Alerts } from '../alerts/alerts';
import { Brain } from '../brain/brain';
import { chromeEnabled, chromeLimits } from '../brain/chrome';
import { MorningBriefing } from '../briefing/briefing';
import type { BriefingSource } from '../briefing/briefing';
import { agentSection, pullRequestSection, reminderSection, todoSection } from '../briefing/core-sections';
import { localClock } from '../briefing/schedule';
import type { SentinelConfig } from '../config';
import { Attachments } from '../conversation/attachments';
import { Conversation } from '../conversation/conversation';
import { Transcript } from '../conversation/transcript';
import { Recovery } from '../health/recovery';
import { reportServerRestart } from '../health/server-restart';
import { HudCard } from '../hud/hud-card';
import { createHttpServer } from '../http/http-server';
import { approvalRequestRoutes, approvalRoutes } from '../http/routes/approval-routes';
import { pullRequestRoutes } from '../http/routes/pull-request-routes';
import { coreRoutes } from '../http/routes/core-routes';
import { pushRoutes } from '../http/routes/push-routes';
import { terminalRoutes } from '../http/routes/terminal-routes';
import { readWebBuild, staticMounts } from '../http/static-files';
import { Hub } from '../hub/hub';
import { UsageLimitsWatch } from '../limits/usage-limits';
import { readUsageReport } from '../limits/usage-report';
import { BrowserLog } from '../activity/browser-log';
import { registerDescriptions } from '../activity/describe-tool';
import { createApprovals } from '../approvals/create-approvals';
import { createPullRequests } from '../pull-requests/create-pull-requests';
import type { PullRequests } from '../pull-requests/pull-requests';
import { createTerminalAccess } from '../terminal/access';
import { loadModules, moduleFiles } from '../modules/loader';
import type { ModuleContext } from '../modules/types';
import { platform } from '../platform';
import { ProjectInfoCache } from '../projects/projects';
import { httpDeliver } from '../push/deliver';
import type { Deliver } from '../push/deliver';
import { alertNotice, reminderNotice } from '../push/notices';
import { PushService } from '../push/push-service';
import { Reminders } from '../reminders/reminders';
import { newAppKey, onlyFromApp } from '../security/app-key';
import { createGuard } from '../security/guard';
import { Audience } from '../speech/audience';
import { Speaker } from '../speech/speaker';
import { createSpeechClient } from '../speech/speech-client';
import { SpeechService } from '../speech/speech-service';
import { VoiceModels } from '../speech/voice-models';
import type { Client } from '../hub/client';
import { createStore } from '../store/json-store';
import { createTerminal } from '../terminal/create-terminal';
import { LocalTodos } from '../todos/local-todos';
import { TodoService } from '../todos/todo-service';
import { agentPrefix } from '../team/team';
import { announceBlocked, announceFinished, announcePlan } from '../workers/announce';
import type { AnnounceDeps } from '../workers/announce';
import { ResourceMonitor } from '../workers/resources';
import { Workers } from '../workers/workers';
import { attachWebSocket } from '../ws/ws-server';
import { briefingPlan, changeLanguage, loadSettings, saveSettings } from './settings';
import type { Services } from './services';

export interface AppPaths {
  root: string;
  dataDir: string;
  privateDir: string | null;
  /** Built window files. */
  webDir: string;
  /** Built MCP server the brain starts. */
  mcpEntry: string;
  /** Built check of the brain's browser tools, run by Claude Code before each of them. */
  chromeGuard: string;
}

export interface App {
  services: Services;
  server: Server;
  speechService: SpeechService;
  /** Listens on 127.0.0.1 and starts the brain, speech, reminders and the modules' timers; errors go to `server`. */
  listen(): Promise<void>;
  shutdown(): void;
}

const REMINDER_TICK_MS = 10_000;
const LIMITS_TICK_MS = 30_000;
const BRIEFING_TICK_MS = 30_000;

/**
 * Builds the whole server: services, modules, HTTP and WebSocket. Nothing runs until `listen()`. Tests pass their own
 * `deliver`, so no notification leaves the Mac, and their own `terminalHost`, so no system prompt shows up.
 */
export async function createApp(
  config: SentinelConfig,
  paths: AppPaths,
  deliver: Deliver = httpDeliver(),
  terminalHost = platform.terminal
): Promise<App> {
  const store = createStore(paths.dataDir);
  const settings = loadSettings(config, store);
  setLanguage(settings.language);
  const hub = new Hub();
  const speech = createSpeechClient(config.speechPort);
  const python = platform.python(paths.root);
  const voiceModels = new VoiceModels({
    root: paths.root,
    python,
    client: speech,
    report: (text, tone) => {
      hub.activity('system', text);
      hub.toast(serverText.voiceModel.title, text, tone);
    },
  });
  const audience = new Audience(hub.clients);
  const speaker = new Speaker({
    enabled: () => !!settings.speak,
    maxChars: config.maxSpokenChars,
    targets: reply => audience.targets(reply),
    synth: text => speech.synth(text, settings.voice, settings.pace),
  });
  const recovery = (part: () => string) =>
    new Recovery({ part, log: text => hub.activity('system', text), notify: platform.notify });
  const brain = new Brain({
    config,
    store,
    root: paths.root,
    dataDir: paths.dataDir,
    mcpEntry: paths.mcpEntry,
    chromeGuard: paths.chromeGuard,
    recovery: recovery(() => serverText.health.brain),
  });
  const limits = new UsageLimitsWatch({
    read: () => readUsageReport(paths.dataDir),
    watched: () => hub.clients.size > 0,
    changed: current => hub.broadcast({ type: 'limits', limits: current }),
  });
  const workers = new Workers(config, store, {
    dir: join(paths.dataDir, 'workers'),
    maxParallel: () => settings.maxParallel ?? config.maxParallel,
    resources: new ResourceMonitor({
      config: () => config.queue,
      usage: () => limits.current,
      memory: () => platform.memory(),
    }),
  });
  const transcript = new Transcript(store);
  const attachments = new Attachments(join(paths.dataDir, 'uploads'));
  const conversation = new Conversation({
    ...{ settings, hub, brain, speaker, audience, transcript, attachments },
    browser: new BrowserLog(chromeLimits(config)),
  });
  const push = new PushService({
    store,
    contact: config.push.contact,
    allowLogins: config.remote.allowLogins,
    deliver,
  });
  const reminders = new Reminders(store, {
    changed: list => hub.broadcast({ type: 'reminders', list }),
    fire: r => {
      hub.activity('task', serverText.activity.reminder(r.text));
      hub.toast(serverText.reminder.title, r.text, 'amber');
      speaker.say(serverText.reminder.spoken(r.text));
      platform.notify(serverText.reminder.notification, r.text);
      void push.send(reminderNotice(r));
    },
  });
  const alerts = new Alerts(store, {
    activity: text => hub.activity('task', text),
    toast: (title, text, tone) => hub.toast(title, text, tone),
    notifyMac: platform.notify,
    notifyPhone: title => void push.send(alertNotice(title)),
    speak: text => speaker.say(text),
    speaking: () => !!settings.speak,
  });
  const hud = new HudCard(store, hud => hub.broadcast({ type: 'hud', hud }));
  const briefing = new MorningBriefing<Client>({
    store,
    plan: () => briefingPlan(config, settings),
    aloud: () => settings.briefingAloud !== false && !!settings.speak,
    sources: since => {
      const plan = briefingPlan(config, settings);
      const now = Date.now();
      const core: BriefingSource[] = [
        { name: 'reminders', summary: () => reminderSection(reminders.pending(), now, plan.timeZone) },
        { name: 'pull-requests', summary: () => pullRequestSection(services.pullRequests?.visible() ?? null) },
        {
          name: 'agents',
          summary: () =>
            agentSection(workers.list().own, key => (key && config.agents[key]?.name) || config.homeLabel, since, now),
        },
      ];
      if (!services.modules.some(m => m.todos)) {
        core.unshift({
          name: 'tasks',
          summary: async () => todoSection(await services.todos.list(), localClock(now, plan.timeZone).date),
        });
      }
      const fromModules = services.modules
        .filter(m => m.briefingSummary)
        .map(m => ({ name: m.name, summary: () => m.briefingSummary!() }));
      return [...fromModules, ...core];
    },
    show: card => hud.show(card),
    showing: card => hud.current?.markdown === card.markdown,
    notifyMac: platform.notify,
    notifyPhone: notice => void push.send(notice),
    activity: text => hub.activity('task', text),
    listeners: () => [...hub.clients].filter(c => c.wantsAudio),
    speak: (text, to) => speaker.say(text, false, to),
  });

  const services: Services = {
    config,
    store,
    settings,
    hub,
    guard: createGuard(config.port, config.allowedOrigins, config.remote),
    brain,
    workers,
    todos: new TodoService(new LocalTodos(store, list => hub.broadcast({ type: 'todos', list })), () =>
      services.modules.map(m => m.todos)
    ),
    reminders,
    hud,
    projects: new ProjectInfoCache(config),
    transcript,
    attachments,
    conversation,
    speaker,
    speech,
    voiceModels,
    alerts,
    limits,
    push,
    briefing,
    hasTerminal: false,
    approvals: { names: {}, current: () => null },
    pullRequests: null,
    webBuild: () => readWebBuild(paths.webDir),
    autostart: () => platform.autostart(paths.root),
    modules: [],
    saveSettings: () => saveSettings(config, store, settings),
    setLanguage: code => {
      changeLanguage(config, settings, code);
      setLanguage(code);
      speaker.cancel();
      brain.restart();
      hub.activity('system', serverText.activity.language(language.name));
    },
  };

  conversation.attach();
  brain.on('rateLimit', info => limits.onEvent(info));
  workers.on('rateLimit', info => limits.onEvent(info));
  workers.on('change', list => hub.broadcast({ type: 'tasks', list }));
  const announce: AnnounceDeps = {
    config,
    hub,
    brain,
    speaker,
    conversation,
    notifyMac: platform.notify,
    notifyPhone: notice => void push.send(notice),
  };
  workers.on('started', w => {
    if (!w.quiet) hub.activity('task', `${agentPrefix(config, w.agent)}${serverText.activity.taskStart(w.title)}`);
  });
  workers.on('finished', w => announceFinished(announce, w));
  workers.on('planSettled', tasks => announcePlan(announce, tasks));
  workers.on('blocked', (tasks, cause) => announceBlocked(announce, tasks, cause));

  const speechService = new SpeechService({
    root: paths.root,
    python,
    dataDir: paths.dataDir,
    privateDir: paths.privateDir,
    port: config.speechPort,
    speech: config.speech,
    configLanguage: config.language,
    client: speech,
    voice: () => settings.voice,
    log: text => hub.activity('system', text),
    onReady: h => hub.broadcast({ type: 'speech', ready: true, ...h }),
    recovery: recovery(() => serverText.health.speech),
  });

  const windows = createTerminalAccess(services.guard);
  const appOnly = chromeEnabled(config);
  const access = appOnly ? onlyFromApp(windows, newAppKey(paths.dataDir)) : windows;
  const terminal = createTerminal(services, paths.dataDir, terminalHost, platform.notify, { access, appOnly });
  services.hasTerminal = !!terminal;
  let pullRequests: PullRequests | null = null;
  const approvals = createApprovals(services, paths.dataDir, terminal && terminalHost, platform.notify, access, a => {
    if (!a.action.startsWith('pull-request-')) return;
    pullRequests?.approvalEnded(a);
    void pullRequests?.refresh();
  });
  if (approvals) {
    const names = Object.fromEntries([...approvals.actions].map(([key, a]) => [key, a.name]));
    services.approvals = { names, current: () => approvals.current() };
    brain.approvals = Object.values(names);
  }
  pullRequests = createPullRequests(services, paths.dataDir, approvals, platform.notify);
  services.pullRequests = pullRequests;
  const server = createHttpServer(
    services,
    [
      ...coreRoutes(services),
      ...pushRoutes(services),
      ...(terminal ? terminalRoutes(terminal) : []),
      ...(approvals ? [...approvalRequestRoutes(approvals), ...approvalRoutes(approvals)] : []),
      ...(pullRequests ? pullRequestRoutes(pullRequests, windows) : []),
    ],
    staticMounts(paths.root, paths.webDir)
  );
  attachWebSocket(server, services, terminal);

  const ctx: ModuleContext = {
    config,
    ROOT: paths.root,
    DATA: paths.dataDir,
    PRIVATE: paths.privateDir,
    load: store.load,
    save: store.save,
    broadcast: msg => hub.broadcast(msg),
    activity: (kind, text) => hub.activity(kind, text),
    toast: (title, text, tone = 'amber') => hub.toast(title, text, tone),
    raiseAlert: alerts.raise,
    notifyMac: platform.notify,
    speak: text => speaker.say(text),
    settings,
    alerts: alerts.state,
    saveAlerts: alerts.save,
  };
  services.modules = await loadModules(moduleFiles(config, paths.privateDir), ctx);
  for (const mod of services.modules) registerDescriptions(mod.describe);
  brain.modules = services.modules;
  if (services.modules.length) console.log(`Sentinel: modules: ${services.modules.map(m => m.name).join(', ')}`);

  let reminderTimer: NodeJS.Timeout | undefined;
  let limitsTimer: NodeJS.Timeout | undefined;
  let briefingTimer: NodeJS.Timeout | undefined;

  return {
    services,
    server,
    speechService,
    listen: () =>
      new Promise(resolve => {
        server.listen(config.port, '127.0.0.1', async () => {
          console.log(`Sentinel: http://127.0.0.1:${config.port}`);
          reportServerRestart(process.env, text => hub.activity('system', text), platform.notify);
          brain.start();
          workers.resume();
          void speechService.start();
          void voiceModels.ensure(settings.voice);
          reminderTimer = setInterval(() => reminders.tick(), REMINDER_TICK_MS);
          limitsTimer = setInterval(() => void limits.tick(), LIMITS_TICK_MS);
          briefingTimer = setInterval(
            () =>
              void briefing
                .tick()
                .catch((e: Error) => hub.activity('system', serverText.briefing.failed('core', e.message))),
            BRIEFING_TICK_MS
          );
          pullRequests?.start();
          for (const mod of services.modules) {
            try {
              await mod.start?.();
            } catch (e) {
              hub.activity('system', serverText.activity.moduleError(mod.name, (e as Error).message));
            }
          }
          resolve();
        });
      }),
    shutdown() {
      clearInterval(reminderTimer);
      clearInterval(limitsTimer);
      clearInterval(briefingTimer);
      for (const mod of services.modules) {
        try {
          mod.stop?.();
        } catch {
          continue;
        }
      }
      pullRequests?.stop();
      approvals?.dispose();
      terminal?.dispose();
      brain.kill();
      speechService.stop();
      workers.dispose();
    },
  };
}
