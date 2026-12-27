import type { serverText as Shape } from '../pl/server';

/** What the server says, shows in the work log or answers to the brain's tools. */
export const serverText: typeof Shape = {
  acks: ['Let me check.', 'Looking now.', 'One moment.', 'On it.', 'Taking a look.'],
  restOnScreen: 'The rest is on the screen.',

  tools: {
    read: file => `reads ${file}`,
    edit: file => `edits ${file}`,
    write: file => `writes ${file}`,
    grep: pattern => `searches for “${pattern}”`,
    glob: pattern => `looks through ${pattern}`,
    bash: command => `runs ${command}`,
    webSearch: query => `searches the web: ${query}`,
    webFetch: host => `reads ${host}`,
    webFetchUnknown: 'reads a web page',
    browser: what => `in the browser: ${what}`,
    browserRefused: what => `blocked in the browser: ${what}`,
    browserAt: (action, site) => `${action} (${site ?? 'unknown site'})`,
    delegate: task => `delegates: ${task}`,
    plan: 'plans the steps',
    hudShow: title => `shows on the screen: ${title}`,
    hudClear: 'clears the screen',
    taskStart: title => `gives out a task: ${title}`,
    taskList: 'checks on the team',
    taskResult: 'reads a task result',
    taskStop: 'stops a task',
    taskPlan: title => `plans in the queue: ${title}`,
    taskQueue: 'checks the queue',
    taskCancel: 'cancels a task',
    taskReprioritize: 'changes the priority of a task',
    taskRetry: 'retries a task',
    todoAdd: text => `adds to the list: ${text}`,
    todoList: 'reads the to-do list',
    todoDone: 'ticks off a task',
    todoRemove: 'removes from the list',
    reminderSet: text => `sets a reminder: ${text}`,
    reminderList: 'checks the reminders',
    reminderCancel: 'removes a reminder',
    approvalRequest: action => `asks for approval: ${action}`,
    approvalStatus: 'checks the request for approval',
  },

  activity: {
    taskStart: title => `start: ${title}`,
    taskQueued: (title, why) => `queued: ${title} (${why})`,
    planQueued: (title, count) => `plan queued: ${title} (${count} tasks)`,
    reminder: text => `reminder: ${text}`,
    moduleError: (module, error) => `module ${module}: ${error}`,
    sessionLost: 'the session cannot be resumed, starting a new one',
    brainExited: (code, error) => `claude exited with code ${code}: ${error}`,
    interrupted: 'interrupted',
    skipped: text => `skipped (no “Sentinel”): ${text}`,
    newConversation: 'new conversation',
    imageAttached: path => `image attached: ${path}`,
    imageFailed: error => `image: ${error}`,
    remoteConnection: who => `connection from outside: ${who}`,
    recognitionFailed: error => `speech recognition: ${error}`,
    speechMissing: error => `the speech service did not start (${error}); install .venv as the README says`,
    language: name => `language: ${name}`,
    pushOn: 'phone notifications turned on',
    pushOff: 'phone notifications turned off',
  },

  health: {
    notification: 'Sentinel · self-healing',
    speech: 'the speech service',
    brain: 'the brain',
    exited: code => (code === null ? 'the process was stopped by a signal' : `exit code ${code}`),
    notAnswering: 'not answering',
    restarting: (part, reason, attempt, max, seconds) =>
      `${part}: ${reason}; restarting in ${seconds} s (attempt ${attempt} of ${max})`,
    gaveUp: (part, attempts) => `${part} does not come back after ${attempts} attempts; details: sentinel logs`,
    recovered: (part, attempts) => `${part} works again (attempts: ${attempts})`,
    serverRecovered: (reason, attempt) => `Sentinel is back after a failure (${reason}, attempt ${attempt})`,
  },

  voiceModel: {
    title: 'Voice',
    downloading: voice => `Downloading the voice ${voice} (about 60 MB). Until then replies are only on the screen.`,
    ready: voice => `The voice ${voice} is ready.`,
    failed: (voice, command) => `Could not download the voice ${voice}. Try in a terminal: ${command}`,
  },

  image: { title: 'Image attached', text: 'Say or type what to do with it.' },

  reminder: {
    title: 'Reminder',
    spoken: text => `Reminder: ${text}`,
    notification: 'Sentinel · reminder',
  },

  briefing: {
    title: 'Morning briefing',
    late: 'later than usual, the Mac was asleep',
    spoken: sections => `Good morning. The morning briefing is on the screen: ${sections}.`,
    spokenEmpty: 'Good morning. The morning briefing is on the screen, nothing urgent.',
    notice: sections => `Ready: ${sections}. Details in Sentinel.`,
    noticeEmpty: 'Nothing urgent. Details in Sentinel.',
    empty: 'Nothing urgent today.',
    more: count => `and ${count} more`,
    activity: sections => `morning briefing: ${sections || 'nothing urgent'}`,
    failed: (source, error) => `briefing, section ${source}: ${error}`,
    timeout: 'did not answer in time',
    tasks: 'Today’s tasks',
    overdue: (text, due) => `${text} (due ${due})`,
    reminders: 'Reminders',
    pullRequests: 'Pull requests',
    toReview: pr => `for your review: ${pr}`,
    waiting: pr => `waiting for a review: ${pr}`,
    ciFailing: 'checks failing',
    agents: 'Agents overnight',
    agent: (who, title, label) => `${who}: ${title} (${label})`,
  },

  push: {
    details: 'Details in Sentinel.',
    enabled: { title: 'Notifications are on', text: 'Tasks, reminders and alerts will show up here.' },
  },

  terminal: {
    errors: {
      address: 'Passkeys do not work at 127.0.0.1. Open Sentinel at localhost.',
      tooLate: 'This attempt has expired. Start again.',
      refused: 'The passkey was not accepted.',
      unknownPasskey: 'This passkey is not known here.',
      noPasskey: 'There is no passkey for this address yet.',
      noTouchId: 'Touch ID is not turned on for the app yet.',
      onlyOnMac: 'This can be done only on the Mac Sentinel runs on.',
      onlyInApp:
        'While the brain may use the browser, the terminal and approvals work only in the Sentinel desktop app.',
      promptBusy: 'The previous system prompt is still open or was refused a moment ago. Try again in a minute.',
      notConfirmed: 'The change was not confirmed in the system prompt, so nothing was saved.',
      wrongCode: 'Wrong code. Copy it from the Sentinel window.',
    },
    touchId: 'Touch ID in the Sentinel app',
    prompt: {
      add: (address, code) =>
        `Sentinel: a new passkey for the terminal (${address}).\n\nCode: ${code}\n\nAgree only if the Sentinel window shows the same code right now.`,
      remove: address => `Sentinel: removing a passkey for the terminal (${address}).`,
    },
    notice: {
      title: 'Sentinel · terminal',
      enrolled: address => `a passkey for the terminal was added: ${address}`,
      removed: address => `a passkey for the terminal was removed: ${address}`,
      opened: who => `the terminal was opened: ${who}`,
    },
  },

  approvals: {
    states: {
      preparing: 'preparing the plan',
      waiting: 'waiting for approval',
      running: 'approved, running',
      done: 'done',
      failed: 'failed',
      declined: 'declined',
      expired: 'expired without approval',
      stopped: 'stopped',
      interrupted: 'interrupted',
    },
    errors: {
      unknown: known => `There is no such action. Available: ${known}`,
      busy: name => `One request at a time: “${name}” is still running or waiting for approval.`,
      paused: 'The previous request has just been declined. The next one is possible in a minute.',
      gone: 'This request has expired or changed. Nothing was started.',
      branch: (expected, actual) =>
        `The repository is on the branch ${actual || '(none)'}, and this action works only on ${expected}.`,
      uncommitted: files => `The repository has uncommitted changes (files: ${files}).`,
      changed: 'The code, the plan or a pinned file changed after the plan was made. Nothing was started.',
      step: (command, code) => `${command}: code ${code}. The commands after it were not started.`,
      stopped: command => `Stopped at: ${command}. The commands after it were not started.`,
    },
    none: 'There has been no request since Sentinel started.',
    requested: name =>
      `Preparing “${name}”. The window with the commands and the plan is already on the screen. It runs only after the owner confirms with their key; you cannot approve it or get round it. Check the state with approval_status.`,
    note: (name, label) => `action "${name}": ${label}`,
    spoken: (name, label) => `${name}: ${label}.`,
    notice: {
      title: 'Sentinel · approval',
      waiting: (name, until) => `${name}: the plan is ready, waiting for approval until ${until}`,
      ended: (name, label) => `${name}: ${label}`,
      interrupted: name =>
        `${name}: interrupted by a restart of Sentinel. The last command may have finished, the next ones did not start.`,
    },
  },

  pullRequests: {
    errors: {
      gh: message => `gh: ${message}. Check gh auth status.`,
      noLogin: 'gh did not give a login. Sign in: gh auth login.',
      repo: known => `This repository is not in the configuration. Available: ${known}`,
      number: 'The number of a pull request is a positive whole number.',
      notListed: 'This pull request is not on the lists. Refresh the view.',
      unavailable: 'Pull requests need GitHub CLI signed in: gh auth login.',
      notFound: 'GitHub did not return this pull request.',
      noApprovals:
        'Comments, reviews and merges go only through the approval window, which needs the terminal with a key.',
      head: 'The commit you are looking at is missing. Refresh the view.',
      moved:
        'The branch of the pull request has moved since you opened it. Refresh the view and check the changes again.',
      body: 'The text has to be text.',
      empty: 'Write the text.',
      tooLong: max => `The text is too long (at most ${max} characters).`,
      hidden: 'The text has control or invisible characters. Remove them, so the approval window shows everything.',
      action: 'Unknown action.',
      kind: 'Unknown kind of review.',
      nothingToPublish: 'No finished review of this commit. Wait for the stamp or click Review.',
      reviewing: 'This commit is being reviewed already.',
      invalid: path => `The result of the review did not pass the checks (${path}). Click Review to repeat it.`,
    },
    actions: {
      comment: 'comment',
      publishReview: 'publishing the review stamps',
      approve: 'approval',
      requestChanges: 'request for changes',
      mergeWith: method => `merge (${method})`,
      name: (label, repo, number) => `PR ${repo} #${number}: ${label}`,
    },
    reviewKindTitle: (kind, repo, number) => `${kind}: PR ${repo} #${number}`,
    reviewsStarted: count => (count === 1 ? 'Started 1 review.' : `Started ${count} reviews.`),
    notice: {
      title: 'Sentinel · pull requests',
      review: (repo, number, author) => `Review requested: ${repo} #${number} (${author})`,
      ci: (repo, number) => `CI failed: ${repo} #${number}`,
    },
  },

  context: {
    sinceLast: notes => `[Sentinel: since the last message: ${notes}]`,
    images: paths =>
      `[Sentinel: attached images (look at them with the Read tool; give an agent the path in its prompt): ${paths}]`,
  },

  tasks: {
    finished: 'finished',
    stopped: 'stopped',
    failed: 'failed',
    note: (title, id, project, label) => `task "${title}" [id ${id}, ${project}] ${label}`,
    spoken: (title, label) => `task ${title} ${label}.`,
    toast: (agent, label) => `${agent ?? 'Task'} · ${label}`,
    notification: agent => `Sentinel · ${agent ?? 'task'}`,
    exitCode: code => `code ${code}`,
    unknownAgent: (agent, known) => `unknown agent: ${agent}. Available: ${known}`,
    unknownProject: (project, known) => `unknown project: ${project}. Available: ${known}`,
    interrupted: 'interrupted',
    noResult: 'the agent ended without a result (e.g. during a restart of Sentinel)',
    noPrompt: 'No prompt.',
    unknownTask: id => `no task ${id} (after)`,
    badTime: 'Give notBefore as an ISO time (local time), e.g. 2026-12-22T14:00.',
    tooMany: max => `At most ${max} tasks.`,
    emptyPlan: 'The plan has no tasks.',
    noKey: n => `Task ${n} of the plan has no key.`,
    duplicateKey: key => `The key ${key} is used twice in the plan.`,
    unknownAfter: (key, name) => `Task ${key}: after names ${name}, which is neither a key nor a task.`,
    cycle: keys => `The plan has a cycle: ${keys}. Dependencies must lead one way.`,
    cannotRetry: title => `Cannot retry “${title}”: only failed, stopped or interrupted tasks can run again.`,
    planTitle: 'Plan',
  },

  queue: {
    limitNames: { session: '5-hour window', weekly_all: 'week', weekly_scoped: 'week (model)' },
    why: (wait, title, time) => {
      switch (wait.kind) {
        case 'slot':
          return `waits for a free place (${wait.running} of ${wait.limit} working)`;
        case 'memory':
          return wait.freePercent === null ? 'waits: low memory' : `waits: low memory (${wait.freePercent}% free)`;
        case 'cpu':
          return `waits: the processor is busy (${wait.load} per core)`;
        case 'limit':
          return `waits: close to the Claude limit (${serverText.queue.limitNames[wait.limit] ?? wait.limit}: ${wait.percent}%)`;
        case 'after':
          return `waits for: ${wait.ids.map(id => `“${title(id)}”`).join(', ')}`;
        case 'time':
          return `not before ${time(wait.at)}`;
        case 'blocked':
          return `blocked: “${title(wait.by)}” did not succeed`;
      }
    },
    runningSince: time => `working since ${time}`,
    endedAt: time => `ended at ${time}`,
    summary: (done, total, failed, blocked) =>
      [`${done} of ${total} done`, failed && `${failed} failed`, blocked && `${blocked} blocked`]
        .filter(Boolean)
        .join(', '),
    planDone: 'Plan finished',
    planIssues: 'Plan stopped short',
    planSpoken: (title, summary) => `Plan ${title}: ${summary}.`,
    planNote: (title, id, summary) => `plan "${title}" [${id}] has ended: ${summary}`,
    blocked: 'Blocked in the queue',
    blockedText: (titles, cause) => `${titles} · after: ${cause}`,
    blockedNote: (titles, cause, id) =>
      `blocked in the queue: ${titles}, because "${cause}" [id ${id}] did not succeed; retry it (task_retry) or cancel (task_cancel)`,
    notification: 'Sentinel · queue',
  },

  api: {
    shown: 'Shown on the screen.',
    cleared: 'Screen cleared.',
    noProject: 'no such project',
    noTask: 'no such task',
    badReminderTime: 'Give in_minutes or a valid time in at (ISO, local time).',
    reminderSet: when => `Set for ${when}.`,
    reminderRemoved: 'Removed.',
    noReminder: 'No such reminder.',
    taskStarted: (id, project) => `Started task ${id} in ${project}.`,
    taskStopped: title => `Stopped: ${title}`,
    taskQueued: (id, project, why) => `Task ${id} in ${project} waits in the queue: ${why}.`,
    planQueued: (id, ids) => `Plan ${id} queued. Tasks (key → id): ${ids}.`,
    taskCancelled: (title, others) =>
      `Cancelled: ${title}${others ? ` and the tasks that waited for it (${others})` : ''}.`,
    prioritySet: (title, priority) => `Priority of “${title}”: ${priority}.`,
    taskRetried: title => `Retried: ${title}; it waits in the queue.`,
  },
};
