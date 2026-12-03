import type { CollidingEntries } from '../../lib/calendar'
import { pluralFormPl, pluralPl } from '../../lib/plural'

/** The member's own screen (`src/screens/Mine.tsx`): duties, the availability calendar, points, swaps, the ICS feeds. */
export const mine = {
  title: 'Moje dyżury',
  outsideRotation: 'poza rotacją',
  dutiesInLast90Days: (count: number) => `${pluralPl(count, ['dyżur', 'dyżury', 'dyżurów'])} w ostatnich 90 dniach`,
  next: 'następny:',
  noDutyIn60Days: 'brak w najbliższych 60 dniach',
  exportIcs: 'Subskrypcja ICS',
  proposeSwap: 'Poproś o zamianę…',
  duties: {
    heading: 'Najbliższe dyżury',
    meta: (count: number) => `najbliższe 60 dni · ${count}`,
    schedule: 'Grafik',
    loading: 'Wczytywanie dyżurów…',
    emptyTitle: 'Brak nadchodzących dyżurów',
    emptyDescription: 'W najbliższych 60 dniach nie masz przydzielonego dyżuru.',
    details: 'Szczegóły',
    swap: 'Poproś o zamianę…',
    ongoing: 'trwa',
    /** The duty a colleague holds on the same day, spelled out in full. */
    partnerRoles: { primary: 'Primary', secondary: 'Secondary', late_shift: '11–19' },
    afterCorrection: 'po korekcie',
    collision: 'kolizja',
    showCollision: (day: string) => `Kolizja z Twoim wpisem dostępności ${day}: pokaż w kalendarzu`,
  },
  calendar: {
    label: (month: string) => `Kalendarz dostępności, ${month}`,
    reason: (note: string, leave: boolean) => `${leave ? 'notatka' : 'powód'}: ${note}`,
    filedBy: (name: string) => `wpis: ${name}`,
    duty: (roles: string) => `dyżur: ${roles}`,
    dutyCollision: 'kolizja z dyżurem',
    entryTitle: (kind: string, note: string) => `${kind}: ${note}`,
  },
  availability: {
    heading: 'Moja dostępność',
    headingFor: (name: string) => `Dostępność: ${name}`,
    person: 'Osoba',
    myself: (name: string) => `Ja (${name})`,
    pickPerson: 'Wskaż osobę',
    brush: 'Zaznaczam jako',
    brushes: {
      unavailable: 'nie mogę',
      leave: 'urlop',
      prefer_not: 'wolę nie',
      prefer: 'chętnie',
      clear: 'Gumka (usuwa wpis z dnia)',
    },
    /** One line under the brush: what the selected position means, and so
     *  when a day is "nie mogę" and when it is leave. */
    brushHints: {
      unavailable: 'Nie weźmiesz dyżuru tego dnia, np. zajęte popołudnie. Gdy nie ma Cię w pracy cały dzień, wybierz „urlop”.',
      leave: 'Nie ma Cię w pracy cały dzień. Blokuje dyżur jak „nie mogę”, a zespół widzi urlop w grafiku.',
      prefer_not: 'Wolisz nie mieć dyżuru tego dnia. Generator bierze to pod uwagę, ale może Ci go przydzielić.',
      prefer: 'Chętnie weźmiesz dyżur tego dnia. Generator bierze to pod uwagę.',
      clear: 'Usuwa wpis z zaznaczonych dni.',
    },
    /** Shown until closed or until the first leave is painted: the brush gained a position. */
    intro: {
      title: 'Nowe: „urlop”',
      body: 'Zaznacz nim dni, w które nie ma Cię w pracy. Zespół widzi urlop w grafiku.',
    },
    previousMonth: 'Poprzedni miesiąc',
    nextMonth: 'Następny miesiąc',
    pickTitle: 'Wybierz osobę',
    pickDescription: 'Twoje konto nie jest w rotacji. Wskaż osobę, w imieniu której chcesz zgłosić dostępność.',
    howTo: 'Kliknij dzień albo przeciągnij po kilku. Zapisujemy od razu.',
    /** Said on a device with a keyboard and a mouse only; a phone has no Shift. */
    howToShift: 'Shift+klik albo Shift+Enter zaznacza zakres.',
    /** The phone, where the first tap starts a range and the second closes it. */
    howToTouch: 'Dotknij pierwszego i ostatniego dnia zakresu (jeden dzień: dwa razy ten sam). Zapisujemy od razu.',
    legend: {
      link: 'Legenda',
      title: 'Legenda kalendarza',
      duty: 'Kropka: masz w tym dniu dyżur.',
      collision: 'Obwódka: masz dyżur w dniu z wpisem „nie mogę” albo „urlop”.',
    },
    note: 'Powód do kolejnych wpisów',
    noteHint: 'Opcjonalny · widzą koordynatorzy i administratorzy.',
    /** The same field while the brush is leave: the team sees "urlop" and never why. */
    leaveNote: 'Notatka do urlopu',
    leaveNoteHint: 'Opcjonalna · widzą koordynatorzy i administratorzy. Nie wpisuj powodów zdrowotnych.',
    /** A range started by a tap on the phone, waiting for its last day. */
    range: {
      from: (day: string) => `Zakres: od ${day}`,
      entry: (kind: string, note: string, leave: boolean) => `Ten dzień: „${kind}”, ${leave ? 'notatka' : 'powód'}: ${note}.`,
      closeToSave: (kind: string) => `Dotknij ostatni dzień, żeby zapisać „${kind}” dla całego zakresu.`,
      closeToClear: 'Dotknij ostatni dzień, żeby wyczyścić cały zakres.',
    },
    /** A duty on a day with an entry that blocks it: the entry does not lift
     *  the duty. `entry` says which entries collide, `days` lists the days. */
    collision: {
      title: (entry: CollidingEntries, count: number, days: string) => ({
        leave: count === 1 ? `W czasie urlopu masz dyżur: ${days}` : `W czasie urlopu masz dyżury: ${days}`,
        unavailable: count === 1 ? `W dniu „nie mogę” masz dyżur: ${days}` : `W dni „nie mogę” masz dyżury: ${days}`,
        both: `Masz dyżury w dni z wpisem „nie mogę” albo „urlop”: ${days}`,
      }[entry]),
      titleFor: (name: string, entry: CollidingEntries, count: number, days: string) => ({
        leave: count === 1 ? `${name} ma w czasie urlopu dyżur: ${days}` : `${name} ma w czasie urlopu dyżury: ${days}`,
        unavailable: count === 1 ? `${name} ma w dniu „nie mogę” dyżur: ${days}` : `${name} ma w dni „nie mogę” dyżury: ${days}`,
        both: `${name} ma dyżury w dni z wpisem „nie mogę” albo „urlop”: ${days}`,
      }[entry]),
      /** Whose the duty stays, and who has been told. */
      stays: (entry: CollidingEntries, count: number): string => {
        const what = entry === 'leave' ? 'Urlop' : 'Wpis'
        return count === 1
          ? `${what} nie zdejmuje dyżuru: jest Twój, dopóki ktoś go nie przejmie. Koordynatorzy dostają o tym e-mail.`
          : `${what} nie zdejmuje dyżurów: są Twoje, dopóki ktoś ich nie przejmie. Koordynatorzy dostają o tym e-mail.`
      },
      fixInSchedule: (count: number): string => (count === 1
        ? 'Wpis nie zdejmuje dyżuru. Zmień obsadę tego dnia w grafiku.'
        : 'Wpis nie zdejmuje dyżurów. Zmień obsadę tych dni w grafiku.'),
      /** The nearest of them is today or tomorrow: too close to wait for an e-mail. */
      soon: (when: string, roles: string) => `Dyżur ${when} (${roles}) jest nadal Twój. Zadzwoń do koordynatora.`,
      requestSwap: 'Poproś o zamianę…',
      requestSwapOn: (day: string) => `Poproś o zamianę · ${day}`,
      openDay: 'Pokaż dzień',
      openDayOn: (day: string) => `Pokaż dzień · ${day}`,
      /** A swap of that day is already waiting, for the colleague or for a coordinator. */
      requested: (name: string) => `prośba wysłana: ${name}, oczekuje`,
      awaitingCoordinator: (name: string) => `prośba wysłana: ${name}, czeka na koordynatora`,
    },
    /** After a leave that ends on a Friday or starts on a Monday: the weekend beside it is still open to the generator. */
    weekend: {
      title: (range: string) => `Weekend ${range} nie jest objęty urlopem`,
      body: 'Generator może Ci wtedy przydzielić dyżur.',
      bodyFor: (name: string) => `Generator może wtedy przydzielić dyżur: ${name}.`,
      add: 'Dodaj weekend do urlopu',
    },
    /** After a save that leaves roles with exactly as many qualified people
     *  as the days need, or with fewer: a notice, never a refusal. */
    staffing: {
      /** The days, and who else is on leave then: "too" only when the saved entry is itself leave. */
      when: (range: string, alsoOnLeave: string[], savedLeave: boolean) => {
        if (alsoOnLeave.length === 0) return `${range}:`
        const too = savedLeave ? ' też' : ''
        return `${range} urlop ${pluralFormPl(alsoOnLeave.length, ['ma', 'mają', 'mają'])}${too} ${alsoOnLeave.join(', ')}.`
      },
      noReserve: (roles: string, people: number) => `Do ${roles} ${pluralFormPl(people, ['zostaje', 'zostają', 'zostaje'])} wtedy ${pluralPl(people, ['osoba', 'osoby', 'osób'])}, bez rezerwy.`,
      short: (roles: string, missing: number) => (missing === 1 ? `Do ${roles} brakuje wtedy osoby.` : `Do ${roles} brakuje wtedy ${missing} osób.`),
      /** Days no schedule covers yet: the count is what the generator will have. */
      unscheduled: (days: number, roles: string, people: number) => `${days === 1 ? 'Grafik na ten dzień' : 'Grafik na te dni'} nie jest jeszcze ułożony. Generator będzie miał ${pluralPl(people, ['osobę', 'osoby', 'osób'])} na ${roles}.`,
      coordinatorsSee: 'Koordynatorzy widzą to w grafiku.',
    },
    /** Days that have passed: closed, except for a leave a coordinator or an
     *  admin writes or clears after the fact. */
    past: {
      coordinator: 'Urlop można dopisać albo usunąć gumką także wstecz, do 12 miesięcy. Pozostałe wpisy tylko od dziś.',
      member: 'Dni, które minęły, poprawia koordynator.',
      /** After a leave saved on, or cleared from, days before today: what it changes. */
      share: 'Zmieni to Twój oczekiwany udział w oknie 12 miesięcy.',
      shareFor: 'Zmieni to oczekiwany udział tej osoby w oknie 12 miesięcy.',
      /** The title over the server's reason, e.g. a duty served on one of the days. */
      refused: (range: string) => `Nie dopisano urlopu: ${range}`,
    },
    /** "Wpisujesz w imieniu: <b>name</b> · dostanie o tym powiadomienie…" - the name sits between the two parts. */
    onBehalfBefore: 'Wpisujesz w imieniu:',
    onBehalfAfter: 'dostanie o tym powiadomienie i może usunąć wpis z dni, które nie minęły.',
    notInRotation: 'Twoje konto nie jest w rotacji - wskaż osobę, w imieniu której wpisujesz.',
    cleared: (range: string) => `Wyczyszczono: ${range}`,
    saved: (range: string, kind: string) => `Zapisano: ${range} „${kind}”`,
    /** What the stroke painted over, named in the toast beside the reason. */
    replaced: (entries: Array<{ kind: string; range: string }>) => {
      const list = entries.map(({ kind, range }) => `„${kind}” ${range}`).join(', ')
      return `Zastąpiono: ${list}`
    },
    /** Said when a leave is erased: what was handed over meanwhile does not come back. */
    clearedLeave: 'Dyżury przekazane w czasie urlopu zostają u zastępców.',
    undo: 'Cofnij',
    undoFailed: (range: string) => `Nie cofnięto: ${range}. Spróbuj ponownie.`,
    /** The title of the toast; the server's own words follow as its description. */
    notSaved: (range: string) => `Nie zapisano: ${range}. Spróbuj ponownie.`,
  },
  points: {
    heading: 'Moje punkty',
    headingCompact: 'Punkty',
    period: 'Okres',
    twelveMonths: '12 mies.',
    thisMonth: 'Ten miesiąc',
    loading: 'Wczytywanie punktów…',
    emptyTitle: 'Brak punktów',
    emptyDescription: 'Twoje konto nie ma jeszcze dyżurów w oknie 12 miesięcy.',
    withinCompact: (threshold: string) => `w normie (±${threshold})`,
    outsideCompact: (threshold: string) => `poza normą (±${threshold})`,
    againstFairShare: 'względem Twojego sprawiedliwego udziału',
    within: 'W normie',
    outside: 'Poza normą',
    /** The member's number against their fair share, in words. */
    aboveShare: (points: string) => `Masz o ${points} pkt więcej niż Twój sprawiedliwy udział.`,
    belowShare: (points: string) => `Masz o ${points} pkt mniej niż Twój sprawiedliwy udział.`,
    atShare: 'Masz dokładnie tyle punktów, ile wynosi Twój sprawiedliwy udział.',
    norm: (points: string) => `Norma to ±${points} pkt od sprawiedliwego udziału.`,
    generatorEvensOut: 'Generator wyrówna to w kolejnym zakresie.',
    generatorFewer: 'Generator da Ci mniej dyżurów w kolejnym zakresie.',
    generatorMore: 'Generator da Ci więcej dyżurów w kolejnym zakresie.',
    loadingMonths: 'Wczytywanie miesięcy…',
    table: 'Punkty miesiąc po miesiącu',
    month: 'Miesiąc',
    pts: 'Pkt',
    dutiesShort: 'Dyż.',
    weekendsShort: 'Week.',
    noDutiesInPeriod: 'Brak dyżurów w tym okresie.',
    fileAvailability: 'Zgłoś dostępność',
    fullReport: 'Pełny raport sprawiedliwości',
  },
  swaps: {
    heading: 'Zamiany',
    all: 'Wszystkie',
    loading: 'Wczytywanie zamian…',
    emptyTitle: 'Brak zamian z Twoim udziałem',
    emptyDescription: 'Zamianę zaczniesz od dyżuru na liście powyżej.',
    decide: 'Zdecyduj',
    /** The status as the badge of a row abbreviates it. */
    short: {
      pending_replacement: 'oczekuje',
      pending_coordinator: 'oczekuje',
      approved: 'wpisana',
      rejected: 'odrzucona',
      cancelled: 'wycofana',
    },
    /** `arrow` points one way for a hand-over and both ways for an exchange. */
    youTo: (name: string, arrow: string) => `Ty ${arrow} ${name}`,
    toYou: (name: string, arrow: string) => `${name} ${arrow} Ty`,
    /** The same lines read aloud, where an arrow glyph means nothing. */
    youToSpoken: (name: string, exchange: boolean) => (exchange ? `Zamiana: Ty i ${name}` : `Przekazujesz dyżur, przejmuje go ${name}`),
    toYouSpoken: (name: string, exchange: boolean) => (exchange ? `Zamiana: ${name} i Ty` : `${name} przekazuje Ci dyżur`),
    askedYou: 'prośba do Ciebie · odpowiedz',
    waitingFor: (name: string, since: string) => `czeka na: ${name} · ${since}`,
    waitingForYourApproval: 'czeka na Twoje zatwierdzenie',
    waitingForCoordinator: 'czeka na koordynatora',
    inSchedule: 'wpisana do grafiku',
    settledWithNote: (status: string, note: string) => `${status} · „${note}”`,
  },
  /** The person's own number (`PhoneSection`): what the "Now" strip shows and what the call forwarding dials. */
  phone: {
    heading: 'Mój telefon',
    label: 'Numer telefonu',
    hint: 'Format: +48 i dziewięć cyfr (same cyfry uzupełnimy prefiksem). Widzą go zalogowane osoby i odbiorcy linków udostępnienia na pasku „Teraz” i na karcie dyżurnego.',
    fix: 'Popraw numer: +48 i dziewięć cyfr.',
    required: 'Wymagany dla osób w rotacji.',
    save: 'Zapisz numer',
    saved: 'Zapisano numer telefonu',
  },
  feeds: {
    title: 'Subskrypcja ICS',
    onlyYourDuties: 'tylko Twoje dyżury',
    explanation: 'Adres ICS pokazuje wyłącznie Twoje dyżury i aktualizuje się po zamianach. Dodaj go w swojej aplikacji kalendarza.',
    newSubscription: 'Nowa subskrypcja',
    defaultLabel: 'Mój kalendarz',
    labelField: 'Nazwa subskrypcji',
    labelPlaceholder: 'np. telefon…',
    create: 'Utwórz adres ICS',
    createdOnce: 'Nowy adres ICS. Zapisz go teraz, nie pokażemy go ponownie.',
    loading: 'Wczytywanie subskrypcji…',
    emptyTitle: 'Nie masz jeszcze subskrypcji',
    emptyDescription: 'Pierwszy adres utworzysz powyżej.',
    revoked: 'odwołana',
    revoke: 'Odwołaj',
    createdOn: (date: string) => `utworzono ${date}`,
    lastUsed: (date: string) => `ostatnie użycie ${date}`,
    neverUsed: 'jeszcze nieużyta',
    showRevoked: 'Pokaż odwołane',
    revokeTitle: 'Odwołać subskrypcję ICS?',
    revokeConfirm: 'Odwołaj subskrypcję',
    revokeDescription: (label: string) =>
      `Adres „${label}” przestanie działać w aplikacjach kalendarza, które go używają. Odwołanego adresu nie da się przywrócić - trzeba będzie utworzyć nowy.`,
  },
}
