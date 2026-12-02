# Model grafiku

## Dzień, rola, slot

Najmniejszą jednostką jest **slot**: jeden dzień i jedna rola. Grafik na 30 dni
to 30 slotów `PRIMARY`, 30 slotów `SECONDARY` i tyle slotów `11–19`, ile w tym
okresie wypada polskich dni roboczych.

Reguły twarde dotyczące slotów:

- Każdy dzień ma dokładnie jednego `PRIMARY` i jednego `SECONDARY`.
- `PRIMARY` i `SECONDARY` tego samego dnia to zawsze **różne osoby**.
- `11–19` występuje **wyłącznie w polskie dni robocze**. W soboty, niedziele i
  dni ustawowo wolne nie jest generowana ani możliwa do dodania ręcznie.
- Obsadzić slot może tylko osoba z ważnym eligibility na tę rolę i ten dzień.
- Osoba ze zgłoszonym „nie mogę” albo „urlop” w danym dniu nie zostanie do niego przydzielona.

## Pokrycie dobowe

Domyślne okna dyżuru w strefie `Europe/Warsaw`:

| Typ dnia | Okno |
| --- | --- |
| dzień roboczy | 19:00-09:00 dnia następnego |
| sobota, niedziela, święto ustawowe | całą dobę |

Zmiana `11–19` obejmuje godziny 11:00-19:00 w dniu roboczym.

## Eligibility

Eligibility to **okres**, nie flaga: rola plus data początku i opcjonalna data
końca. Ta sama osoba może być eligible do `PRIMARY` od stycznia, do `SECONDARY`
od marca, a do `11–19` wcale.

Konsekwencje:

- Osoba wchodząca do rotacji w połowie roku nie ma „długu” za okres sprzed
  eligibility - patrz [Sprawiedliwość](sprawiedliwosc.md).
- Zakończenie eligibility nie kasuje historii; przeszłe dyżury nadal się liczą.
- Osoba bez eligibility do `11–19` nie blokuje roli kotwiczącej.

Rotacja (przynależność do zespołu dyżurowego) jest osobnym okresem: „wejście
od” i opcjonalne „wyjście do”.

## Dostępność

Członek zespołu zgłasza zakresy dat w czterech rodzajach:

| Rodzaj | Etykieta | Siła |
| --- | --- | --- |
| `unavailable` | **Nie mogę** | **reguła twarda** - solver nie obsadzi tego dnia |
| `leave` | **Urlop** | **reguła twarda**, ta sama co „nie mogę” - cały dzień poza pracą |
| `prefer_not` | Wolę nie | preferencja miękka - solver unika, ale może przydzielić |
| `prefer` | Chętnie wezmę | preferencja miękka - solver preferuje |

„Nie mogę” i „urlop” blokują dyżur tak samo: w generatorze, przy korekcie,
zamianie i publikacji, i tak samo obniżają oczekiwany udział w raporcie
sprawiedliwości. Są osobnymi wpisami, bo znaczą co innego dla zespołu: „nie
mogę” to ograniczenie w dniu pracy, a urlop to dzień nieobecności, który
zespół widzi w grafiku. Urlop to zawsze całe dni; aplikacja nie prowadzi
akceptacji, limitów ani rodzajów urlopu.

Dni, które minęły, są dla wpisów dostępności zamknięte. Jedyny wyjątek to
urlop poprawiany po fakcie: koordynator albo administrator może go wpisać
dowolnej osobie i sobie, najwyżej 12 miesięcy wstecz, o ile osoba nie ma w
tych dniach odbytego dyżuru, i może go z takich dni usunąć. Zespół widzi przy
dopisanym urlopie, kto go dopisał i kiedy.

Powód, a przy urlopie notatka, jest opcjonalny i prywatny: widzi go autor wpisu oraz koordynator i
administrator. Koordynator i administrator mogą zgłosić dostępność w imieniu
innej osoby; osoba dostaje o tym powiadomienie i może usunąć wpis z dni, które
nie minęły.

## Dni wolne i stawka 2X

Kalendarz polskich świąt pochodzi z biblioteki `holidays` i jest ten sam dla
solvera, raportu sprawiedliwości i raportu miesięcznego - nie ma dwóch definicji
świąt, które mogłyby się rozjechać.

- Dzień roboczy = **1 punkt (X)**.
- Sobota, niedziela lub święto ustawowe = **2 punkty (2X)**.
- Mnożniki **nie kumulują się**: święto w sobotę to nadal 2X, nie 4X.
- Święto przypadające w weekend liczy się raz. W raporcie miesięcznym trafia do
  kategorii weekendu, w soczewkach sprawiedliwości weekend i święto nigdy nie
  liczą tego samego dnia dwa razy.

Weekendy i bloki świąteczne są regułą twardą bloku: solver przydziela cały blok
jednej osobie w danej roli. Podzielić blok można tylko ręcznie - korektą
koordynatora albo zamianą po publikacji.

