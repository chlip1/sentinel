/** Descriptions of the core tools, read by the brain. */
export const mcpText = {
  error: (message: string) => `Błąd: ${message}`,
  hudShow:
    "Pokazuje kartę na środku ekranu Sentinela (to, czego nie mówisz na głos). kind: 'markdown' (tekst, listy, tabele w markdown), 'stats' (data: [{label, value, note?, tone?: 'up'|'down'|'warn'}]), 'chart' (data: {points: [{x, y}], unit?}).",
  hudClear: 'Zamyka kartę na środku ekranu.',
  taskStart: (team: string) =>
    `Zleca zadanie wyspecjalizowanemu agentowi z zespołu (osobna sesja Claude Code w tle, w repo agenta). Zadanie trafia do kolejki i rusza samo, gdy przyjdzie jego pora: po zadaniach z after, nie wcześniej niż notBefore, gdy jest wolne miejsce. Zespół: ${team || 'nazwy agentów sprawdzisz przez task_list'}. prompt musi być kompletny (agent nie zna rozmowy). project nadpisuje repo agenta; worktree=true izoluje zmiany w osobnym git worktree. Kilka zależnych zadań naraz zaplanuj przez task_plan.`,
  taskStartTitle: 'krótka nazwa zadania po polsku',
  taskAfter: 'id zadań, które muszą się najpierw skończyć sukcesem',
  taskPriority: 'priorytet od -9 do 9, wyższy rusza wcześniej; domyślnie 0',
  taskNotBefore: 'nie wcześniej niż: czas ISO (czas lokalny), np. 2026-12-22T14:00',
  taskOnFailure: 'gdy zadanie z after padnie: block (domyślnie, czeka na decyzję) albo continue (rusza mimo to)',
  taskPlan:
    'Planuje CAŁĄ wieloetapową pracę naraz jako plan w kolejce: lista zadań z kluczami (key) i zależnościami (after: klucze z tego planu albo id istniejących zadań), np. A, potem B i C równolegle, a D po B i C: [{key:"A"}, {key:"B", after:["A"]}, {key:"C", after:["A"]}, {key:"D", after:["B","C"]}]. Plan powstaje w całości albo wcale (błąd w kluczach, nieznany agent albo cykl odrzuca go). Zadania ruszają same, gdy przyjdzie ich pora; po padnięciu zadania kolejne czekają (onFailure: block) albo ruszają mimo to (continue). Gdy cały plan się skończy albo coś się zablokuje, dostaniesz informację. Zwraca id zadań po kluczach.',
  taskPlanTitle: 'krótka nazwa planu po polsku',
  taskPlanKey: 'krótki klucz zadania w planie, np. A albo testy',
  taskQueue:
    'Kolejka zadań w torach: pracuje, w kolejce (czeka na miejsce, pamięć, procesor albo limit), czeka na inne zadania lub czas, zablokowane, zrobione dziś; z powodem czekania.',
  taskCancel:
    'Anuluje zadanie: niezaczęte nie ruszy, pracujące zostanie zatrzymane. with_dependents=true anuluje też zadania, które na nie czekają.',
  taskReprioritize: 'Zmienia priorytet zadania w kolejce (od -9 do 9, wyższy rusza wcześniej).',
  taskRetry:
    'Uruchamia ponownie zadanie zakończone błędem, zatrzymane albo przerwane; zadania zablokowane przez nie znów na nie czekają.',
  taskList: 'Lista zadań w tle (status, ostatnia czynność) i innych aktywnych sesji Claude Code na tym Macu.',
  taskResult: 'Pełny wynik i dziennik zadania w tle.',
  taskStop: 'Zatrzymuje zadanie w tle (to samo co task_cancel).',
  todoAdd: (user: { name: string; genitive: string }) =>
    `Dodaje pozycję do listy zadań ${user.genitive} (widocznej na ekranie).`,
  todoAddDue: 'termin, np. 2026-12-22',
  todoList: 'Lista zadań (todo).',
  todoDone: 'Oznacza zadanie jako zrobione (done=false cofa).',
  todoRemove: 'Usuwa zadanie z listy.',
  reminderSet:
    'Ustawia przypomnienie: Sentinel powie je na głos i pokaże powiadomienie macOS. Podaj in_minutes albo at (ISO, czas lokalny, np. 2026-12-22T09:00).',
  reminderList: 'Aktywne przypomnienia.',
  reminderCancel: 'Usuwa przypomnienie.',
  approvalRequest: (actions: string) =>
    `Prosi właściciela o zgodę na akcję z jego konfiguracji, np. wdrożenie: ${actions}. Podajesz tylko klucz akcji; komendy są stałe. Sentinel od razu przygotuje plan i pokaże okienko, a wykona resztę dopiero po potwierdzeniu Touch ID albo Face ID. Używaj tylko wtedy, gdy właściciel w tej rozmowie prosi o tę akcję.`,
  approvalStatus: 'Stan ostatniej prośby o zgodę: komendy, plan i końcówka wyjścia.',
};
