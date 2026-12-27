import type { ApprovalState, PullRequestMergeMethod, TaskStatus, TaskWait } from '@shared/protocol';

/** What the server says, shows in the work log or answers to the brain's tools. */
export const serverText = {
  /** Said at once when the brain reaches for a tool before saying anything. */
  acks: ['Sprawdzam.', 'Już patrzę.', 'Moment.', 'Robi się.', 'Zaglądam.'],
  /** Said instead of the rest of a long reply. */
  restOnScreen: 'Resztę masz na ekranie.',

  /** Work log labels of tool calls. */
  tools: {
    read: (file: string) => `czyta ${file}`,
    edit: (file: string) => `edytuje ${file}`,
    write: (file: string) => `zapisuje ${file}`,
    grep: (pattern: string) => `szuka „${pattern}”`,
    glob: (pattern: string) => `przegląda pliki ${pattern}`,
    bash: (command: string) => `uruchamia ${command}`,
    webSearch: (query: string) => `szuka w sieci: ${query}`,
    webFetch: (host: string) => `czyta stronę ${host}`,
    webFetchUnknown: 'czyta stronę',
    browser: (what: string) => `w przeglądarce: ${what}`,
    browserRefused: (what: string) => `zablokowane w przeglądarce: ${what}`,
    /** `site`: `null` when the log does not know what is open in the tab. */
    browserAt: (action: string, site: string | null) => `${action} (${site ?? 'nieznana strona'})`,
    delegate: (task: string) => `deleguje: ${task}`,
    plan: 'planuje kroki',
    hudShow: (title: string) => `pokazuje na ekranie: ${title}`,
    hudClear: 'czyści ekran',
    taskStart: (title: string) => `zleca zadanie: ${title}`,
    taskList: 'sprawdza zespół',
    taskResult: 'czyta wynik zadania',
    taskStop: 'zatrzymuje zadanie',
    taskPlan: (title: string) => `planuje w kolejce: ${title}`,
    taskQueue: 'sprawdza kolejkę',
    taskCancel: 'anuluje zadanie',
    taskReprioritize: 'zmienia priorytet zadania',
    taskRetry: 'ponawia zadanie',
    todoAdd: (text: string) => `dopisuje do listy: ${text}`,
    todoList: 'czyta listę zadań',
    todoDone: 'odhacza zadanie',
    todoRemove: 'usuwa z listy',
    reminderSet: (text: string) => `ustawia przypomnienie: ${text}`,
    reminderList: 'sprawdza przypomnienia',
    reminderCancel: 'usuwa przypomnienie',
    approvalRequest: (action: string) => `prosi o zgodę: ${action}`,
    approvalStatus: 'sprawdza prośbę o zgodę',
  },

  /** Other lines of the work log. */
  activity: {
    taskStart: (title: string) => `start: ${title}`,
    taskQueued: (title: string, why: string) => `w kolejce: ${title} (${why})`,
    planQueued: (title: string, count: number) => `plan w kolejce: ${title} (zadań: ${count})`,
    reminder: (text: string) => `przypomnienie: ${text}`,
    moduleError: (module: string, error: string) => `moduł ${module}: ${error}`,
    sessionLost: 'nie da się wznowić sesji, startuję nową',
    brainExited: (code: number, error: string) => `claude zakończył się kodem ${code}: ${error}`,
    interrupted: 'przerwano',
    skipped: (text: string) => `pominięte (bez „Sentinel”): ${text}`,
    newConversation: 'nowa rozmowa',
    imageAttached: (path: string) => `dołączone zdjęcie: ${path}`,
    imageFailed: (error: string) => `zdjęcie: ${error}`,
    remoteConnection: (who: string) => `połączenie z zewnątrz: ${who}`,
    recognitionFailed: (error: string) => `rozpoznawanie mowy: ${error}`,
    speechMissing: (error: string) => `serwis mowy nie wystartował (${error}); zainstaluj .venv według README`,
    language: (name: string) => `język: ${name}`,
    pushOn: 'powiadomienia na telefonie włączone',
    pushOff: 'powiadomienia na telefonie wyłączone',
  },

  /** Self-healing: the speech service and the brain restarted with growing pauses, the server by its supervisor. */
  health: {
    notification: 'Sentinel · samonaprawa',
    speech: 'usługa mowy',
    brain: 'mózg',
    exited: (code: number | null) => (code === null ? 'proces zatrzymany sygnałem' : `kod wyjścia ${code}`),
    notAnswering: 'nie odpowiada',
    restarting: (part: string, reason: string, attempt: number, max: number, seconds: number) =>
      `${part}: ${reason}; restart za ${seconds} s (próba ${attempt} z ${max})`,
    gaveUp: (part: string, attempts: number) => `${part} nie wstaje po ${attempts} próbach; szczegóły: sentinel logs`,
    recovered: (part: string, attempts: number) => `${part} znów działa (prób: ${attempts})`,
    serverRecovered: (reason: string, attempt: number) =>
      `Sentinel wstał ponownie po awarii (${reason}, próba ${attempt})`,
  },

  /** Downloading a Piper voice that is not on the disk yet. */
  voiceModel: {
    title: 'Głos',
    downloading: (voice: string) =>
      `Pobieram głos ${voice} (około 60 MB). Do tego czasu odpowiedzi są tylko na ekranie.`,
    ready: (voice: string) => `Głos ${voice} jest gotowy.`,
    failed: (voice: string, command: string) => `Nie udało się pobrać głosu ${voice}. Spróbuj w terminalu: ${command}`,
  },

  image: { title: 'Zdjęcie dołączone', text: 'Powiedz albo napisz, co z nim zrobić.' },

  reminder: {
    title: 'Przypomnienie',
    spoken: (text: string) => `Przypomnienie: ${text}`,
    notification: 'Sentinel · przypomnienie',
  },

  /** The morning briefing the server puts together on its own; the phone gets only the names of the sections. */
  briefing: {
    title: 'Poranny briefing',
    late: 'później niż zwykle, Mac spał',
    spoken: (sections: string) => `Dzień dobry. Poranny briefing jest na ekranie: ${sections}.`,
    spokenEmpty: 'Dzień dobry. Poranny briefing jest na ekranie, nic pilnego.',
    notice: (sections: string) => `Gotowy: ${sections}. Szczegóły w Sentinelu.`,
    noticeEmpty: 'Nic pilnego. Szczegóły w Sentinelu.',
    empty: 'Nic pilnego na dziś.',
    more: (count: number) => `i ${count} więcej`,
    activity: (sections: string) => `poranny briefing: ${sections || 'nic pilnego'}`,
    failed: (source: string, error: string) => `briefing, sekcja ${source}: ${error}`,
    timeout: 'nie odpowiedziała na czas',
    tasks: 'Zadania na dziś',
    overdue: (text: string, due: string) => `${text} (termin ${due})`,
    reminders: 'Przypomnienia',
    pullRequests: 'Pull requesty',
    toReview: (pr: string) => `do Twojego review: ${pr}`,
    waiting: (pr: string) => `czeka na review: ${pr}`,
    ciFailing: 'CI nie przechodzi',
    agents: 'Agenci w nocy',
    agent: (who: string, title: string, label: string) => `${who}: ${title} (${label})`,
  },

  /** Phone notifications; they show on a locked screen. */
  push: {
    details: 'Szczegóły w Sentinelu.',
    enabled: { title: 'Powiadomienia włączone', text: 'Tu dam znać o zadaniach, przypomnieniach i alertach.' },
  },

  terminal: {
    errors: {
      address: 'Klucze dostępu nie działają pod adresem 127.0.0.1. Otwórz Sentinela pod adresem localhost.',
      tooLate: 'Ta próba wygasła. Zacznij jeszcze raz.',
      refused: 'Klucz dostępu nie został przyjęty.',
      unknownPasskey: 'Nie znam tego klucza dostępu.',
      noPasskey: 'Nie ma jeszcze klucza dostępu dla tego adresu.',
      noTouchId: 'Touch ID nie jest jeszcze włączone dla aplikacji.',
      onlyOnMac: 'To można zrobić tylko na Macu, na którym działa Sentinel.',
      onlyInApp: 'Gdy mózg może używać przeglądarki, terminal i zgody działają tylko w aplikacji Sentinel na Macu.',
      promptBusy: 'Poprzednie okno systemu jeszcze czeka albo zostało przed chwilą odrzucone. Spróbuj za minutę.',
      notConfirmed: 'Zmiana nie została potwierdzona w oknie systemu, więc nic nie zapisałem.',
      wrongCode: 'Zły kod. Przepisz go z okna Sentinela.',
    },
    /** The key of the desktop app, in the system prompt and in notifications. */
    touchId: 'Touch ID w aplikacji Sentinel',
    /** The text of the system prompt for the administrator's password. */
    prompt: {
      add: (address: string, code: string) =>
        `Sentinel: nowy klucz dostępu do terminala (${address}).\n\nKod: ${code}\n\nZgódź się tylko wtedy, gdy ten sam kod widzisz teraz w oknie Sentinela.`,
      remove: (address: string) => `Sentinel: usunięcie klucza dostępu do terminala (${address}).`,
    },
    /** Also shown on the phone's locked screen. */
    notice: {
      title: 'Sentinel · terminal',
      enrolled: (address: string) => `dodany klucz dostępu do terminala: ${address}`,
      removed: (address: string) => `usunięty klucz dostępu do terminala: ${address}`,
      opened: (who: string) => `otwarty terminal: ${who}`,
    },
  },

  /** Actions from the configuration that run only after the owner's consent. */
  approvals: {
    states: {
      preparing: 'przygotowanie planu',
      waiting: 'czeka na zgodę',
      running: 'zatwierdzone, w toku',
      done: 'wykonane',
      failed: 'nieudane',
      declined: 'odrzucone',
      expired: 'wygasło bez zgody',
      stopped: 'zatrzymane',
      interrupted: 'przerwane',
    } as Record<ApprovalState, string>,
    errors: {
      unknown: (known: string) => `Nie ma takiej akcji. Dostępne: ${known}`,
      busy: (name: string) => `Jedna prośba naraz: „${name}” jeszcze trwa albo czeka na zgodę.`,
      paused: 'Poprzednia prośba została przed chwilą odrzucona. Następna będzie możliwa za minutę.',
      gone: 'Ta prośba już wygasła albo się zmieniła. Nic nie zostało uruchomione.',
      branch: (expected: string, actual: string) =>
        `Repozytorium jest na gałęzi ${actual || '(brak)'}, a ta akcja działa tylko na ${expected}.`,
      uncommitted: (files: number) => `W repozytorium są niezacommitowane zmiany (pliki: ${files}).`,
      changed: 'Kod, plan albo przypięty plik zmienił się po przygotowaniu planu. Nic nie zostało uruchomione.',
      step: (command: string, code: number) => `${command}: kod ${code}. Dalsze komendy nie zostały uruchomione.`,
      stopped: (command: string) => `Zatrzymane przy: ${command}. Dalsze komendy nie zostały uruchomione.`,
    },
    none: 'Od startu Sentinela nie było żadnej prośby.',
    requested: (name: string) =>
      `Przygotowuję „${name}”. Okienko z komendami i planem jest już na ekranie. Wykonanie zacznie się dopiero po potwierdzeniu kluczem przez właściciela; Ty nie możesz tego zatwierdzić ani obejść. Stan sprawdzisz przez approval_status.`,
    note: (name: string, label: string) => `akcja "${name}": ${label}`,
    spoken: (name: string, label: string) => `${name}: ${label}.`,
    /** Also shown on the phone's locked screen. */
    notice: {
      title: 'Sentinel · zgoda',
      waiting: (name: string, until: string) => `${name}: plan gotowy, czeka na zgodę do ${until}`,
      ended: (name: string, label: string) => `${name}: ${label}`,
      interrupted: (name: string) =>
        `${name}: przerwane restartem Sentinela. Ostatnia komenda mogła dobiec końca, następne nie ruszyły.`,
    },
  },

  /** Lines added to the user's message for the brain. */
  pullRequests: {
    errors: {
      gh: (message: string) => `gh: ${message}. Sprawdź gh auth status.`,
      noLogin: 'gh nie podał loginu. Zaloguj się: gh auth login.',
      repo: (known: string) => `Tego repozytorium nie ma w konfiguracji. Dostępne: ${known}`,
      number: 'Numer pull requesta musi być dodatnią liczbą całkowitą.',
      notListed: 'Tego pull requesta nie ma na listach. Odśwież widok.',
      unavailable: 'Pull requesty wymagają zalogowanego GitHub CLI: gh auth login.',
      notFound: 'GitHub nie zwrócił tego pull requesta.',
      noApprovals:
        'Komentarze, recenzje i scalanie idą tylko przez okienko zgód, a ono wymaga włączonego terminala z kluczem.',
      head: 'Brak commita, który oglądasz. Odśwież widok.',
      moved: 'Gałąź pull requesta przesunęła się, odkąd go otworzyłeś. Odśwież widok i sprawdź zmiany jeszcze raz.',
      body: 'Treść musi być tekstem.',
      empty: 'Napisz treść.',
      tooLong: (max: number) => `Treść jest za długa (najwięcej ${max} znaków).`,
      hidden: 'Treść ma znaki sterujące albo niewidoczne. Usuń je, żeby w okienku zgody było widać wszystko.',
      action: 'Nieznana akcja.',
      kind: 'Nieznany rodzaj recenzji.',
      nothingToPublish: 'Brak gotowej recenzji tego commita. Poczekaj na stempel albo kliknij „Przejrzyj”.',
      reviewing: 'Recenzja tego commita już trwa.',
      invalid: (path: string) =>
        `Wynik recenzji nie przeszedł kontroli (${path}). Kliknij „Przejrzyj”, żeby powtórzyć.`,
    },
    actions: {
      comment: 'komentarz',
      publishReview: 'publikacja stempli recenzji',
      approve: 'zatwierdzenie',
      requestChanges: 'prośba o zmiany',
      mergeWith: (method: PullRequestMergeMethod) => `scalenie (${method})`,
      name: (label: string, repo: string, number: number) => `PR ${repo} #${number}: ${label}`,
    },
    reviewKindTitle: (kind: string, repo: string, number: number) => `${kind}: PR ${repo} #${number}`,
    reviewsStarted: (count: number) => (count === 1 ? 'Zlecona 1 recenzja.' : `Zlecone recenzje: ${count}.`),
    notice: {
      title: 'Sentinel · pull requesty',
      review: (repo: string, number: number, author: string) => `Prośba o review: ${repo} #${number} (${author})`,
      ci: (repo: string, number: number) => `CI nie przeszło: ${repo} #${number}`,
    },
  },

  context: {
    sinceLast: (notes: string) => `[Sentinel: od ostatniej wiadomości: ${notes}]`,
    images: (paths: string) =>
      `[Sentinel: załączone obrazy (obejrzyj narzędziem Read; agentowi podaj ścieżkę w poleceniu): ${paths}]`,
  },

  tasks: {
    finished: 'skończone',
    stopped: 'zatrzymane',
    failed: 'zakończone błędem',
    note: (title: string, id: string, project: string, label: string) =>
      `zadanie "${title}" [id ${id}, ${project}] ${label}`,
    spoken: (title: string, label: string) => `zadanie ${title} ${label}.`,
    toast: (agent: string | null, label: string) => `${agent ?? 'Zadanie'} · ${label}`,
    notification: (agent: string | null) => `Sentinel · ${agent ?? 'zadanie'}`,
    exitCode: (code: number) => `kod ${code}`,
    unknownAgent: (agent: string, known: string) => `nieznany agent: ${agent}. Dostępni: ${known}`,
    unknownProject: (project: string | undefined, known: string) => `nieznany projekt: ${project}. Dostępne: ${known}`,
    interrupted: 'przerwane',
    noResult: 'agent skończył pracę bez wyniku (np. podczas restartu Sentinela)',
    noPrompt: 'Brak polecenia (prompt).',
    unknownTask: (id: string) => `nie ma zadania ${id} (after)`,
    badTime: 'Podaj notBefore jako czas ISO (czas lokalny), np. 2026-12-22T14:00.',
    tooMany: (max: number) => `Najwyżej ${max} zadań.`,
    emptyPlan: 'Plan nie ma żadnych zadań.',
    noKey: (n: number) => `Zadanie nr ${n} w planie nie ma klucza (key).`,
    duplicateKey: (key: string) => `Klucz ${key} powtarza się w planie.`,
    unknownAfter: (key: string, name: string) =>
      `Zadanie ${key}: w after jest ${name}, a nie ma takiego klucza ani zadania.`,
    cycle: (keys: string) => `Plan ma cykl: ${keys}. Zależności muszą prowadzić w jedną stronę.`,
    cannotRetry: (title: string) =>
      `Nie da się powtórzyć „${title}”: powtarzam tylko zadania zakończone błędem, zatrzymane albo przerwane.`,
    planTitle: 'Plan',
  },

  /** The queue of tasks: why one waits, and what the owner hears when a plan ends or something is blocked. */
  queue: {
    limitNames: { session: 'okno 5 h', weekly_all: 'tydzień', weekly_scoped: 'tydzień (model)' } as Record<
      string,
      string
    >,
    why: (wait: TaskWait, title: (id: string) => string, time: (ms: number) => string): string => {
      switch (wait.kind) {
        case 'slot':
          return `czeka na wolne miejsce (pracuje ${wait.running} z ${wait.limit})`;
        case 'memory':
          return wait.freePercent === null ? 'czeka: mało pamięci' : `czeka: mało pamięci (wolne ${wait.freePercent}%)`;
        case 'cpu':
          return `czeka: procesor mocno obciążony (${wait.load} na rdzeń)`;
        case 'limit':
          return `czeka: blisko limitu Claude (${serverText.queue.limitNames[wait.limit] ?? wait.limit}: ${wait.percent}%)`;
        case 'after':
          return `czeka na: ${wait.ids.map(id => `„${title(id)}”`).join(', ')}`;
        case 'time':
          return `nie wcześniej niż ${time(wait.at)}`;
        case 'blocked':
          return `zablokowane: „${title(wait.by)}” nie skończyło się sukcesem`;
      }
    },
    runningSince: (time: string) => `pracuje od ${time}`,
    endedAt: (time: string) => `koniec o ${time}`,
    summary: (done: number, total: number, failed: number, blocked: number) =>
      [`gotowe ${done} z ${total}`, failed && `błędy: ${failed}`, blocked && `zablokowane: ${blocked}`]
        .filter(Boolean)
        .join(', '),
    planDone: 'Plan skończony',
    planIssues: 'Plan stanął',
    planSpoken: (title: string, summary: string) => `Plan ${title}: ${summary}.`,
    planNote: (title: string, id: string, summary: string) => `plan "${title}" [${id}] się skończył: ${summary}`,
    blocked: 'Zablokowane w kolejce',
    blockedText: (titles: string, cause: string) => `${titles} · po: ${cause}`,
    blockedNote: (titles: string, cause: string, id: string) =>
      `w kolejce zablokowane: ${titles}, bo "${cause}" [id ${id}] nie skończyło się sukcesem; ponów je (task_retry) albo anuluj (task_cancel)`,
    notification: 'Sentinel · kolejka',
  },

  /** Answers of the HTTP API, which the brain reads as tool results. */
  api: {
    shown: 'Pokazane na ekranie.',
    cleared: 'Ekran wyczyszczony.',
    noProject: 'nie ma takiego projektu',
    noTask: 'nie ma takiego zadania',
    badReminderTime: 'Podaj in_minutes albo poprawny czas at (ISO, czas lokalny).',
    reminderSet: (when: string) => `Ustawione na ${when}.`,
    reminderRemoved: 'Usunięte.',
    noReminder: 'Nie ma takiego przypomnienia.',
    taskStarted: (id: string, project: string) => `Uruchomione zadanie ${id} w ${project}.`,
    taskStopped: (title: string) => `Zatrzymane: ${title}`,
    taskQueued: (id: string, project: string, why: string) => `Zadanie ${id} w ${project} czeka w kolejce: ${why}.`,
    planQueued: (id: string, ids: string) => `Plan ${id} w kolejce. Zadania (klucz → id): ${ids}.`,
    taskCancelled: (title: string, others: number) =>
      `Anulowane: ${title}${others ? ` i zadania, które na nie czekały (${others})` : ''}.`,
    prioritySet: (title: string, priority: number) => `Priorytet „${title}”: ${priority}.`,
    taskRetried: (title: string) => `Ponowione: ${title}; czeka w kolejce.`,
  },
};

/** Task states as workers.json kept them before the codes became English; read once at startup. */
export const savedTaskStatus: Record<string, TaskStatus> = {
  'w kolejce': 'queued',
  gotowe: 'done',
  błąd: 'failed',
  zatrzymane: 'stopped',
  przerwane: 'interrupted',
};