## Rozrzedzanie dyżurów

W trybie dziennym i hybrydowym:

- najwyżej **3 dyżury on-call w dowolnych 7 kolejnych dniach** dla jednej osoby,
- minimum **2 dni przerwy** po serii co najmniej dwóch dni,
- drugi dyżur tej samej osoby w tym samym tygodniu ISO jest dodatkowo miękko
  karany.

Te reguły **nie obowiązują w trybie tygodniowym** - tydzień u jednej osoby
byłby wtedy nie do obsadzenia. Jeżeli obsada i nieobecności uniemożliwiają
spełnienie reguł rozrzedzania, solver zawiesza je, układa szkic według
pozostałych reguł i pokazuje jawne ostrzeżenie zamiast milczeć.

## Powiązanie zmiany 11–19

Ustawienie „Powiązanie 11–19” ma trzy wartości:

| Wartość | Znaczenie |
| --- | --- |
| Ta sama osoba co `SECONDARY` | domyślne |
| Ta sama osoba co `PRIMARY` | |
| Niezależnie od on-call | `11–19` bilansowane jak osobna rola |

Dla osoby eligible do obu ról zgodność jest **twarda**. Osoba bez eligibility
do `11–19` nie blokuje roli kotwiczącej - odstępstwo jest karane miękko i
widoczne w wyniku generatora. Twarda niedostępność i eligibility zawsze mają
pierwszeństwo przed powiązaniem.

## Wydarzenia kalendarza

Administrator może nanieść na macierz wydarzenia informacyjne (nazwa, zakres
dat, kolor). Są wyłącznie oznaczeniem wizualnym: **nie zmieniają grafiku,
stawek ani raportów** i nie wpływają na solver.

## Korekty i zamiany po publikacji

- **Korekta koordynatora (override)** - koordynator lub administrator zmienia
  przydział bez zgody zastępcy i bez dodatkowego kroku akceptacji. Zapisuje
  override, korzysta z wersjonowania i dotyczy wyłącznie wybranego dnia: jednej
  roli albo dwóch ról dla jednej osoby (np. SECONDARY i 11–19), nigdy PRIMARY i
  SECONDARY razem. Reguły twarde są sprawdzane przed zapisem, ale nie
  blokują korekty bezwarunkowo: w sytuacji awaryjnej koordynator może je
  **świadomie** złamać. Korekta łamiąca regułę twardą przechodzi tylko z jawnym
  potwierdzeniem - w API polem `acknowledge_rule_violations: true`; bez niego
  (albo z `false`) żądanie kończy się odpowiedzią `409` z listą naruszeń i
  niczego nie zmienia. Potwierdzone naruszenie trafia do dziennika audytu jako
  „świadome naruszenie reguł” wraz z identyfikatorami reguł. Tak samo działa
  korekta wsadowa przy zakończeniu rotacji.
- **Zamiana (swap)** - wniosek członka zespołu, który wymaga zgody zastępcy, a
  gdy zespół tego wymaga - także zatwierdzenia koordynatora (przełącznik opisany
  w [Zamiany](../uzytkownik/zamiany.md#zatwierdzenie-koordynatora)). Może objąć
  jedną rolę i dzień, obie role dnia, zakres albo cały tydzień. Wpisanie zamiany
  do grafiku tworzy override i **nie regeneruje pozostałych dni**, a punkty
  trafiają do osoby faktycznie dyżurującej. Zamiana może świadomie złamać
  reguły odpoczynku i powiązania 11–19 (`max_consecutive`, `three_in_seven`,
  `rest_after_run`, `late_shift_anchor`): wnioskodawca, zastępca i - gdy
  zatwierdza - koordynator potwierdzają to każdy z osobna polem
  `acknowledge_rule_violations: true` (powód jest opcjonalny); bez
  potwierdzenia żądanie kończy się odpowiedzią `409` z listą naruszeń.
  Pozostałe reguły twarde blokują zamianę bezwarunkowo. Przebieg opisuje
  [Zamiana łamiąca reguły](../uzytkownik/zamiany.md#zamiana-łamiąca-reguły).
  Prośba może też wskazać dyżur zastępcy brany w zamian (w API pole
  `in_return`): oba kierunki są wtedy sprawdzane jako jeden ruch, decyduje o
  nich jedna akceptacja i jedno zatwierdzenie, a do grafiku trafiają razem,
  także gdy należą do dwóch publikacji. Opisuje to
  [Wymiana dyżur za dyżur](../uzytkownik/zamiany.md#wymiana-dyżur-za-dyżur).

Publikacja nowego grafiku jest serializowana w bazie, sprawdza pełne pokrycie i
zastępuje tylko te opublikowane grafiki, które w całości mieszczą się w nowym
zakresie. Częściowe nakładanie rozstrzyga się per slot, a pokrycie poza nowym
zakresem zostaje zachowane.
