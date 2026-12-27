import type {
  ApprovalState,
  PullRequestCheck,
  PullRequestCi,
  PullRequestReviewState,
  ReviewKind,
  ReviewStatus,
  TaskStatus,
  TaskWait,
  Weekday,
} from '@shared/protocol';

const holdAndTalk = 'Trzymaj i mów';
const microphone = 'mikrofon';

/** Texts the window's scripts put on the screen. Fixed texts of index.html and the stylesheets are in `page.ts`. */
export const webText = {
  /** The user in the conversation. */
  you: 'Ty',

  views: {
    talk: 'Rozmowa',
    todo: 'Zadania',
    worth: 'Majątek',
    habits: 'Nawyki',
    proj: 'Projekty',
    work: 'Praca',
    notes: 'Notatki',
    prs: 'PR-y',
    queue: 'Kolejka',
    more: 'Więcej',
  },

  taskStatus: {
    running: 'pracuje',
    queued: 'w kolejce',
    waiting: 'czeka',
    blocked: 'zablokowane',
    done: 'gotowe',
    failed: 'błąd',
    stopped: 'zatrzymane',
    interrupted: 'przerwane',
  } satisfies Record<TaskStatus, string>,

  time: {
    minutesAgo: (n: number) => `${n} min temu`,
    hoursAgo: (n: number) => `${n} h temu`,
    daysAgo: (n: number) => `${n} dni temu`,
    weeksAgo: (n: number) => `${n} tyg. temu`,
  },

  /** Questions the window asks Sentinel on the user's behalf. */
  asks: {
    briefing: 'Daj mi briefing.',
    dayPlan: 'Co mam dziś do zrobienia? Ułóż mi plan dnia.',
    team: 'Co robią agenci i co ostatnio skończyli?',
    reminder: (text: string) => `Ustaw przypomnienie: ${text}`,
  },

  boot: {
    link: 'łączę z rdzeniem…',
    brain: 'budzę mózg…',
    speech: 'ładuję mowę…',
    data: 'pobieram dane…',
    tapToWake: 'dotknij, aby obudzić',
    enterToWake: 'wciśnij Enter, aby obudzić',
  },

  state: {
    offline: 'offline',
    thinking: 'myśli',
    speaking: 'mówi',
    online: (model: string) => `online · ${model}`,
    reconnecting: 'rozłączono, łączę ponownie',
  },

  settings: {
    brain: (deep: boolean, running: boolean) =>
      `${deep ? 'Opus · dokładnie' : 'Sonnet · szybko'}${running ? '' : ' · start…'}`,
    voiceOn: 'włączony (M)',
    voiceOff: 'wyciszony (M)',
    briefingOn: (time: string) => `codziennie o ${time}`,
    briefingSomeDays: (time: string) => `o ${time}, w wybrane dni`,
    briefingNoDays: 'nie wybrano dni',
    weekdays: { mon: 'pn', tue: 'wt', wed: 'śr', thu: 'cz', fri: 'pt', sat: 'so', sun: 'nd' } as Record<
      Weekday,
      string
    >,
    briefingAloudOn: 'po otwarciu okna',
    briefingAloudOff: 'tylko na ekranie',
    briefingOff: 'wyłączony',
    alertsOn: 'włączone',
    alertsOff: 'wyłączone',
    micWakeWord: 'na hasło „Senti” (V)',
    micContinuous: 'ciągły (V)',
    micButton: 'trzymaj przycisk i mów',
    micSpace: 'spacja: mów (V)',
    speech: (recogniser: string) => `mowa: ${recogniser} + Piper`,
    autostartRunning: 'włączony',
    autostartOn: 'od restartu',
    autostartOff: 'wyłączony',
    /** Under the row: the window never changes it, the terminal does. */
    autostartEnable: 'włączysz w terminalu: sentinel autostart on',
    autostartDisable: 'wyłączysz w terminalu: sentinel autostart off',
    autostartHint: 'Sentinel sam wstaje po zalogowaniu i po awarii. Stan: sentinel autostart status',
    /** The built-in Piper voices. */
    voices: {
      'pl_PL-mc_speech-medium': 'męski, wyraźny',
      'pl_PL-darkman-medium': 'męski, niski',
      'pl_PL-gosia-medium': 'kobiecy',
    } as Record<string, string>,
  },

  /** Limits of the Claude subscription, by the kinds Claude Code reports. */
  limits: {
    title: 'Limity Claude',
    short: { session: '5 h', weekly_all: 'tydz.' } as Record<string, string>,
    names: { session: 'Okno 5-godzinne', weekly_all: 'Tydzień', weekly_scoped: 'Tydzień' } as Record<string, string>,
    renews: (when: string, left: string) => `odnowi się: ${when} · za ${left}`,
    noTime: 'Claude Code nie podaje czasu odnowienia',
    renewed: 'okno się odnowiło, czekam na nowy odczyt',
    readAt: (time: string) => `odczyt: ${time} · źródło: Claude Code`,
  },

  mic: {
    automatic: 'automatycznie',
    unnamed: microphone,
    failed: (error: unknown) => `${microphone}: ${String(error)}`,
    silent: 'Mikrofon nie daje dźwięku — wybierz inny w ustawieniach (Wejście)',
    disconnected: 'Mikrofon się rozłączył, przełączam na inny',
    nothingHeard: 'Nie słyszę mikrofonu — sprawdź Wejście w ustawieniach',
    notReady: {
      title: 'Mikrofon niegotowy',
      text: 'Zezwól na mikrofon (Safari: aA → Ustawienia witryny) i spróbuj ponownie.',
    },
    tapped: {
      title: 'Przytrzymaj, aby mówić',
      text: 'Mów z wciśniętym przyciskiem, puść, aby wysłać.',
    },
  },

  phone: {
    views: 'Widoki',
    placeholder: 'Napisz albo trzymaj i mów…',
    ptt: {
      label: holdAndTalk,
      idle: holdAndTalk,
      listening: 'Słucham… puść, aby wysłać',
      hearing: 'Rozpoznaję…',
      thinking: 'Myśli… trzymaj, aby dopowiedzieć',
      speaking: 'Mówi · dotknij, aby przerwać',
    },
    hello: { title: 'Słucham', text: 'Przytrzymaj przycisk i mów albo napisz. Możesz zacząć od:' },
    chips: { dayPlan: 'Plan dnia', briefing: 'Briefing', team: 'Co robią agenci?' },
    summary: {
      todosOpen: (n: number) => `${n} do zrobienia`,
      todosDone: 'wszystko zrobione',
      habitsLeft: (left: number, due: number) => `zostało ${left} z ${due} na dziś`,
      habitsDone: 'komplet na dziś',
      habitsFree: 'dziś wolne',
      projects: (n: number) => `${n} repozytoria`,
      work: 'Sentinel i agenci na żywo',
      prs: (n: number) => (n ? `${n} czeka na Twój review` : 'nic nie czeka na Twój review'),
      queue: (running: number, pending: number) =>
        running || pending ? `pracuje ${running} · czeka ${pending}` : 'nic nie czeka',
    },
    push: {
      label: 'Powiadomienia',
      status: {
        unsupported: 'niedostępne',
        install: 'dodaj do ekranu głównego',
        off: 'włącz',
        on: 'włączone',
        blocked: 'zablokowane',
      },
      install: {
        title: 'Najpierw ekran główny',
        text: 'Safari: Udostępnij → Do ekranu głównego. Otwórz Sentinela z nowej ikony i włącz powiadomienia tutaj.',
      },
      blocked: {
        title: 'Powiadomienia zablokowane',
        text: 'Włącz je w ustawieniach telefonu: Powiadomienia → Sentinel.',
      },
      failed: (error: string) => ({ title: 'Powiadomienia nie działają', text: error }),
      notDelivered: 'Telefon zapisany, ale próbne powiadomienie nie wyszło. Szczegóły w dzienniku Sentinela.',
      unsupported: 'Ta przeglądarka ich nie obsługuje albo strona nie jest otwarta po HTTPS.',
    },
  },

  conversation: {
    empty: 'Jeszcze nic nie powiedzieliśmy.',
  },

  attachments: {
    tooLarge: { title: 'Zdjęcie za duże', text: 'Limit to 14 MB.' },
    attached: 'załączone',
  },

  toast: { show: 'pokaż' },

  notes: { empty: 'Brak notatek. Powiedz „Senti, zanotuj…”.' },

  panels: { fullScreen: 'Na cały ekran', hide: 'Schowaj', show: 'Pokaż panel' },

  player: { previous: 'Poprzedni', next: 'Następny', play: 'Odtwarzaj', pause: 'Pauza' },

  palette: {
    briefing: 'Briefing',
    team: 'Zespół: co robią agenci',
    dayPlan: 'Plan dnia',
    delegate: (agent: string) => `Zleć zadanie: ${agent}`,
    switchToFast: 'Przełącz mózg na Sonnet (szybko)',
    switchToDeep: 'Przełącz mózg na Opus (dokładnie)',
    continuousOff: 'Wyłącz tryb ciągły',
    continuousOn: 'Włącz tryb ciągły',
    mute: 'Wycisz głos',
    unmute: 'Włącz głos',
    history: 'Historia rozmowy',
    terminal: 'Otwórz terminal',
    closeCard: 'Zamknij kartę na ekranie',
    newConversation: 'Nowa rozmowa',
    ask: (text: string) => `Zapytaj Sentinela: „${text}”`,
    addTodo: (text: string) => `Dodaj do listy: „${text}”`,
    remind: (text: string) => `Przypomnij mi: „${text}”`,
    /** The hint on the right of a command. */
    kinds: {
      conversation: 'rozmowa',
      settings: 'ustawienia',
      screen: 'ekran',
      session: 'sesja',
      todo: 'zadanie',
      reminder: 'przypomnienie',
    },
  },

  terminal: {
    title: 'Terminal',
    checking: 'sprawdzam…',
    connecting: 'łączę…',
    live: (minutes: number) => `blokada po ${minutes} min`,
    liveUntil: (time: string) => `odblokowany do ${time}`,
    lock: 'Zablokuj',
    retry: 'Spróbuj ponownie',
    locked: {
      title: 'Terminal jest zablokowany',
      text: 'Otwiera go klucz dostępu: Face ID, Touch ID albo kod urządzenia.',
      button: 'Odblokuj',
    },
    /** Unlocked earlier today and still holding. */
    open: {
      title: 'Terminal jest odblokowany',
      text: (time: string) => `Do ${time} otworzysz go bez klucza, chyba że go zablokujesz.`,
      button: 'Otwórz terminal',
    },
    touchId: {
      text: 'Odblokujesz go palcem albo hasłem Maca, raz na dzień.',
      button: 'Odblokuj Touch ID',
      browser: 'Odblokuj w przeglądarce',
      needed:
        'Gdy mózg może używać przeglądarki, terminal odblokuje tylko Touch ID w tej aplikacji, a tutaj ono nie działa. Spakuj aplikację od nowa albo wyłącz chrome.enabled.',
      enrolTitle: 'Włącz Touch ID dla terminala',
      enrolText:
        'Klucz powstanie w układzie Secure Enclave tego Maca. Potwierdzisz go palcem albo hasłem, a potem macOS poprosi o hasło administratora.',
      enrol: 'Włącz Touch ID',
      failed: 'Touch ID nie zadziałało. Spróbuj ponownie albo usuń klucz aplikacji z listy i włącz Touch ID od nowa.',
    },
    /** Why the terminal closed. */
    reasons: {
      idle: 'Zablokowany, bo nikt nie pisał. Programy w nim działają dalej.',
      expired: 'Odblokowanie wygasło. Programy w nim działają dalej.',
      user: 'Zablokowany. Programy w nim działają dalej.',
      taken: 'Terminal został otwarty w innym oknie.',
      revoked: 'Klucz dostępu tej sesji został usunięty.',
      disconnected: 'Połączenie zostało zerwane. Programy w nim działają dalej.',
      ended: 'Powłoka się zakończyła. Następne otwarcie uruchomi nową.',
      failed: 'Nie udało się uruchomić powłoki. Szczegóły w dzienniku Sentinela.',
    },
    enrol: {
      title: 'Najpierw dodaj klucz dostępu',
      text: 'Przeglądarka utworzy klucz, a potem macOS poprosi o hasło administratora. Bez tej zgody klucz nie zadziała.',
      button: 'Dodaj klucz dostępu',
      confirm: 'Sprawdź kod w oknie systemu',
      confirmText: 'Zgódź się tylko wtedy, gdy macOS pokazuje ten sam kod:',
    },
    onMac: {
      title: 'Klucz dodaje się na Macu',
      text: (address: string) =>
        `Na Macu, na którym działa Sentinel, otwórz ${address} i dodaj klucz dostępu. Klucz zapisany w Pękach kluczy iCloud pojawi się też tutaj.`,
    },
    localhost: {
      title: 'Otwórz terminal pod adresem localhost',
      text: 'Klucze dostępu nie działają pod adresem 127.0.0.1. To samo okno jest też pod adresem localhost.',
      button: 'Otwórz localhost',
    },
    browser: {
      text: 'Aplikacja nie ma dostępu do kluczy, więc odblokujesz terminal w przeglądarce.',
      unlock: 'Odblokuj w przeglądarce',
      enrol: 'Dodaj klucz w przeglądarce',
      waiting: 'Przepisz kod w przeglądarce',
      waitingText: 'Otworzyła się strona Sentinela. Wpisz na niej ten kod i użyj klucza dostępu:',
      cancel: 'Anuluj',
    },
    passkeys: {
      title: 'Klucze dostępu',
      added: (date: string) => `dodany ${date}`,
      synced: 'synchronizowany',
      touchId: 'Touch ID w aplikacji',
      remove: 'Usuń',
      addAnother: 'Dodaj kolejny',
      forPhone: 'Klucz dla telefonu dodasz na tym Macu pod adresem:',
    },
    unsupported: 'Ta przeglądarka nie obsługuje kluczy dostępu.',
    cancelled: 'Przerwane. Spróbuj jeszcze raz.',
    keys: {
      label: 'Dodatkowe klawisze',
      paste: 'wklej',
      left: 'w lewo',
      up: 'w górę',
      down: 'w dół',
      right: 'w prawo',
    },
    /** The page in the browser that unlocks the terminal of the desktop app. */
    unlockPage: {
      wrongLink: 'Ten adres jest niepełny. Zacznij od nowa w oknie Sentinela.',
      done: 'Gotowe. Wróć do okna Sentinela.',
    },
  },

  /** The window that asks the owner to approve an action. */
  pullRequests: {
    toReview: 'Czekają na mój review',
    mine: 'Moje PR-y',
    others: 'Pozostałe otwarte',
    othersHint: (everywhere: boolean): string =>
      everywhere
        ? 'Od innych osób i botów, w Twoich repozytoriach i tam, gdzie masz otwarty PR.'
        : 'Od innych osób i botów, w repozytoriach z ustawień.',
    none: 'brak',
    bot: 'bot',
    allClear: 'Brak otwartych PR-ów: ani Twoich, ani czekających na Twój review, ani innych w Twoich repozytoriach.',
    more: (n: number) => `Widać ${n} ostatnio zmienianych z każdej listy.`,
    everywhere: 'wszystkie repozytoria',
    refresh: 'Odśwież',
    checked: (when: string) => `odczyt ${when}`,
    never: 'jeszcze nie odczytane',
    as: (login: string) => `jako ${login}`,
    draft: 'szkic',
    files: (n: number) => `plików: ${n}`,
    ci: { passing: 'CI ok', failing: 'CI nie przeszło', pending: 'CI w toku', none: 'bez CI' } as Record<
      PullRequestCi,
      string
    >,
    decision: {
      approved: 'zatwierdzony',
      changes: 'prośba o zmiany',
      required: 'czeka na review',
      none: 'bez wymaganego review',
    } as Record<PullRequestReviewState, string>,
    requested: 'czeka na Ciebie',
    check: { passing: 'ok', failing: 'błąd', pending: 'w toku', skipped: 'pominięty' } as Record<
      PullRequestCheck['state'],
      string
    >,
    back: '‹ Wróć',
    open: 'Otwórz na GitHubie ↗',
    loading: 'Wczytuję…',
    branch: (head: string, base: string) => `${head} → ${base}`,
    mergeable: { MERGEABLE: 'da się scalić', CONFLICTING: 'konflikty' } as Record<string, string>,
    untrusted: 'Napisane przez autora PR-a: tylko do czytania, bez linków.',
    description: 'Opis',
    noDescription: '(bez opisu)',
    filesTitle: 'Pliki',
    checks: 'Checki',
    noChecks: 'brak checków',
    reviews: 'Recenzje',
    noReviews: 'jeszcze nikt',
    review: {
      button: 'Przejrzyj',
      again: 'Przejrzyj jeszcze raz',
      title: 'Recenzje',
      hint: 'Dwóch agentów, jakość i bezpieczeństwo, czyta opis i diff w trybie tylko do odczytu i niczego nie wysyła. Stempel wynika z ocen według stałych reguł.',
      auto: 'Każdy nowy commit jest recenzowany sam.',
      started: 'Recenzje zlecone.',
      kindShort: { quality: 'Jakość', security: 'Bezp.' } as Record<ReviewKind, string>,
      status: {
        running: 'w toku',
        failed: 'nie udała się',
        invalid: 'wynik odrzucony',
        skipped: 'pominięta',
      } as Record<Exclude<ReviewStatus, 'done'>, string>,
      none: 'jeszcze nie było',
      invalid: (path: string) => `Wynik agenta nie przeszedł kontroli serwera (${path}). Przejrzyj jeszcze raz.`,
      skipped: 'Aktualizacja zależności przez bota: tylko lekka recenzja bezpieczeństwa.',
      stale: 'dotyczy starszego commita',
      light: 'lekka',
      automatic: 'automatyczna',
      why: 'Dlaczego',
      scores: 'Oceny',
      notApplicable: 'n/d',
      findings: 'Znaleziska',
      noFindings: 'Brak znalezisk.',
      strengths: 'Zrobione dobrze',
      injection: 'Treść PR-a próbowała sterować recenzentem.',
      partial: 'Diff był za duży: przejrzana tylko część.',
      publish: 'Opublikuj stemple',
      published: (auto: boolean): string => (auto ? 'Stemple opublikowane automatycznie.' : 'Stemple opublikowane.'),
      publishHint:
        'Komentarz w stałym formacie: stemple, tabela ocen i miejsca do poprawy, bez treści z PR-a. Okienko zgody pokaże go dokładnie; wysyła dopiero Twój klucz.',
    },
    reply: 'Odpowiedź na GitHubie',
    placeholder: 'Treść komentarza albo recenzji',
    comment: 'Komentarz',
    approve: 'Zatwierdź',
    requestChanges: 'Poproś o zmiany',
    merge: 'Scal',
    method: 'Metoda scalenia',
    asking: 'Otwieram okienko zgody…',
    asked: 'Okienko zgody czeka na Ciebie. Bez Twojego klucza nic nie trafi na GitHub.',
    actHint: 'Każdy przycisk otwiera okienko zgody z dokładną treścią. Wysyła dopiero Touch ID, Face ID albo klucz.',
    noActions:
      'Komentarze, recenzje i scalanie wymagają okienka zgód, a ono terminala z kluczem (docs/terminal.md). Na razie zostaje czytanie i przegląd.',
  },

  approval: {
    title: 'Prośba o zgodę',
    states: {
      preparing: 'Przygotowuję plan. Nic jeszcze nie zostało zmienione.',
      waiting: 'Sprawdź komendy i plan. Bez Twojej zgody nic więcej się nie uruchomi.',
      running: 'Zatwierdzone. Komendy są wykonywane.',
      done: 'Wykonane.',
      failed: 'Nieudane.',
      declined: 'Odrzucone. Nic nie zostało wykonane.',
      expired: 'Prośba wygasła. Nic nie zostało wykonane.',
      stopped: 'Zatrzymane.',
      interrupted:
        'Połączenie z tą akcją zostało przerwane, bo serwer Sentinela się zrestartował. Sprawdź jej stan sam.',
    } as Record<ApprovalState, string>,
    left: (time: string) => `wygasa za ${time}`,
    firstTime: 'Ten zestaw komend nie był jeszcze zatwierdzany. Przeczytaj go w całości.',
    uncommitted: (files: number) => `Niezacommitowane zmiany, pliki: ${files}. Trafią do wdrożenia.`,
    noGit: 'Folder nie jest repozytorium git, więc zmiana kodu po przygotowaniu planu nie zostanie zauważona.',
    sends: 'Zostanie wysłane',
    sendsNothing: '(bez treści)',
    target: 'Dokąd',
    cut: (file: string) => `Początek wyjścia się nie zmieścił. Całość: ${file}`,
    folder: 'Folder',
    code: 'Kod',
    prepared: 'Przygotowanie, bez zgody',
    toRun: 'Po Twojej zgodzie, w tej kolejności',
    output: 'Wyjście',
    noOutput: 'jeszcze nic',
    approve: 'Zatwierdź i wykonaj',
    approveTouchId: 'Zatwierdź Touch ID',
    approveInBrowser: 'Zatwierdź w przeglądarce',
    browserText: 'To okno nie może użyć klucza. Ta sama prośba czeka w przeglądarce pod adresem localhost.',
    addKey: 'Otwórz terminal i dodaj klucz',
    addKeyText:
      'Zatwierdza się kluczem terminala, a to okno go jeszcze nie ma. Aplikację spakowaną przed tą funkcją trzeba spakować jeszcze raz.',
    confirming: 'Czekam na klucz…',
    cancelled: 'Przerwane. Nic nie zostało uruchomione.',
    touchIdFailed: 'Touch ID nie zadziałało. Nic nie zostało uruchomione.',
    decline: 'Odrzuć',
    stop: 'Zatrzymaj',
    stopSure: 'Na pewno zatrzymać?',
    stopping: 'Zatrzymuję…',
    close: 'Zamknij',
    /** The strip that stays when the window is hidden. */
    strip: { preparing: 'plan w toku', waiting: 'czeka na zgodę', running: 'w toku' } as Partial<
      Record<ApprovalState, string>
    >,
  },

  /** The queue view: lanes of tasks with what they wait for. */
  queue: {
    lanes: {
      running: 'Pracuje',
      queued: 'W kolejce',
      waiting: 'Czeka na…',
      blocked: 'Zablokowane',
      done: 'Zrobione dziś',
    },
    emptyLane: {
      running: 'nikt teraz nie pracuje',
      queued: 'nic nie czeka na miejsce',
      waiting: 'nic nie czeka na inne zadania',
      blocked: 'nic nie stoi',
      done: 'dziś jeszcze nic',
    },
    empty: 'Kolejka jest pusta. Powiedz np. „Senti, zaplanuj: najpierw testy, potem poprawki i wydanie”.',
    slots: (running: number, limit: number) => `pracuje ${running} z ${limit}`,
    why: (wait: TaskWait, title: (id: string) => string, time: (ms: number) => string): string => {
      switch (wait.kind) {
        case 'slot':
          return 'czeka na wolne miejsce';
        case 'memory':
          return 'czeka: mało pamięci';
        case 'cpu':
          return 'czeka: procesor obciążony';
        case 'limit':
          return `czeka: limit Claude ${wait.percent}%`;
        case 'after':
          return `czeka na: ${wait.ids.map(title).join(', ')}`;
        case 'time':
          return `rusza o ${time(wait.at)}`;
        case 'blocked':
          return `stoi: „${title(wait.by)}” się nie udało`;
      }
    },
    after: 'po:',
    plan: (title: string) => `plan · ${title}`,
    priority: (p: number) => `priorytet ${p > 0 ? '+' : ''}${p}`,
    attempt: (n: number) => `próba ${n}`,
    waitingFor: (time: string) => `czeka ${time}`,
    workingFor: (time: string) => `pracuje ${time}`,
    endedAt: (time: string) => `koniec ${time}`,
    actions: {
      cancel: 'Anuluj',
      bump: 'Podbij priorytet',
      up: 'Przesuń wyżej',
      down: 'Przesuń niżej',
      retry: 'Powtórz',
      force: 'Uruchom mimo to',
    },
    drag: 'Przeciągnij, aby zmienić kolejność',
  },

  team: {
    busy: (n: number) => `${n} w pracy`,
    allFree: 'wszyscy wolni',
    free: 'wolny',
    working: (elapsed: string) => `pracuje ${elapsed}`,
    waiting: 'czeka w kolejce',
    yourSessions: 'Twoje sesje Claude Code:',
  },

  deck: {
    yourRequest: 'Twoje polecenie',
    workTime: 'czas pracy',
    totalWorkTime: 'łączny czas pracy',
    hide: 'Ukryj kartę',
    waitsForAgent: 'czeka, aż agent skończy poprzednie zadanie',
    more: (n: number) => `+${n} w kolejce`,
    openQueue: 'Otwórz kolejkę',
    starting: 'uruchamia się…',
    finished: 'zakończone',
    details: (agent: string, title: string) => `${agent} · ${title} — kliknij, aby zobaczyć szczegóły`,
  },

  agent: {
    stop: 'zatrzymaj',
    copy: 'kopiuj wynik',
    copied: 'skopiowane',
    resume: 'Kontynuacja w terminalu:',
    placeholder: (agent: string) => `Zleć zadanie: ${agent}…`,
    delegate: 'Zleć',
    noTasks: (agent: string) => `Jeszcze bez zadań. Możesz też powiedzieć: „${agent}, …”.`,
  },

  todos: {
    /** In the order of `dueGroup`: late, today, tomorrow, later, no date. */
    groups: ['Zaległe', 'Dziś', 'Jutro', 'Później', 'Bez terminu'],
    today: 'dziś',
    tomorrow: 'jutro',
    markDone: 'zrobione',
    remove: 'usuń',
    empty: { title: 'Czysto.', text: 'Dodaj zadanie wyżej albo powiedz: „Senti, dodaj do listy…”.' },
    doneToday: 'Zrobione dziś',
  },

  habits: {
    markDone: 'zrobione',
    streak: (days: number) => `seria ${days}`,
    consistency: (percent: number) => `${percent}% z 30 dni`,
    connectTitle: 'Nawyki nie są połączone',
    connectText: 'Moduł nawyków nie ma jeszcze połączenia z aplikacją. Sprawdź jego konfigurację.',
    errorTitle: 'Nawyki nie odpowiadają',
    loading: 'ładuję…',
    allDone: 'Komplet na dziś',
    freeDay: 'Dziś wolne',
    left: (n: number) => `Zostało ${n}`,
    perfectDays: (n: number) => `${n} ${n === 1 ? 'dzień' : 'dni'} z kompletem z rzędu`,
    startStreak: 'zacznij serię dziś',
    placeholder: 'Nowy nawyk, np. Czytanie 20 min · pn-pt',
    today: 'Dziś',
    nothingToday: 'Dziś nic nie obowiązuje.',
    notToday: 'Nie dziś',
  },

  projects: {
    uncommitted: 'niezacommitowanych zmian',
    clean: 'czysto',
    lastCommit: (when: string) => `ostatni commit ${when}`,
    delegate: (agent: string) => `Zleć zadanie · ${agent}`,
    agents: 'Agenci w projekcie',
    noTasks: 'Jeszcze nic tu nie zlecono.',
    todos: 'Zadania projektu',
    noTodos: (project: string) => `Brak. Dodaj z dopiskiem projektu albo powiedz „dodaj do listy w ${project} …”.`,
    commits: 'Ostatnie commity',
    funnel: {
      title: 'Lejek',
      contacted: 'napisane',
      replied: 'odpowiedzi',
      interested: 'ciepłe',
      clients: 'klienci',
      summary: (contacted: number, replyRate: number) =>
        `ostatnie 7 dni: ${contacted} napisanych · odpowiada ${replyRate}%`,
      hot: 'Ciepłe leady',
    },
  },

  portfolio: {
    stockResult: 'Wynik na akcjach GPW',
    ofCost: (percent: string, thousands: string) => `${percent} od kosztu ${thousands} tys. zł`,
    dividends: 'Dywidendy netto / rok',
    dividendsMonthly: (amount: string, rate: string) => `${amount} zł miesięcznie · stopa ${rate}`,
    cash: 'Gotówka i lokata',
    ofWorth: (percent: string) => `${percent} majątku`,
    ofPortfolio: (percent: string) => `${percent} portfela`,
    sincePurchase: (percent: string) => `${percent} od zakupu`,
    quantity: 'Ilość',
    average: 'Średnia',
    price: 'Kurs',
    result: 'Wynik',
    today: 'Dziś',
    netDividend: 'Dywidenda netto',
    perYear: (amount: string) => `${amount} zł/rok`,
    btcNote: (exposure: string, level: string, distance: string) =>
      `W BTC: ${exposure} zł · do progu planu (${level} $): ${distance}`,
    btcEstimated: (ticker: string) => `${ticker} wyceniony z weekendowej ceny BTC`,
    lastSession: 'ostatnia sesja',
    sinceSnapshot: (date: string) => `od pomiaru ${date}:`,
    peak: (amount: string) => `szczyt ${amount} zł`,
    newPeak: 'nowy szczyt',
    fromPeak: (percent: string) => `${percent} od szczytu`,
    now: 'teraz',
  },

  /** The card opened by tapping a position. */
  positionCard: {
    loading: 'pobieram dane…',
    failed: 'Nie udało się pobrać danych tej pozycji.',
    noData: 'brak danych',
    unreadable: 'nie udało się odczytać źródła',
    source: (name: string) => `źródło: ${name}`,
    dataFrom: (date: string) => `dane z ${date}`,
    report: (period: string) => `raport ${period}`,
    readAt: (date: string) => `pobrano ${date}`,
    rangeLabel: 'Zakres wykresu',
    ranges: {
      '1d': '1 D',
      '5d': '5 D',
      '1mo': '1 M',
      '6mo': '6 M',
      '1y': '1 R',
      '5y': '5 L',
      max: 'Maks.',
    } as Record<string, string>,
    chartLabel: (ticker: string, range: string, first: string, last: string) =>
      `Wykres ceny ${ticker}, zakres ${range}: od ${first} do ${last}`,
    sinceChartStart: (percent: string) => `${percent} od początku wykresu`,
    yourAverage: (price: string) => `Twoja średnia ${price}`,
    own: 'Twoja pozycja',
    averagePrice: 'Średnia cena zakupu',
    cost: 'Koszt',
    value: 'Wartość',
    lastSession: 'Ostatnia sesja',
    yearRange: 'Zakres 52 tygodni',
    low: 'Minimum',
    high: 'Maksimum',
    metrics: 'Wskaźniki',
    results: (period: string) => `Wyniki · ${period}`,
    latestResults: 'Ostatnie wyniki',
    yearOnYear: (percent: string) => `${percent} r/r`,
    figures: {
      pe: 'Cena / zysk (C/Z)',
      pb: 'Cena / wartość księgowa (C/WK)',
      ps: 'Cena / przychody (C/P)',
      priceToOperatingProfit: 'Cena / zysk operacyjny (C/ZO)',
      roe: 'Rentowność kapitału (ROE)',
      roa: 'Rentowność aktywów (ROA)',
      marketCap: 'Kapitalizacja',
      revenue: 'Przychody',
      interestIncome: 'Przychody odsetkowe',
      feeIncome: 'Przychody prowizyjne',
      operatingProfit: 'Zysk operacyjny',
      netProfit: 'Zysk netto',
    } as Record<string, string>,
    dividends: 'Dywidendy na akcję, brutto',
    forYear: (year: string) => `Za rok ${year}`,
    advance: 'zaliczka',
    paymentStatus: { paid: 'wypłacona' } as Record<string, string>,
    paidOn: (date: string) => `dzień wypłaty ${date}`,
    lastDayWithRight: (date: string) => `ostatni dzień z prawem ${date}`,
    reports: 'Raporty spółki',
    news: 'Wiadomości',
  },
};
