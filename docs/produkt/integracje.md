# Integracje

## Powiadomienia e-mail

Zdarzenia cyklu zamian, publikacje grafiku, korekty koordynatora,
powiadomienia o rozpoczęciu dyżuru i wiadomość dla koordynatorów z dni roboczych
**zapisują wiersz w tabeli `notification_outbox` w tej samej transakcji co
zmiana biznesowa**. Osobny
proces roboczy opróżnia kolejkę z wykładniczym wycofaniem i dostarcza wiadomości
przez dostawców kanałów.

Konsekwencje tego kształtu:

- Powiadomienie nie może „zniknąć” przy awarii poczty - zostaje w kolejce.
- Zmiana biznesowa nie może się udać, a powiadomienie nie powstać (ani odwrotnie).
- Kanał jest punktem rozszerzenia: dziś `email`, kolejne kanały wpinają się w tę
  samą kolejkę bez dotykania logiki biznesowej.

Dostarczanie jest **co najmniej raz**. Proces roboczy zajmuje partię pod
dzierżawą, wysyła każdą wiadomość bez otwartej transakcji i zapisuje każdy wynik
osobno, więc proces, który zginie w trakcie, powtórzy najwyżej jedną wiadomość -
nigdy całą partię. Każda wiadomość niesie identyfikator wiersza kolejki jako
stabilny klucz idempotencji, który dostawca SMTP wydaje jako stałe `Message-ID`,
więc powtórka jest rozpoznawalna jako ta sama wiadomość.

