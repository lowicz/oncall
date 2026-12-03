import type { CollidingEntries } from '../../lib/calendar'
import { pluralFormPl, pluralPl } from '../../lib/plural'

/**
 * The schedule screen ("Grafik") and the people-by-days matrix it shares with
 * the dashboard: the section controls, the legend, the day list, the risk
 * chips and the day inspector with its staffing change and event form.
 */
export const schedule = {
  published: (range: string, publishedOn: string | null) => `Opublikowany ${range}${publishedOn ? ` (publikacja z ${publishedOn})` : ''}`,
  noPublished: 'Brak opublikowanego grafiku',
  proposalWaiting: (range: string) => `propozycja ${range} czeka na publikację`,
  draftWaiting: (range: string) => `szkic ${range} czeka na akceptację`,
  clearHighlight: (name: string) => `Wyłącz podświetlenie: ${name}`,
  rangeInvalid: 'Data „do” jest wcześniejsza niż „od”.',
  showFromToday: 'Pokaż od dziś',
  publicationExpired: (date: string) => `Opublikowany grafik skończył się ${date}.`,
  publicationExpiredHint: 'Opublikuj kolejny zakres.',
  peopleInRotation: (count: number) => `${pluralPl(count, ['osoba', 'osoby', 'osób'])} w rotacji`,
  /** The header actions; the dashboard shows the first two as well. */
  actions: {
    generateNext: 'Generuj kolejny zakres',
    openProposal: 'Otwórz propozycję',
  },
  /** The controls in the section heading (`MatrixControls`). */
  controls: {
    rangeLength: 'Długość zakresu',
    weeks: (count: number) => `${count} tyg.`,
    weekBack: 'Cofnij o tydzień',
    weekForward: 'Do przodu o tydzień',
    today: 'dziś',
    onlyOnDuty: 'Tylko z dyżurem',
    legend: 'Legenda',
    dayList: 'Lista dni',
    more: 'Więcej',
  },
  legend: {
    roles: 'Role',
    primary: 'PRIMARY · 19:00 → 09:00, weekend całą dobę',
    secondary: 'SECONDARY · zastępstwo, ta sama pora',
    lateShift: 'dyżur dzienny 11:00 → 19:00 w dni robocze',
    availability: 'Dostępność',
    marks: 'Oznaczenia',
    afterSwap: 'po zamianie',
    afterOverride: 'po korekcie koordynatora',
    today: 'dziś',
    unstaffedDay: 'dzień bez obsady',
    weekendHoliday: 'weekend / święto (2X)',
    event: 'wydarzenie (kropka w komórce)',
    leaveBand: 'Pasmo w wierszu osoby: urlop',
    keys: 'Klawisze',
    keysText: 'Strzałki przechodzą po siatce, PageUp i PageDown przeskakują o tydzień.',
  },
  /** The day-by-day list a phone reads instead of the matrix (`CalendarDayList`). */
  dayList: {
    label: 'Grafik dzień po dniu',
    week: (number: number, range: string) => `Tydzień ${number} · ${range}`,
    unstaffed: 'brak obsady',
    missing: (roles: string) => `brak: ${roles}`,
    outsidePublication: 'poza publikacją',
    yourAvailability: (kind: string) => `Twoja dostępność: ${kind}`,
    /** The colleagues on leave that day, so the phone says what the band says in the matrix. */
    onLeave: (names: string) => `Na urlopie: ${names}`,
  },
  /** The clock window of an on-call duty on a day off; the other windows are times. */
  allDay: 'całodobowo',
  /** How a duty came to be where it is, after a cell's role mark. */
  changes: {
    swap: 'zamiana',
    manual_override: 'korekta',
  },
  eventColors: {
    blue: 'Niebieski',
    green: 'Zielony',
    amber: 'Bursztynowy',
    red: 'Czerwony',
    violet: 'Fioletowy',
    teal: 'Turkusowy',
  },
  /** What a day is worth and why, as the inspector's title tag. */
  dayTag: {
    holiday: (name: string) => `2X · ${name}`,
    dayOff: '2X · dzień wolny',
    workday: '1X · dzień roboczy',
  },
  unknownPerson: 'nieznana osoba',
  /** Why the staffing change cannot be confirmed yet. */
  staffBlock: {
    pickPerson: (roles: number) => `Wybierz osobę, która ma objąć ${roles > 1 ? 'te role' : 'tę rolę'}.`,
    chosenPerson: (reason: string) => `Wybrana osoba ${reason}.`,
  },
  firstGap: (days: string, date: string) => `${days}, pierwszy ${date}`,
  risks: {
    label: 'Ryzyka w zakresie',
    showFirstGap: 'Pokaż pierwszy dzień bez pełnej obsady',
    gapDays: (count: number) => pluralPl(count, ['dzień bez pełnej obsady', 'dni bez pełnej obsady', 'dni bez pełnej obsady']),
    outsideNeedsPublishing: 'Obsadzenie wymaga wygenerowania i opublikowania nowego grafiku',
    outsideNotPublished: 'Koordynator jeszcze nie opublikował tego okresu',
    outsideDays: (count: number) => pluralPl(count, ['dzień poza opublikowanym grafikiem', 'dni poza opublikowanym grafikiem', 'dni poza opublikowanym grafikiem']),
    showFirstConflict: 'Pokaż pierwszy taki dzień',
    /** Duties held on a day their holder cannot take one, counted as duties:
     *  during a leave, on "nie mogę" days, or both in the range. */
    conflictDuties: (entry: CollidingEntries, count: number) => {
      const duties = pluralPl(count, ['dyżur', 'dyżury', 'dyżurów'])
      if (entry === 'leave') return count === 1 ? `${duties} osoby na urlopie` : `${duties} osób na urlopie`
      return entry === 'both' ? `${duties} mimo „nie mogę” lub urlopu` : `${duties} mimo „nie mogę”`
    },
    fullCoverage: 'Pełna obsada w całym zakresie',
    /** Roles that "nie mogę" and leave entries leave with exactly as many
     *  qualified people as the days need, or with fewer. */
    noReserve: (range: string, roles: string, people: number) => `${range}: ${roles} bez rezerwy (${pluralPl(people, ['osoba', 'osoby', 'osób'])})`,
    shortOfPeople: (range: string, roles: string, missing: number) => `${range}: ${missing === 1 ? 'brakuje osoby' : `brakuje ${missing} osób`} do ${roles}`,
    showStaffingDay: 'Pokaż pierwszy z tych dni',
  },
  loading: 'Wczytywanie grafiku…',
  empty: {
    nobodyYet: 'Nikt nie jest jeszcze w rotacji',
    addPeople: 'Dodaj osoby na ekranie Osoby.',
    openPeople: 'Otwórz Osoby',
    noPeople: 'Brak osób w rotacji',
    nobodyInRange: 'Nikt nie jest w rotacji w tym zakresie',
    nobodyOnDuty: 'Nikt nie ma dyżuru w tym zakresie',
  },
  grid: {
    region: 'Macierz grafiku',
    caption: (from: string, to: string) => `Grafik dyżurów od ${from} do ${to}. Osoby w wierszach, dni w kolumnach. Strzałkami przechodzisz po siatce, PageUp i PageDown przeskakują o tydzień.`,
    person: 'Osoba',
    month: 'Miesiąc',
    noFullCoverage: 'brak pełnej obsady',
    you: 'Ty',
    outOfRotation: 'poza rotacją',
    /** The row a link asked for: the highlight said in words, not only in colour. */
    highlighted: 'podświetlona',
    dutiesInRange: (count: number) => `${count} dyżurów w zakresie`,
    /** Said in a cell's name beside a duty held on a "nie mogę" or a leave day. */
    collision: 'kolizja',
  },
  inspector: {
    outsidePublication: 'poza publikacją',
    back: 'Wróć',
    changeStaffing: 'Zmień osobę…',
    openGenerator: 'Otwórz generator z tym zakresem',
    event: 'Wydarzenie…',
    requestSwap: 'Poproś o zamianę…',
    outsideRange: 'Ten dzień jest poza opublikowanym zakresem grafiku.',
    outsideRangeCoordinator: 'Żeby go obsadzić, wygeneruj i opublikuj grafik obejmujący tę datę.',
    outsideRangeMember: 'Koordynator jeszcze nie opublikował grafiku na ten okres.',
    pastImported: 'Dzień z importu historii, poza opublikowanym grafikiem.',
    pastOutside: 'Ten dzień minął poza opublikowanym grafikiem.',
    pickPerson: 'Wybierz osobę',
    /** What the hint under the person picker says about the chosen person. */
    candidate: {
      roles: (name: string, roles: string) => `${name}: uprawnienia ${roles}.`,
      reported: (date: string, kind: string) => `Zgłoszenie na ${date}: „${kind}”.`,
      notReported: (date: string) => `Bez zgłoszenia na ${date}.`,
    },
    /** One frame per person and day: every role held despite the entry. */
    collision: (name: string, roles: string, date: string, kind: string) => `Kolizja: ${name} ma ${roles} ${date} mimo zgłoszenia „${kind}”`,
    collisionLeave: (name: string, roles: string, range: string) => `Kolizja: ${name} ma ${roles} mimo urlopu (${range})`,
    collisionNote: (leave: boolean, note: string) => `${leave ? 'Notatka' : 'Powód'}: „${note}”.`,
    /** Where this day stands among the colliding days of the same entry. */
    collisionPosition: (leave: boolean, index: number, total: number) => `Kolizja ${index} z ${total} w tym ${leave ? 'urlopie' : 'wpisie'}.`,
    changePersonFor: (roles: string) => `Zmień osobę na ${roles}…`,
    nextCollision: (day: string) => `Następna: ${day}`,
    /** The last colliding duty of an entry has just been handed over. */
    allCovered: (leave: boolean, range: string) => (leave
      ? `Wszystkie dyżury z urlopu ${range} mają zastępstwo.`
      : `Wszystkie dyżury z wpisu „nie mogę” ${range} mają zastępstwo.`),
    noFullCoverage: 'Brak pełnej obsady',
    unstaffedRoles: (roles: string) => `Nieobsadzone: ${roles}.`,
    dayStaffing: 'Obsada dnia',
    notApplicableDayOff: 'nie dotyczy w dzień wolny',
    unstaffed: 'brak obsady',
    changeRole: (role: string, who: string) => `${role}: ${who}. Zmień osobę`,
    staffRole: (role: string) => `${role}: brak obsady. Obsadź`,
    staff: 'Obsadź…',
    events: 'Wydarzenia',
    delete: 'Usuń',
    availabilityToday: 'Dostępności tego dnia',
    /** On a leave written after its first day: who wrote it, while that account exists, and when. */
    backfilled: (by: string | null | undefined, on: string) => `dopisany po fakcie · ${by ? `${by}, ` : ''}${on}`,
    openedFromRow: (name: string) => `Otwarto z wiersza: ${name}`,
    addEventTitle: 'Dodaj wydarzenie tego dnia',
    name: 'Nazwa',
    color: 'Kolor',
    addEvent: 'Dodaj wydarzenie',
  },
  toast: {
    changed: (day: string, role: string, previous: string, next: string) => `Zmieniono obsadę ${day} · ${role}: ${previous} → ${next}`,
    filled: (role: string, day: string, name: string) => `Obsadzono ${role} ${day}: ${name}`,
    emailBoth: 'E-mail o zmianie dostaną obie osoby.',
    emailOne: (name: string) => `E-mail o dyżurze dostanie ${name}.`,
    violationAudited: 'Naruszenie reguł zapisane w audycie.',
    /** A duty whose cover has ended is tidied up, not announced: the server sends no e-mail. */
    pastDayNoEmail: 'Nikt nie dostaje e-maila o zmianie dyżuru, który już się skończył.',
    openDay: 'Pokaż dzień',
    changedRoles: (day: string, name: string, roles: string) => `Zmieniono obsadę ${day}: ${name} ${roles}`,
    emailMany: (count: number) => `E-mail o zmianie ${pluralFormPl(count, ['dostanie', 'dostaną', 'dostanie'])} ${pluralPl(count, ['osoba', 'osoby', 'osób'])}.`,
    emailsLater: (count: number) => count === 2
      ? 'E-maile do obu osób wyjdą po zamknięciu „Cofnij”.'
      : `E-maile do ${count} osób wyjdą po zamknięciu „Cofnij”.`,
  },
  /** The roles of one day handed over in one correction (P7). */
  staffChange: {
    title: 'Zmiana obsady',
    roles: 'Role do zmiany',
    withAnchor: (anchor: string) => `razem z ${anchor}`,
    heldBy: (name: string) => `dziś: ${name}`,
    unstaffed: 'brak obsady',
    pickRole: 'Wybierz co najmniej jedną rolę.',
    excluded: (role: string) => `${role} niedostępna: jedna osoba nie może mieć obu on-call tego dnia.`,
    lateByPolicy: (holder: string, anchor: string) => `11–19 zaznaczona z polityki, bo ${holder} ma ją razem z ${anchor}.`,
    lateByYou: (anchor: string, anchorHolder: string) => `11–19 zaznaczona przez Ciebie: powiązanie z ${anchor} jej nie niesie, bo ${anchorHolder} jej dziś nie ma.`,
    lateStays: (holder: string) => `11–19 odznaczona: zostaje bez zmian (${holder}).`,
    person: (roles: string) => `Osoba na ${roles}`,
    personNoRole: 'Osoba',
    roleList: (roles: string[]) => roles.join(' i '),
    option: (name: string, roles: string[]) => `${name} · ${roles.join(', ')}`,
    optionOnly: (name: string, takes: string[], missing: string[]) => `${name} · tylko ${takes.join(', ')} (bez ${missing.join(', ')})`,
    optionHolds: (name: string, holds: string[]) => `${name} · ma już ${holds.join(', ')}`,
    notEligible: (name: string, roles: string) => `${name} nie ma uprawnień do ${roles}. Odznacz ${roles} albo wybierz inną osobę.`,
    holds: (name: string, roles: string) => `${name} ma już ${roles}. Odznacz ${roles} albo wybierz inną osobę.`,
    carries: (anchor: string) => `przechodzi razem z ${anchor}`,
    restores: (anchor: string) => `przywraca powiązanie 11–19 z ${anchor}`,
    clean: 'Bez naruszeń reguł twardych po obu zmianach',
    takes: (roles: string) => `przejmuje ${roles}`,
    gives: (roles: string) => `oddaje ${roles}`,
    reason: 'Powód korekty dyżuru, który już się skończył (minimum 10 znaków)',
    saveRoles: (count: number) => `Zmień obsadę (${count} role)`,
    /** The 11–19 row says how it stands to the policy's coupling. */
    tag: {
      coupled: (anchor: string) => `powiązana z ${anchor}`,
      apart: (anchor: string) => `poza powiązaniem z ${anchor}`,
    },
  },
  /** Two people trade one day's PRIMARY and SECONDARY (P6). */
  roleSwap: {
    trigger: 'Zamień miejscami…',
    triggerLabel: (primary: string, secondary: string) => `Zamień miejscami: ${primary} na SECONDARY, ${secondary} na PRIMARY`,
    undo: 'Cofnij zamianę',
    undoLabel: (holders: string) => `Cofnij zamianę: ${holders}`,
    title: 'Zamiana miejscami',
    save: 'Zamień miejscami',
    withAnchor: (anchor: string) => `razem z ${anchor}`,
    unchanged: 'bez zmian',
    carries: (anchor: string) => `Odznaczenie zostawia 11–19 bez zmian i wymaga potwierdzenia reguły powiązania z ${anchor}.`,
    carriesInDraft: 'Odznaczenie zostawia 11–19 bez zmian.',
    notEligible: (to: string) => `${to} nie ma uprawnień do 11–19, więc 11–19 zostaje bez zmian.`,
    refusals: {
      notEligible: (to: string, role: string) => `${to} nie ma tego dnia uprawnień do ${role}, więc tej zamiany nie da się zrobić.`,
      unavailable: (to: string, role: string) => `${to} ma tego dnia wpis niedostępności, więc nie przejmie ${role} i tej zamiany nie da się zrobić.`,
    },
    breaksRules: 'Ta zamiana złamie reguły twarde',
    reason: 'Powód korekty (minimum 10 znaków)',
    roles: (roles: string[]) => roles.join(' i '),
    holder: (name: string, roles: string) => `${name} ${roles}`,
    toast: (day: string, holders: string) => `Zamieniono miejscami ${day}: ${holders}`,
    emailsLater: 'E-maile do obu osób wyjdą po zamknięciu „Cofnij”.',
    undoAction: 'Cofnij',
    undoFailed: 'Nie udało się cofnąć zamiany',
  },
  confirm: {
    breaksRules: 'Ta korekta złamie reguły twarde',
    endsHandover: (from: string, to: string) => `Ta korekta zakończy przekazanie numeru on-call ${from} → ${to}. Numer wróci do osoby na PRIMARY, a obie strony dostaną e-mail.`,
    emptySlot: (name: string) => `Slot był pusty - korekta dokłada dyżur tylko osobie ${name}, nie zdejmuje go nikomu.`,
    save: 'Zapisz zmianę obsady',
  },
}
