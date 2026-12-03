# Moje dyżury i dostępność

Ekran **Moje dyżury** (`/moje`) odpowiada na trzy pytania członka zespołu, w tej
kolejności: kiedy mam dyżur, co zgłosiłem, jak wyglądam na tle zespołu.
Tytułem ekranu jest „Moje dyżury”, a pod nim: kto, w jakiej roli konta, ile
dyżurów w ostatnich 90 dniach i kiedy jest następny. Po prawej są dwie
akcje: **Subskrypcja ICS** i **Poproś o zamianę…** (otwiera
Zamiany z najbliższym dyżurem już wybranym).

Na szerokim ekranie lewa kolumna to dyżury i kalendarz dostępności, prawa to
punkty, zamiany, które Cię dotyczą, i Twój telefon. Na telefonie sekcje idą
jedna pod drugą: dyżury, punkty z przyciskiem **Zgłoś dostępność**,
kalendarz, zamiany, telefon.

## Najbliższe dyżury

Lista dyżurów z najbliższych 60 dni, jeden wiersz na dzień: dzień i rola
(dwie role tego samego dnia są w jednym wierszu, na przykład
`SECONDARY + 11–19`), a pod spodem okno pokrycia, stawka (`1X` albo `2X`) i
kto jeszcze ma tego dnia dyżur (`Secondary: Marek`). Dyżur trwający dziś jest
podświetlony i ma przycisk **Szczegóły** (otwiera ten dzień na Grafiku);
każdy inny ma przycisk **Poproś o zamianę…**, który otwiera ekran Zamiany z tym dyżurem
już wybranym. Dzień, który koliduje ze zgłoszonym „nie mogę” albo „urlop”, ma bursztynową
krawędź i dopisek **kolizja**; kliknięcie go przewija do kalendarza
dostępności otwartego na miesiącu tego dnia. Link **Grafik** w
nagłówku sekcji otwiera macierz z podświetleniem Twojego wiersza.

## Moja dostępność

Dostępność zgłasza się **na kalendarzu miesiąca**, bez formularza z datami.
W nagłówku sekcji jest nazwa miesiąca jako nagłówek kalendarza, ze
strzałkami zmieniającymi miesiąc po obu stronach. Na telefonie wiersz z
miesiącem zostaje przyklejony pod górnym paskiem, gdy przewijasz kalendarz.
Nad kalendarzem wybierasz, jak zaznaczasz (**Zaznaczam jako**): **nie mogę**,
**urlop**, **wolę nie** albo **chętnie**; zdanie pod przełącznikiem mówi, co
znaczy wybrany tryb. Obok jest gumka (**Gumka (usuwa wpis z
dnia)**), piąty tryb zaznaczania, i pole **Powód do kolejnych wpisów** (przy
urlopie **Notatka do urlopu**): najpierw wybierasz, co i
dlaczego, potem zaznaczasz dni. Zmiana trybu czyści to pole, żeby tekst
jednego wpisu nie trafił do innego. Miesiąc jest w adresie strony
(`/moje?miesiac=2026-10`), więc odświeżenie zostawia ten sam kalendarz.

- Kliknięcie dnia zapisuje ten jeden dzień wybranym trybem.
- Przeciągnięcie po dniach zapisuje cały zakres; na komputerze Shift+klik
  domyka zakres od ostatnio zapisanego dnia.
- Na telefonie przeciąganie przewija stronę, więc zakres zaznacza się dwoma
  dotknięciami: pierwsze zaczyna zakres (pod kalendarzem pojawia się ramka
  „Zakres: od 12 paź” z przyciskiem **Anuluj**), drugie domyka go i zapisuje.
  Jeden dzień to dwa dotknięcia tego samego dnia.
- Z klawiatury kalendarz to jeden przystanek klawisza Tab. Strzałki
  przechodzą między dniami (w górę i w dół o tydzień), Home i End na początek
  i koniec tygodnia, PageUp i PageDown zmieniają miesiąc (na ten sam dzień
  albo ostatni dzień krótszego miesiąca), a Enter lub Spacja zapisują dzień wybranym trybem; z
  Shift domykają zakres od ostatnio zapisanego dnia.
- Gumka usuwa zgłoszenie z zaznaczonych dni. Jeżeli wpis obejmował
  więcej dni, pozostałe zostają.
- Zapis jest natychmiastowy; potwierdza go jeden komunikat na cały zakres,
  na przykład „Zapisano: 12 – 16 paź „nie mogę”” z powodem pod spodem
  („powód: szkolenie”, a przy urlopie „notatka: wyjazd”), jeśli go podano. Gdy zapis zastąpił wpis innego
  rodzaju, komunikat to mówi („Zastąpiono: „wolę nie” 14 paź”).