Serwer SMTP jest **usługą zewnętrzną** - projekt nie hostuje poczty. Bez
skonfigurowanego hosta SMTP wiadomości są oznaczane jako `skipped` z powodem
zapisanym w kolejce. Aplikacja wysyła z logowaniem albo bez niego, przez
przekaźnik, który ufa jej nazwie z EHLO, patrz
[Serwer SMTP](../wdrozenie/uruchomienie.md#serwer-smtp).

Każda wiadomość wychodzi w dwóch wersjach naraz (`multipart/alternative`):
jako zwykły tekst, który mówi wszystko sam, i jako HTML w jasnym motywie
aplikacji - z tym samym oznaczeniem ról (PRIMARY, SECONDARY, 11–19), tymi
samymi kolorami i datami w postaci `czw 24-09-2026`, jaką pokazują ekrany.
Wersja HTML jest pisana pod Outlook 365: układ na tabelach, style wpisane w
elementy, bez czcionek webowych i przezroczystości. Jedyny obrazek, logo w
nagłówku, podróżuje w samej wiadomości (obraz osadzony, `cid:`), więc widać je
także poza siecią instalacji i nie ma go na liście załączników. Nazwa i
podtytuł w nagłówku wiadomości pochodzą z `ONCALL_APP_NAME` i
`ONCALL_APP_SUBTITLE`, a przyciski prowadzą pod `ONCALL_PUBLIC_BASE_URL`.

Korekta koordynatora - pojedyncza albo wsadowa (np. przy zakończeniu rotacji) -
powiadamia obie strony każdego przepisanego slotu: osobę zdejmowaną i
przejmującą. Przy korekcie wsadowej każda osoba dostaje jedną wiadomość z listą
wyłącznie tych slotów, które oddała albo przejęła, oraz z powodem korekty.
Zamiana miejscami PRIMARY i SECONDARY jednego dnia przychodzi jako wiadomość
„Zamiana ról” z obsadą dnia po zamianie, a powód zawiera tylko wtedy, gdy go
podano. Korekta kilku ról jednego dnia (np. SECONDARY i 11–19 dla jednej
osoby) przychodzi jak pojedyncza: jedna wiadomość „Zmiana przydziału” dla
każdej osoby, z listą tylko jej slotów.

Wiadomości o korekcie wychodzą 10 sekund po niej; sama zmiana grafiku i wpis
audytu powstają od razu. Korekta odwrotna (przywrócenie poprzedniej osoby)
anuluje każdą wiadomość o pierwszej korekcie, która jeszcze nie wyszła; kto ją
już dostał, dostaje też wiadomość o korekcie odwrotnej. Po tym czasie treść i
adresaci są takie jak bez opóźnienia. Długość opóźnienia podaje
`/api/v1/config` (`undo_window_seconds`).

Prośba o zamianę czeka tak samo: wiadomość do zastępcy wychodzi 10 sekund po
wysłaniu prośby. Wycofanie prośby, zanim wiadomość wyszła, anuluje ją i nie
wysyła zastępcy wiadomości o wycofaniu; później zastępca dostaje obie. Tak samo
jest, gdy prośbę wycofuje publikacja nowego grafiku; wnioskodawca dostaje
wiadomość o wycofaniu zawsze.

Wiadomość o publikacji grafiku dostaje każda osoba z zespołu aktywna w jego
zakresie. Wymienia wyłącznie jej własne dyżury (dzień i rola) albo mówi, że w
tym grafiku nie ma żadnego, i prowadzi do ekranu **Moje dyżury** (`/moje`).

Kto zaczyna dyżur w którejkolwiek roli - PRIMARY, SECONDARY albo 11–19 -
dostaje dwie wiadomości o godzinie `ONCALL_HANDOVER_REMINDER_HOUR` (czasu
warszawskiego, domyślnie 9): zapowiedź w ostatni polski dzień roboczy przed
pierwszym dniem dyżuru i przypomnienie w sam pierwszy dzień. Dyżur zaczynający
się w poniedziałek albo w weekend zapowiada więc piątek, a zaczynający się po
święcie - ostatni dzień roboczy przed nim. Osoba oddająca dyżur nie dostaje
o tym wiadomości.

Kolejne dni tej samej roli u tej samej osoby to jeden dyżur: wiadomości
przychodzą tylko na jego początku i podają jego ostatni dzień. Dla 11–19
weekendy i święta, w które tej zmiany nie ma, nie przerywają ciągłości.
Przejście z PRIMARY na SECONDARY zaczyna nowy dyżur, a więc kolejną zapowiedź
i przypomnienie. Role, które ta sama osoba zaczyna tego samego dnia (np.
SECONDARY i 11–19), są w jednej wiadomości, każda z własnym ostatnim dniem.

Gdy wśród zaczynanych ról jest PRIMARY, przypomnienie z pierwszego dnia prosi
o przełączenie numeru on-call, a jeśli ustawiono `ONCALL_SWITCH_URL`, jego
przycisk prowadzi na stronę przełączania. Gdy automatyczne przekierowanie
przez Orange WCO działa w trybie `live`, to przypomnienie wychodzi dopiero
wtedy, gdy proces roboczy odczyta z WCO numer tej osoby na ten dzień, i
zamiast prośby potwierdza przełączenie: „Numer on-call został przełączony na
Twój telefon +48 500 *** 500 o 09:00”, z numerem zamaskowanym jak w alarmach
i godziną potwierdzenia przez WCO. Gdy przełączenie zawiedzie, przypomnienie
czeka, aż uda się tego dnia (po ponowieniu, po nowym haśle albo po ręcznym
przełączeniu w panelu WCO), a osoba dostaje w tym czasie alarm; dzień bez
przełączenia mija bez przypomnienia. Korekta zmieniająca PRIMARY mówi w tym
trybie, że numer przełącza się sam, a osoba obejmująca dyżur dostaje zwykłe
przypomnienie z pierwszego dnia dyżuru; korekta nie wysyła osobnego
potwierdzenia. Każda z dwóch wiadomości wychodzi do osoby najwyżej raz, więc
kolejne przebiegi procesu roboczego w ciągu dnia niczego nie dublują.

Każdy koordynator i administrator dostaje w każdy polski dzień roboczy,
o godzinie `ONCALL_COORDINATOR_DIGEST_HOUR` (czasu warszawskiego, domyślnie 8),
wiadomość „Dyżury na dziś”: kto ma dziś PRIMARY, SECONDARY i 11–19, bez
numerów telefonów. Nie da się z niej zrezygnować. Gdy po tym dniu następują dni
wolne od pracy - weekend, święto - wiadomość obejmuje także je, dzień po dniu,
aż do następnego dnia roboczego: piątkowa mówi o piątku, sobocie i niedzieli,
a czwartkowa przed świątecznym piątkiem o czterech dniach. Ma wtedy temat
w rodzaju „Dyżury od 9 do 11 października” i dopisek, że grafik na kolejne dni
może się jeszcze zmienić. W dzień wolny od pracy wiadomość nie wychodzi,
także zaległa. Rola, której nikt nie ma, jest opisana jako „brak obsady”,
a 11–19 w dzień wolny od pracy jako „brak dyżuru (dzień wolny)”. Gdy na te dni
nie ma opublikowanego grafiku, wiadomość i tak wychodzi i mówi o tym wprost.
Jeśli proces roboczy nie działał o tej godzinie, wiadomość wychodzi później
tego samego dnia roboczego; każda osoba dostaje ją najwyżej raz w danym dniu
roboczym, także koordynator dodany już po tej godzinie. Bez
skonfigurowanego hosta SMTP ta wiadomość w ogóle nie trafia do kolejki, więc
po włączeniu poczty nie wychodzą zaległe wiadomości z minionych dni.

Wiadomość mówi też o urlopach, jeśli jakieś są. Dyżur osoby, która w dniu
dyżuru ma wpisany urlop, ma przy nazwisku dopisek „(na urlopie, bez
zastępstwa)”. Gdy dotyczy to dzisiejszego dyżuru, osobne zdanie prosi o zmianę:
„Marek Nowak ma dziś SECONDARY i 11–19 i jest na urlopie. Zmień obsadę.” Dalej
wiadomość wymienia osoby, które są dziś na urlopie, z ostatnim dniem urlopu
(„Na urlopie: Marek Nowak (do pt 11 gru).”), oraz dyżury osób na urlopie
w najbliższych 7 dniach. O urlopie mówi tylko tyle, że jest - bez notatki. Wpis
„nie mogę” niczego w tej wiadomości nie zmienia, a bez urlopów nie ma w niej
żadnego z tych zdań ani dopisków.

## Przełączanie numeru on-call (Orange WCO)

Numer on-call jest przekierowywany w centrali Orange WCO na telefon osoby,
która ma dyżur PRIMARY. Proces roboczy co kilka sekund porównuje numer
wynikający z grafiku z numerem, który WCO potwierdziło ostatnio, i zmienia
go, gdy się różnią. Dzień dyżuru zmienia się o godzinie przypomnienia o
dyżurze (`ONCALL_HANDOVER_REMINDER_HOUR`, domyślnie 9 czasu warszawskiego):
przed nią numer należy do wczorajszej osoby na PRIMARY, od niej do
dzisiejszej, więc przełączenie następuje w tej samej minucie co
przypomnienie „masz dziś dyżur”, które w tym trybie je potwierdza, a korekta
albo zamiana w ciągu dnia zmienia numer przy najbliższym przebiegu.

Źródłem numeru jest telefon z konta osoby (`+48` i dziewięć cyfr), wysyłany
do WCO bez zmian. Dane konta WCO (adres, numer centrali, login,
identyfikator użytkownika WCO, hasło) i tryb (wyłączone, próbny, włączone)
ustawia administrator na ekranie
[Przełączanie numeru](../uzytkownik/administracja.md#przełączanie-numeru-przelaczanie-administrator).
Hasło leży w bazie zaszyfrowane kluczem `ONCALL_SECRETS_KEY`; bez klucza
funkcji nie da się włączyć. Tryb próbny loguje się, odczytuje numer i
zapisuje w audycie, co by ustawił, ale niczego w WCO nie zmienia - to brama
przed włączeniem.

Gdy WCO zgłosi wygaśnięcie hasła, proces w trybie włączonym sam ustawia nowe
(20 znaków, cztery klasy znaków), zapisując je najpierw jako oczekujące, a
dopiero po udanym logowaniu nim jako bieżące, więc przerwany przebieg nigdy
nie zostawia WCO z hasłem, którego aplikacja nie zna. Gdy WCO odrzuci każde
zapisane hasło, proces przestaje się logować do czasu wpisania nowego hasła
przez administratora, żeby nie zablokować konta WCO.

Niepowodzenia: błąd trwały (odrzucone logowanie, odrzucona zmiana numeru,
brak osoby na PRIMARY, brak numeru) od razu, a przejściowy (sieć, błąd
serwera) po 10 minutach prób wysyła e-mail „Numer on-call” do aktywnych
koordynatorów i administratorów oraz do osoby na PRIMARY (w czasie
przekazania także do przejmującego), raz dziennie na cel: kto ma odbierać, na co WCO przekierowuje, co zawiodło i co zrobić. Gdy
przełączenie uda się po alarmie, koordynatorzy i administratorzy dostają
krótką wiadomość o powrocie. W trybie próbnym alarmy nie wychodzą. Żadna
wiadomość, wpis audytu ani stan nie zawiera hasła, ciasteczek ani treści
odpowiedzi WCO, tylko nazwę wywołania i kod HTTP.

### Przekazanie numeru w obrębie pary

Celem przełączania nie musi być PRIMARY: osoba na PRIMARY, osoba na SECONDARY
tego samego dnia albo koordynator lub administrator może przekazać numer
SECONDARY na kilka godzin ([Przekazanie
numeru](../uzytkownik/dyzury.md#przekazanie-numeru)). Przekazanie jest
osobnym wierszem (`forwarding_handovers`), a nie ręczną zmianą w WCO, więc
proces roboczy nie nadpisuje go przy następnym przebiegu: cel wynikający z
grafiku czyta aktywne przekazanie i, dopóki trwa, wskazuje przejmującego.
Najwyżej jedno przekazanie jest aktywne naraz.

- **Tryby.** Przekazanie istnieje tylko w trybie **Włączone** i **Próbny**.
  W trybie **Wyłączone** interfejs nie pokazuje ani znacznika, ani
  przycisków, a żądanie dostaje odpowiedź 409 z komunikatem. W trybie **Próbny**
  przekazanie jest zapisane i widoczne, ale WCO nie jest zmieniane.
- **Koniec.** Przekazanie kończy się samo po upływie wybranej godziny (nie
  później niż o godzinie przypomnienia, gdy numer i tak przechodzi na nowego
  PRIMARY), ręcznie (para, koordynator, administrator; w trybie
  **Wyłączone** tylko przez API, bo interfejs nie pokazuje przycisku) albo
  przez zmianę grafiku. Żadnego z tych powrotów nie
  trzeba osobno uruchamiać: proces porównuje cel ze stanem WCO jak zawsze.
- **Zmiana grafiku.** Korekta lub zamiana, która zmienia, kto ma PRIMARY albo
  SECONDARY dnia, także zamiana tych dwóch ról między sobą, kończy przekazanie z powodem „zmiana grafiku” i wysyła
  e-mail „Przekazanie numeru on-call zakończone przez korektę grafiku” do obu
  stron, z informacją, kto ma teraz PRIMARY. Wcześniej sprawdzenie korekty
  zwraca ostrzeżenie dla ramki w panelu dnia.
- **E-maile.** Poza tym jednym nie wychodzi żaden e-mail o przekazaniu, także
  przy powodzeniu. Alarm „Numer on-call” o niepowodzeniu idzie w czasie
  przekazania, oprócz koordynatorów, administratorów i osoby na PRIMARY, także
  do przejmującego, z jego nazwiskiem w faktach.
- **Uprawnienia i stan.** Trzy punkty końcowe poza `/admin`:
  `POST /api/v1/forwarding/handover`, `DELETE /api/v1/forwarding/handover/{id}`
  i `GET /api/v1/forwarding/now`. Pierwsze dwa serwer
  dopuszcza dla strony pary dnia albo koordynatora ([Role i
  dostęp](role-i-dostep.md#przekazanie-numeru-on-call)); trzeci odpowiada
  każdej roli i sesji z linku podglądowego, bez numerów telefonów.

Połączenie z WCO jest zawsze weryfikowane; firmowe CA dochodzi z pliku
`ONCALL_CA_FILE` ([Uruchomienie](../wdrozenie/uruchomienie.md#plik-ca)).
Historia jest w audycie pod akcjami `forwarding.*` (przełączono,
niepowodzenie, pominięto, zmiana hasła, odsłonięcie hasła, sprawdzenie
połączenia, zmiana ustawień, przekazanie numeru i jego zakończenie), a bieżący stan pokazuje ekran administratora.
Wpisy audytu podlegają retencji, dlatego stan potrzebny na zawsze leży na
własnych wierszach. Gdy automat zawiedzie, administrator odsłania hasło WCO
i przełącza numer sam: [Ręczne przełączenie
numeru](../uzytkownik/administracja.md#ręczne-przełączenie-numeru).

## Kanały ICS

Aplikacje kalendarzowe subskrybują odwoływalne adresy tokenowe pod `/calendar`.

| Kanał | Kto tworzy | Zawartość |
| --- | --- | --- |
| osobisty | członek zespołu (sekcja „Subskrypcja ICS” na ekranie „Moje dyżury”) | wyłącznie własne dyżury |
| dla linku podglądowego | administrator | grafik przycięty do zakresu i ważności linku |

Dyżury są wydarzeniami całodniowymi, a **wersja grafiku jest numerem sekwencji
wydarzenia**, więc aplikacje kalendarzowe widzą korekty i zamiany jako
aktualizacje istniejącego wpisu, a nie jako nowe wpisy.

Kanał można odwołać w dowolnym momencie; adres przestaje działać natychmiast.

## Linki podglądowe

Opisane w [Role i dostęp](role-i-dostep.md#dostęp-czasowy-bez-konta): link
związany z odbiorcą, zakresem dat i wygaśnięciem do 30 dni, wymieniany na
ograniczoną sesję podglądową.

## Import historii

Koordynator i administrator wgrywają CSV w kodowaniu UTF-8 (do 5000 wierszy).

Wymagane kolumny:

| Kolumna | Format | Uwagi |
| --- | --- | --- |
| `service_date` | `RRRR-MM-DD` | data dyżuru |
| `role` | `primary`, `secondary`, `late_shift` | `late_shift` tylko w polskie dni robocze |
| `assignee_name` | dokładna nazwa wyświetlana osoby | musi istnieć w zespole |

Podgląd przed importem wykrywa duplikaty slotów, nieznane osoby i konflikty.
Gotowy przykład leży w `examples/history.csv`, a
szablon do pobrania jest na ekranie importu.

Import zasila historię, z której liczą sprawiedliwość i generator, więc jest to
sposób na uruchomienie aplikacji z sensownym bilansem od pierwszego dnia.

## Raport miesięczny dla kadr

Koordynator i administrator pobierają CSV za wybrany miesiąc. Jeden wiersz to
jedna osoba. Kodowanie UTF-8 z BOM, układ kolumn stabilny i wersjonowalny:

| Kolumna | Znaczenie |
| --- | --- |
| `miesiac` | miesiąc rozliczenia (`RRRR-MM`) |
| `osoba` | nazwa wyświetlana |
| `primary_dni_robocze` | dyżury `PRIMARY` w zwykłe dni robocze |
| `primary_weekendy` | dyżury `PRIMARY` w soboty i niedziele |
| `primary_swieta` | dyżury `PRIMARY` w święta ustawowe |
| `secondary_dni_robocze` | jak wyżej, dla `SECONDARY` |
| `secondary_weekendy` | |
| `secondary_swieta` | |
| `oncall_dni_robocze_razem` | suma on-call w dni robocze |
| `oncall_weekendy_razem` | suma on-call w weekendy |
| `oncall_swieta_razem` | suma on-call w święta |
| `oncall_weekendy_swieta_razem` | dni dyżurowe w weekendy i święta razem (`PRIMARY` + `SECONDARY`) |
| `oncall_dni_razem` | wszystkie dni dyżurowe (`PRIMARY` + `SECONDARY`, w dni robocze oraz w weekendy i święta) |
| `zmiany_11_19` | liczba roboczych zmian `11–19` |
| `primary_punkty` | punkty za `PRIMARY` (X / 2X) |
| `secondary_punkty` | punkty za `SECONDARY` |
| `punkty_razem` | suma punktów |

Dzień dyżurowy to jeden dyżur `PRIMARY` lub `SECONDARY`; zmiany `11–19` nie są
dniami dyżurowymi i mają tylko własną kolumnę. Każdy slot jest liczony z
efektywnej wersji grafiku, po override'ach i zamianach. Święto przypadające w
sobotę lub niedzielę jest liczone raz, jako weekend. Ekran ostrzega, gdy opublikowany grafik nie pokrywa całego miesiąca,
i podaje, ile dni pokrywa.

Przyszłe formaty (XLSX, Word) mają korzystać z tego samego modelu raportowego, a
nie z osobnej logiki liczenia.

## API dostępności i reguł

`PUT /api/v1/availability/me/range` zapisuje jednym żądaniem malowanie zakresu dostępności zalogowanej osoby.
Koordynator używa równoważnego `PUT /api/v1/availability/members/{member_id}/range`, aby działać w imieniu członka rotacji.
Treść zawiera `starts_on`, `ends_on`, opcjonalne `note` i `kind`: `unavailable`, `leave`, `prefer_not`, `prefer` albo `null`, gdy zakres ma zostać wyczyszczony.
Serwer przycina zachodzące wpisy do części poza zakresem i zapisuje usunięcia, zachowane części oraz nowy wpis w jednej transakcji.
Zachowane części, także te sprzed dzisiaj, zachowują autora i notatkę i nie wysyłają ponownie powiadomień; powiadomienia i audyt dotyczą tylko zmienionych dni.
Błąd dowolnej części wycofuje całą operację.
Żądanie, które zmieniłoby zamknięty dzień miniony, dostaje `422`, a urlop na dzień z odbytym dyżurem tej osoby `409`; kto i jak daleko wstecz może dopisać albo usunąć urlop, opisuje [Urlop dopisany po fakcie](../uzytkownik/dostepnosc.md#urlop-dopisany-po-fakcie).
Czyszczenie (`kind: null`) omija dni, do których nie sięga: koordynatorowi zdejmuje z dni minionych tylko urlop, a zakres członka zespołu, który sięga dziś albo dalej, czyści od dziś.
Treść może też nieść `undo_id`, identyfikator UUID nadany przez klienta: serwer zapamiętuje wtedy, co zakres zawierał, a e-maile tego zapisu czekają na koniec okna „Cofnij” (`undo_window_seconds`).
`POST /api/v1/availability/me/range/undo/{undo_id}` (dla koordynatora `POST /api/v1/availability/members/{member_id}/range/undo/{undo_id}`) jednym żądaniem przywraca zakres do stanu sprzed zapisu: wpisy wracają z autorem i notatką, dni poza zakresem zostają bez zmian, a e-maile zapisu, które jeszcze czekają, nie wychodzą.
Cofnąć może tylko konto, które zapisało zakres, i tylko raz, a członek zespołu tylko wtedy, gdy nie zmieniłoby to dnia, który już minął; w innym razie odpowiedź to `404`.
Dotychczasowe punkty `POST` i `DELETE` pozostają dostępne dla starszych klientów; dni minione zamyka w nich ta sama reguła, a `DELETE` wpisu, który zaczął się przed dziś, usuwa tylko koordynator i tylko urlop.

Przed korektą grafiku klient może pobrać naruszenia reguł twardych bez zmiany danych.
`POST /api/v1/calendar/override/check` sprawdza pojedynczy slot, a `POST /api/v1/calendar/override/batch/check` listę `batches`: wsad `assignments` dla każdego grafiku, którego dotyczy jedna decyzja.
Wsady są sprawdzane razem, więc wynik obejmuje też regułę łamaną na styku dwóch grafików, np. więcej niż trzy dyżury z rzędu.
Oba niczego nie zapisują i zwracają obiekt z polami `violations`, listą naruszeń, oraz `ends_handover`: przekazanie numeru on-call, które korekta zakończyłaby, bo dotyka PRIMARY albo SECONDARY dnia tego przekazania, albo `null`.
Punkty zapisu sprawdzają reguły ponownie, dlatego świadome naruszenie nadal wymaga `acknowledge_rule_violations: true`.
`POST /api/v1/calendar/override/batch/impact` przyjmuje jeden wsad (`schedule_id`, `assignments`) i również niczego nie zapisuje: zwraca w `members` bilans punktów przed zmianą i po niej każdej osoby, której wsad daje albo zabiera slot, najpierw przejmujących.
Wsad `POST /api/v1/calendar/override/batch` z `kind: multi_role` zapisuje role jednego dnia jako jedną korektę: powód jest potrzebny tylko wtedy, gdy któryś z dyżurów już się skończył, PRIMARY i SECONDARY nie zmieniają się w nim razem, a pusty slot grafiku można nim obsadzić.
Korekta szkicu `POST /api/v1/scheduling/{schedule_id}/override` przyjmuje `service_date` i listę `assignments` (`role`, `replacement_member_id`, każda rola raz): jedna osoba dostaje jedną albo kilka ról dnia albo dwie osoby zamieniają się miejscami, w jednej wersji szkicu i jednym wpisie audytu; to, czy ktoś ma oba on-call, ocenia stan po wszystkich zmianach. Odpowiedź to szkic taki jak przy odczycie `GET /api/v1/scheduling/{schedule_id}`, z ostrzeżeniami `warnings` dla wszystkich osób, nie tylko dla tych z korekty.
Wszystkie żądania zmieniające i sprawdzające decyzję wymagają zalogowanej sesji, właściwej roli oraz tokenu CSRF.

## Audyt

Istotne operacje - logowania i nieudane logowania, zmiany dostępności, cykl
zamian, generowanie szkiców, publikacje, korekty, zmiany polityki, importy
historii, linki i kanały, administracja kontami - są zapisywane w tabeli
`audit_events` **w tej samej transakcji co sama zmiana**.

Logowanie przez SSO zapisuje zwykłe „Logowanie” (`auth.login`, w szczegółach
`via=sso`), a odmowy - „Odrzucono logowanie SSO” (`auth.sso_rejected`) i „SSO
niedostępne” (`auth.sso_unavailable`, powtórzenia w ciągu 5 minut trafiają do
jednego wpisu z licznikiem); wszystkie trzy podlegają retencji zwykłych
logowań. Patrz [Logowanie przez SSO](../wdrozenie/sso.md#diagnostyka).

Etykieta aktora jest zdenormalizowana, więc ślad przetrwa usunięcie konta i
opisze także aktorów niebędących użytkownikami, na przykład link podglądowy.
Administrator przegląda i filtruje dziennik na ekranie „Audyt”, a wynik filtra
może wyeksportować do CSV.

Dziennik nie rośnie bez końca: proces roboczy usuwa wpisy o operacjach
starsze niż `ONCALL_RETENTION_AUDIT_DAYS` (domyślnie 365 dni) oraz zwykłe
logowania i nieudane próby starsze niż `ONCALL_RETENTION_LOGIN_AUDIT_DAYS`
(domyślnie 90 dni). Wpisy o korektach grafiku podlegają temu samemu
terminowi, bo kogo zastąpiła korekta, ponowna publikacja odczytuje z samego
dyżuru, a nie z dziennika. Ekran „Audyt”
pokazuje obowiązujące czasy; pozostałe tabele i ustawienia opisuje
[Retencja danych](../wdrozenie/uruchomienie.md#retencja-danych).

## Metryki procesu roboczego

Proces roboczy raportuje na własnym loggerze `oncall.metrics`, jeden rekord
logfmt na pomiar. Nic z tego nie trafia do bazy, a proces API nie emituje
żadnego z tych rekordów - wartość tych liczb jest wartością logów procesu
roboczego, więc warto je zbierać.

| Rekord | Pola |
| --- | --- |
| `queue` | `queued`, `running`, `oldest_queued_seconds`, `stalest_running_seconds` |
| `outbox` | `eligible`, `oldest_eligible_seconds`, `retrying`, `attempts_max`, `waiting`, `dead` |
| `generation` | `run`, `outcome`, `queued_seconds`, `run_seconds` |
| `generation_abandoned` | `runs` - ile uruchomień zwolniono po procesie, który zginął (ostrzeżenie) |
| `retention` | `audit`, `logins`, `outbox`, `runs`, `sessions`, `tokens`, `snapshots` - ile wierszy usunął przebieg; `capped` - ile tabel doszło do limitu paczek i ma jeszcze zaległość; `seconds` |
| `forwarding` | `outcome` (`applied`, `unchanged`, `failed`, `skipped_no_primary`, `skipped_no_phone`, `dry_run`), `rotated` - `1`, gdy przebieg zmienił wygasłe hasło Orange WCO; `seconds`, `attempts` - kolejne nieudane próby; przebieg, który nic nie zrobił, nie emituje rekordu |

`queue` i `outbox` są próbkowane na zegarze (`ONCALL_METRICS_INTERVAL_SECONDS`,
domyślnie 60) niezależnie od tego, czy cokolwiek się dzieje - **luka w nich
oznacza, że zatrzymał się sam proces roboczy**. `retention` pojawia się co
`ONCALL_RETENTION_INTERVAL_SECONDS` (domyślnie 3600), także po przebiegu,
który nic nie usunął; `dead` w `outbox` liczy nieudane wiadomości, których
retencja jeszcze nie usunęła.

`outcome` przyjmuje wartości: `completed`, `infeasible` (obsada i reguły twarde
są sprzeczne - muszą zmienić się dane wejściowe), `requester_missing`, `error`
(defekt aplikacji) oraz `reclaimed` (solve skończył się po uznaniu uruchomienia
za porzucone, więc wynik wyrzucono; `ONCALL_STALE_RUN_SECONDS` jest za ciasny
dla tej obsady).