- Komunikat ma przycisk **Cofnij**, aktywny przez 10 sekund; pasek u dołu
  komunikatu pokazuje, ile z tego czasu zostało. Cofnięcie
  przywraca zaznaczone dni do stanu sprzed zapisu: wpisy, które tam były,
  wracają na te dni z rodzajem, powodem albo notatką i autorem, a dni poza zaznaczeniem
  zostają bez zmian. E-maile o zapisie (do osoby, w której imieniu zapisuje
  koordynator, i do koordynatorów o dyżurze) wychodzą dopiero po zamknięciu
  okna „Cofnij”, a po cofnięciu nie wychodzą wcale. Jeśli cofnięcie się nie uda,
  komunikat o tym mówi, a **Cofnij** można kliknąć ponownie.

Pod kalendarzem stoi jedno zdanie o gestach i link **Legenda**, który
wyjaśnia kropkę, obwódkę i litery. Dni już zgłoszone mają kolor trybu i
literę (`N` - nie mogę, `U` - urlop, `W` - wolę nie, `C` - chętnie), a dzień
urlopu także kreskę u dołu; dzień z powodem albo notatką
do urlopu ma w rogu małą ikonę notatki, a sam tekst widać po najechaniu na dzień; na
telefonie pierwsze dotknięcie takiego dnia pokazuje go w ramce „Zakres: od…”. Kropka w
rogu dnia to Twój dyżur. Dni minionych nie da się zaznaczyć, a zdanie pod
kalendarzem mówi dlaczego: „Dni, które minęły, poprawia koordynator.”
Jedynym wyjątkiem jest [urlop dopisany po fakcie](#urlop-dopisany-po-fakcie)
przez koordynatora albo administratora.

Jeśli „nie mogę” albo „urlop” trafia na dzień z dyżurem, dzień dostaje
obwódkę, a po zapisie pod kalendarzem pojawia się ramka, na przykład „W
czasie urlopu masz dyżury: 7, 10 i 11 gru”. Wpis nie zdejmuje dyżuru: jest
Twój, dopóki ktoś go nie przejmie, a koordynatorzy dostają o tym e-mail.
Ramka ma wiersz na każdy taki dzień: datę, role i przycisk **Poproś o
zamianę…**, który otwiera ekran Zamiany z tym dyżurem już wybranym; gdy
prośba o ten dzień już czeka, zamiast przycisku jest jej stan („prośba
wysłana: Anna Kowalska, oczekuje”). Prośba o jedną z dwóch ról dnia jest
podpisana tą rolą, a przycisk zostaje dla drugiej. Gdy najbliższy taki dyżur jest dziś albo
jutro, ramka jest czerwona i każe zadzwonić do koordynatora. Ramka obejmuje
wszystkie nadchodzące kolizje w wyświetlanym miesiącu i znika, gdy żadnej
nie ma.

Urlop obejmuje tylko zaznaczone dni. Po zapisaniu urlopu, który kończy się w
piątek albo zaczyna w poniedziałek, pod kalendarzem jest podpowiedź „Weekend
12 – 13 gru nie jest objęty urlopem”, bo generator może wtedy przydzielić
dyżur. Przycisk **Dodaj weekend do urlopu** wydłuża urlop o te dwa dni.

Urlop i „nie mogę” zapisują się zawsze, także wtedy, gdy przez nie do roli
zostaje za mało osób. Jeśli w któryś dzień do roli, do której masz
uprawnienia, zostaje dokładnie tyle osób, ile trzeba, albo mniej, pod
kalendarzem jest informacja, na przykład „10 – 11 gru urlop ma też Marek
Nowak. Do PRIMARY i SECONDARY zostają wtedy 2 osoby, bez rezerwy.
Koordynatorzy widzą to w grafiku.” Dla dni, na które grafik nie jest jeszcze
ułożony, informacja mówi, ile osób będzie miał generator. Nie musisz nic
robić: to koordynatorzy mają te dni na ekranach Teraz i Grafik. Jak aplikacja
liczy osoby, opisuje sekcja [Ryzyka w zakresie](dyzury.md#ryzyka-w-zakresie).

### Co znaczy który tryb

- **Nie mogę** - reguła **twarda**. Generator nie przydzieli Ci dyżuru w tym
  zakresie. Używaj, gdy jesteś w pracy, ale dyżuru nie weźmiesz, na przykład
  masz zajęte popołudnie.
- **Urlop** - ta sama reguła **twarda**. Używaj, gdy nie ma Cię w pracy cały
  dzień, niezależnie od powodu. Zespół widzi urlop w grafiku jako pasmo w
  Twoim wierszu i w panelu **Urlopy** na ekranie Teraz; aplikacja nie pyta o
  powód ani nie prowadzi akceptacji urlopów.
- **Wolę nie** - preferencja **miękka**. Generator będzie unikał tych dni, ale
  może je przydzielić, jeśli inaczej nie da się obsadzić grafiku albo gdyby
  kosztowało to zbyt wiele równości.
- **Chętnie** - preferencja miękka w drugą stronę.

Siła preferencji miękkich zależy od wagi „Preferencje zespołu” w ustawieniach
generatora. Nie są obietnicą.

### Prywatność powodu

Powód i notatkę do urlopu widzą wyłącznie: Ty, koordynatorzy i administratorzy. Inni członkowie
zespołu widzą w macierzy i w panelu dnia, co zgłosiłeś („nie mogę”, „urlop”,
„wolę nie” albo „chętnie”), ale bez powodu i notatki, i nie mogą tego zmienić. Konta
podglądowe nie widzą dostępności w ogóle. W notatce do urlopu nie wpisuj
powodów zdrowotnych.

## Zgłoszenie w imieniu innej osoby

Koordynator i administrator mają w nagłówku sekcji pole **Osoba**. Po
wybraniu kogoś kalendarz pokazuje dostępność tej osoby i zapisuje wpisy w jej
imieniu (wybrana osoba też jest w adresie strony, jako `osoba=`):

- osoba dostaje o tym powiadomienie,
- może usunąć wpis z dni, które nie minęły,
- operacja trafia do audytu jako „Zgłoszono dostępność (w imieniu)”.

Jeśli „nie mogę” albo „urlop” trafia na dyżur tej osoby, ramka pod
kalendarzem mówi o tym jej imieniem, na przykład „Beata Lis ma w czasie
urlopu dyżur: 9 mar”. Zamiast **Poproś o zamianę…** każdy wiersz ma przycisk
**Pokaż dzień**, który otwiera ten dzień w grafiku, gdzie można zmienić
obsadę.

Jeżeli Twoje konto samo nie jest w rotacji, wybór osoby jest obowiązkowy -
dopóki go nie zrobisz, sekcja pokazuje prośbę „Wybierz osobę” zamiast
kalendarza; pozostałych sekcji ekranu wtedy nie ma.

### Urlop dopisany po fakcie

Koordynator i administrator mogą dopisać urlop na dni, które minęły, i usunąć
go stamtąd, najwyżej 12 miesięcy wstecz, czyli tak daleko, jak sięga okno
[sprawiedliwości](../produkt/sprawiedliwosc.md). W trybie **urlop** dni
minione dają się zaznaczyć; przy gumce otwarte są tylko te dni minione, w
których jest urlop. W pozostałych trybach dni minione zostają zamknięte,
a zakres zaczyna się najwcześniej dziś, także z Shiftem i na telefonie. Pod
kalendarzem stoi o tym zdanie: „Urlop można dopisać albo usunąć gumką także
wstecz, do 12 miesięcy. Pozostałe wpisy tylko od dziś.” Koordynator może tak
poprawić urlop innej osoby albo swój.

- Po zapisie ramka pod kalendarzem mówi, co się zmienia: „Zmieni to
  oczekiwany udział tej osoby w oknie 12 miesięcy.” Dni urlopu, tak jak dni
  „nie mogę”, obniżają oczekiwany udział w raporcie sprawiedliwości i przy
  kolejnym generowaniu.
- Dnia, w którym osoba ma odbyty dyżur, nie da się oznaczyć urlopem.
  Aplikacja odrzuca wtedy cały zapis i podaje pierwszy taki dzień, na
  przykład „18-11-2026: w tym dniu jest odbyty dyżur (PRIMARY). Urlopu nie
  da się tu dopisać. Najpierw popraw obsadę tego dnia w grafiku.”
- Za dni minione nie wychodzi e-mail o kolizji z dyżurem. Osoba, której
  urlop dopisano, dostaje powiadomienie o wpisie w jej imieniu z prośbą, żeby
  w razie niezgodności skontaktowała się z koordynatorem.
- Zespół widzi taki urlop w panelu dnia na Grafiku ze znacznikiem „dopisany
  po fakcie · Anna Kowalska, 2 gru”: kto go wpisał i kiedy. Znacznik bierze
  się z samego wpisu, więc zostaje także wtedy, gdy wpisy audytu wygasną. W
  audycie operacja ma dopisek „dopisany po fakcie”.
- Pomyłkę cofa przycisk **Cofnij** w komunikacie o zapisie, przez 10 sekund,
  a później gumka. Gumka zdejmuje z dni minionych tylko urlop: zaznaczenie,
  które obejmuje też inne wpisy, zostawia je w tych dniach bez zmian. Usunięcie
  urlopu także zmienia oczekiwany udział, o czym mówi komunikat. Osoba, której
  urlop dotyczy, sama dni minionych nie poprawi.

## Kiedy zgłaszać

Dostępność wpływa na grafik tylko wtedy, gdy istnieje **przed** wygenerowaniem
szkicu obejmującego te dni. Zgłoszenie po publikacji nie zmienia grafiku
samo z siebie - trzeba wtedy skorzystać z [zamiany](zamiany.md). Dotyczy to
także urlopu: wpisany na dzień z dyżurem zostawia dyżur u Ciebie, dopóki
ktoś go nie przejmie albo koordynator nie zmieni obsady.

## Moje punkty

Jedna liczba: Twoje odchylenie od sprawiedliwego udziału w punktach za ostatnie
12 miesięcy (na przykład `+0,5`), pod nią pasek dwukierunkowy i werdykt
(**W normie** albo **Poza normą**) z jednym zdaniem w rodzaju „Masz o 0,5
pkt więcej niż Twój sprawiedliwy udział” i podaną normą. Tabela miesięcy pokazuje punkty, liczbę dyżurów i dni
weekendowych; przełącznik **12 mies.** / **Ten miesiąc** zawęża listę (ten miesiąc jest w
adresie strony jako `okres=miesiac`). Link
**Pełny raport sprawiedliwości** prowadzi do ekranu z całym zespołem - jak
liczone są punkty, opisuje [Sprawiedliwość](../produkt/sprawiedliwosc.md).

## Zamiany

Skrót zamian z Twoim udziałem: kto komu oddaje, dzień i rola, a pod spodem,
na kogo zamiana czeka. Prośba skierowana do Ciebie ma przycisk **Zdecyduj**,
który otwiera skrzynkę „Do mnie” na ekranie Zamiany; **Wszystkie** otwiera
cały ekran.

## Mój telefon

Sekcja **Mój telefon** pokazuje numer zapisany na Twoim koncie - ten, który
zalogowane osoby widzą na pasku „Dyżur teraz” i na karcie dyżurnego. Wpisz
numer w dowolnej postaci (`600 100 200`, `48600100200`, `+48 600-100-200`) i
kliknij **Zapisz numer**: aplikacja zapisuje go jako `+48` i dziewięć cyfr i
pokazuje tę postać w polu. Numer zagraniczny nie jest przyjmowany - pole
mówi „Popraw numer”, a osoba w rotacji bez numeru widzi „Wymagany dla osób w
rotacji”. Oba komunikaty pojawiają się dopiero po wyjściu z pola albo przy
zapisie, nie w trakcie pisania. Puste pole usuwa numer.

Przy logowaniu z katalogu (LDAP / Active Directory) administrator może
włączyć pobieranie numeru z katalogu: wypełnia ono tylko puste pole, więc
numer wpisany tu albo przez administratora zostaje, nawet jeśli katalog
zna inny. Kto chce wrócić do numeru z katalogu, wpisuje go.

## Subskrypcja ICS

Przycisk **Subskrypcja ICS** (z ikoną linku, bo nie pobiera pliku) otwiera panel z adresami, które
pokazują **wyłącznie Twoje dyżury**.

1. Wpisz **Nazwę subskrypcji** (na przykład „telefon”) i kliknij
   „Utwórz adres ICS”.
2. Skopiuj adres przyciskiem kopiowania - adres jest pokazywany tylko raz.
3. Dodaj go w aplikacji kalendarza jako subskrypcję adresu internetowego.

Dyżury pojawią się jako wydarzenia całodniowe. Korekty i zatwierdzone zamiany
przychodzą jako **aktualizacje istniejących wpisów**, nie jako nowe.

Adres można odwołać w dowolnym momencie przyciskiem **Odwołaj**. Po potwierdzeniu
przestaje działać natychmiast i nie da się go przywrócić - trzeba utworzyć nowy.
Przełącznik **Pokaż odwołane** pod listą pokazuje także adresy już odwołane.
