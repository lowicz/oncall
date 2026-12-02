# Uruchomienie

Wdrożenie to cztery kontenery: baza `db`, API `api`, proces roboczy `worker` i
serwer `web` (nginx), który podaje aplikację, tę dokumentację pod `/docs/` oraz
przekazuje `/api/` i `/calendar/` do API.

`api` i `worker` działają z jednego obrazu `ghcr.io/lowicz/oncall-api`, `web` z
obrazu `ghcr.io/lowicz/oncall-web`. Obrazy są publikowane dla każdego wydania
i oznaczone jego numerem - patrz [Wydania i wersje](wydania.md).

Plik `docker-compose.yml` działa **bez zmian** zarówno pod Docker Compose, jak i
pod Podman Compose. Nie używa żadnej składni ani zachowania, którego Podman
Compose nie zapewnia.

## Szybki start

```bash
cp .env.example .env
# ustaw ONCALL_VERSION (numer wydania, np. 1.2.3)
# oraz ONCALL_ADMIN_USERNAME i ONCALL_ADMIN_PASSWORD (min. 12 znaków);
# poza własnym komputerem także POSTGRES_PASSWORD i ONCALL_DATABASE_URL
docker compose pull
docker compose up -d
```

Pod Podmanem to samo polecenie z innym przedrostkiem:

```bash
podman compose pull
podman compose up -d
```

Aplikacja odpowiada na `http://localhost:8080`, API pod tym samym adresem na
`/api`, a dokumentacja na `http://localhost:8080/docs/`.

Bez `ONCALL_VERSION` w `.env` Compose odmawia startu i wypisuje, czego brakuje.
Każdy host ma w ten sposób zapisane, którą wersję uruchamia.

Hasło bazy z `.env.example` jest publicznie znane i służy tylko pracy lokalnej.
Każdy host inny niż własny komputer ustawia przed pierwszym startem własne -
patrz [Hasło bazy danych](#hasło-bazy-danych).

## Konto administratora

Przy każdym starcie API konto administratora jest zakładane albo
synchronizowane: hasło, nazwa wyświetlana, rola i status. Rotacja hasła wchodzi
w życie po restarcie usługi `api`. Z obiema zmiennymi pustymi krok jest
pomijany.

Migracje bazy wykonują się przy tym samym starcie, przed uruchomieniem API.
Usługa `web` czeka, aż `api` odpowie na `/api/v1/health`, więc po
`docker compose up -d` aplikacja jest dostępna dopiero po zakończeniu migracji.

## Dane demonstracyjne

```bash
docker compose exec -e ONCALL_DEMO_PASSWORD='local-demo-password' api \
  python -m oncall.seed_demo
```

Tworzy konta `admin`, `anna`, `marek`, `ola`, `piotr` i `viewer` z
dwutygodniowym grafikiem. `ONCALL_DEMO_EMAIL_DOMAIN` dopisuje im adresy
`{login}@{domena}`.

Konto `admin` bierze hasło z `ONCALL_ADMIN_PASSWORD`, jeśli zostało już
utworzone przez start API - pozostałe konta dostają hasło z
`ONCALL_DEMO_PASSWORD`.

## Najważniejsze zmienne

Pełna lista z komentarzami jest w `.env.example`.

| Zmienna | Domyślnie | Znaczenie |
| --- | --- | --- |
| `ONCALL_VERSION` | brak - wymagana | wersja obrazów do uruchomienia, patrz [Wydania](wydania.md) |
| `POSTGRES_PASSWORD` | lokalne, publicznie znane | hasło bazy; poza własnym komputerem unikalne, patrz [Hasło bazy danych](#hasło-bazy-danych) |
| `ONCALL_DATABASE_URL` | adres z lokalnym hasłem | połączenie `api` i `worker` z bazą; to samo hasło co `POSTGRES_PASSWORD` |
| `ONCALL_WEB_HTTP_PORT` | `8080` | port HTTP wystawiony na hosta |
| `ONCALL_WEB_HTTPS_PORT` | `8443` | port HTTPS wystawiony na hosta |
| `ONCALL_APP_NAME` | `On-call` | nazwa produktu w interfejsie, e-mailach i nazwach kalendarzy |
| `ONCALL_APP_SUBTITLE` | puste | drugi wiersz pod nazwą w nawigacji, na ekranie logowania i w nagłówku e-maili; pusty ukrywa wiersz |
| `ONCALL_ACCENT` | puste | opcjonalne ozdoby interfejsu, patrz [Ozdoby sezonowe](#ozdoby-sezonowe); puste wyłącza je całkowicie |
| `ONCALL_ACCENT_FROM`, `ONCALL_ACCENT_UNTIL` | puste | inny sezon zimowy niż 6 grudnia - 6 stycznia, jako `MM-DD`; obie albo żadna |
| `ONCALL_PUBLIC_BASE_URL` | `http://localhost:8080` | adres w e-mailach, kanałach ICS i linkach |
| `ONCALL_HANDOVER_REMINDER_HOUR` | `9` | godzina (czasu warszawskiego) zapowiedzi i przypomnień o rozpoczęciu dyżuru, patrz [Integracje](../produkt/integracje.md#powiadomienia-e-mail) |
| `ONCALL_COORDINATOR_DIGEST_HOUR` | `8` | godzina (czasu warszawskiego, 0-23) wiadomości wysyłanej w dni robocze do koordynatorów i administratorów o tym, kto ma dyżur dziś i w następujące po nim dni wolne; niezależna od `ONCALL_HANDOVER_REMINDER_HOUR` |
| `ONCALL_SWITCH_URL` | puste | strona przełączania numeru on-call; prowadzi do niej przypomnienie z pierwszego dnia dyżuru PRIMARY; puste pomija link |
| `ONCALL_SESSION_COOKIE_SECURE` | `false` | ustaw `true` razem z TLS |
| `ONCALL_API_WORKERS` | puste | liczba procesów API; puste = z limitu CPU, minimum 2 |
| `ONCALL_SOLVER_WORKERS` | puste | wątki CP-SAT; puste = z limitu CPU, maksimum 8 |
| `ONCALL_GENERATION_CONCURRENCY` | `1` | równoległe generowania w procesie roboczym |
| `ONCALL_RETENTION_AUDIT_DAYS` | `365` | po ilu dniach znikają wpisy audytu o operacjach; `0` = bezterminowo, patrz [Retencja danych](#retencja-danych) |
| `ONCALL_RETENTION_LOGIN_AUDIT_DAYS` | `90` | to samo dla zwykłych logowań i nieudanych prób |
| `ONCALL_RETENTION_OUTBOX_DAYS` | `90` | wysłane, nieudane, pominięte i anulowane e-maile |
| `ONCALL_RETENTION_RUNS_DAYS` | `30` | zakończone uruchomienia generatora |
| `ONCALL_SMTP_HOST` | puste | serwer poczty wychodzącej; puste wyłącza wysyłkę e-maili, patrz [Serwer SMTP](#serwer-smtp) |
| `ONCALL_SECRETS_KEY` | puste | klucz Fernet, którym `api` i `worker` szyfrują sekrety trzymane w bazie (hasło Orange WCO automatycznego przekierowania numeru on-call); kilka kluczy po przecinku to rotacja: pierwszy szyfruje, każdy odszyfrowuje; puste wyłącza funkcje, które go potrzebują; klucz chroni wartość, którą administrator może odsłonić na ekranie przełączania numeru, więc jego granica jest taka sama jak konta administratora; nowy klucz wypisuje `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"` |
| `ONCALL_CA_FILE` | `./tls/ca.pem` | jeden pakiet PEM z CA, którym ufa wdrożenie: dla LDAP, SMTP, Orange WCO, Keycloak i nginx - patrz [Plik CA](#plik-ca) |
| `ONCALL_LDAP_ENABLED` | `false` | logowanie z katalogu - patrz [LDAP / Active Directory](ldap.md) |
| `ONCALL_SSO_ENABLED` | `false` | logowanie przez SSO (Keycloak), z `ONCALL_SSO_ISSUER`, `ONCALL_SSO_CLIENT_ID`, `ONCALL_SSO_CLAIM_PERSONNEL_NUMBER` i `ONCALL_SSO_TIMEOUT_SECONDS` - patrz [Logowanie przez SSO](sso.md) |
| `ONCALL_TLS_ENABLED` | `false` | HTTPS na nginx - patrz [TLS](tls.md) |

Liczba procesów API razy rozmiar puli połączeń musi mieścić się poniżej
`max_connections` PostgreSQL.

Proces roboczy ma w Compose przydział 2 CPU i z niego wynika domyślna liczba
wątków solvera. Zmiana przydziału zmienia tę liczbę automatycznie.

## Ozdoby sezonowe

Interfejs może nosić sezonowe ozdoby. Domyślnie są wyłączone: dopóki
`ONCALL_ACCENT` jest puste, nic się nie zmienia.

`ONCALL_ACCENT` to lista pakietów oddzielonych przecinkami. Wpisujesz ją raz
i zostawiasz: każdy pakiet zna swoje dni, więc nikt nie przełącza ustawienia
na początku ani na końcu sezonu.

| Pakiet | Kiedy | Co pokazuje |
| --- | --- | --- |
| `winter` | od 6 grudnia do 6 stycznia | czapkę na znaku produktu, girlandę światełek pod paskiem „Teraz” i śnieg w tym pasku, zimową noc na ekranie logowania, sanie na pasku postępu generatora |
| `doodles` | siedem dni w roku | mały rysunek na znaku produktu: 31 grudnia i 1 stycznia, w Tłusty Czwartek, 14 lutego, w Niedzielę i Poniedziałek Wielkanocny oraz 1 kwietnia |

Girlanda i śnieg w pasku są tylko na pasku „Teraz” w układzie na komputer.
Telefon nie ma tego paska: jego górny pasek pokazuje samą czapkę albo rysunek
dnia na znaku produktu.

```env
ONCALL_ACCENT=winter,doodles
```

Inny sezon zimowy ustawiają `ONCALL_ACCENT_FROM` i `ONCALL_ACCENT_UNTIL`:
dzień roku jako `MM-DD`, oba końce włącznie. Podajesz obie albo żadnej, a
sezon może przechodzić przez Nowy Rok. Pakiet `doodles` ich nie czyta.
Nieznana nazwa pakietu, błędna data albo tylko jedna z dwóch dat zatrzymują
`api` przy starcie z komunikatem w logu.

O tym, czy dziś jest dzień pakietu, decyduje data w strefie Europe/Warsaw.
Otwarta karta przeglądarki dowiaduje się o tym przy załadowaniu strony.

Ozdoby są tylko na ekranie: nie trafiają do wydruku, e-maili, kalendarzy ICS
ani raportów CSV i niczego nie zasłaniają. Przy systemowym ustawieniu
ograniczenia ruchu stoją w miejscu, a każda osoba może je wyłączyć dla siebie
w menu konta (**Ozdoby**). Podgląd z linku udostępnienia nie pokazuje ich
nigdy.

## Plik CA

Wdrożenie wskazuje swoje urzędy certyfikacji **jednym** plikiem PEM,
`ONCALL_CA_FILE` (domyślnie `./tls/ca.pem`): korzeń i pośrednie CA
organizacji albo cały systemowy pakiet hosta, np.
`/etc/pki/tls/certs/ca-bundle.crt`. Czytają go:

- `api` i `worker` przez nakładkę `docker-compose.ca.yml`: katalog
  [LDAP](ldap.md#certyfikat-katalogu), [serwer SMTP](#serwer-smtp),
  Orange WCO i [Keycloak](sso.md#certyfikat-keycloak), gdy ich certyfikat
  wystawiło wewnętrzne CA (AD CS, firmowe proxy TLS), którego obraz nie zna,
- nginx przez nakładkę [TLS](tls.md#kompletny-systemowy-pakiet-zaufania).

```bash
# w .env; ścieżka na hoście
ONCALL_CA_FILE=/etc/pki/tls/certs/firma-ca.pem
```

```bash
docker compose -f docker-compose.yml -f docker-compose.ca.yml up -d
# razem z HTTPS
docker compose -f docker-compose.yml -f docker-compose.tls.yml -f docker-compose.ca.yml up -d
```

SMTP, WCO i Keycloak dokładają CA z pliku do publicznych CA obrazu, nie
zastępują ich, więc ten sam pakiet obsłuży serwer w sieci wewnętrznej i
publiczny. Katalog LDAP ufa **wyłącznie** temu pakietowi, więc musi on
zawierać CA kontrolerów domeny. Certyfikatów nie da się nie weryfikować.

Plik musi istnieć i być czytelny dla użytkownika obrazu (prawa `0644`) przed
startem kontenerów: brakujące źródło montowania Compose tworzy jako pusty
katalog. Takiego pliku nie wykrywa start, tylko pierwsze połączenie danej
funkcji: logowanie z katalogu (`reason=ca_file_unreadable`), wysyłka e-maila
(`Plik CA jest niedostępny`) albo przełączenie numeru w WCO
(`ONCALL_CA_FILE is unreadable`). Logowanie kontami lokalnymi działa dalej.
Domyślna ścieżka [systemd](systemd.md) startuje tę nakładkę. Zmiana pliku
działa po ponownym uruchomieniu `api` i `worker`.

## Serwer SMTP

Projekt nie hostuje poczty. Powiadomienia z kolejki i alarm o nieudanej
[kopii zapasowej](kopie-zapasowe.md) wychodzą przez zewnętrzny serwer z
`ONCALL_SMTP_HOST`, jako nadawca z `ONCALL_EMAIL_FROM`. Aplikacja obsługuje
oba sposoby, na jakie serwer może ją przyjąć:

- **Z logowaniem.** `ONCALL_SMTP_USERNAME` i `ONCALL_SMTP_PASSWORD` są
  ustawione; aplikacja loguje się (SMTP AUTH) przed każdą wysyłką. Odrzucony
  login albo hasło kończy wiadomość jako nieudaną, bez ponawiania.
- **Bez logowania.** Obie zmienne są puste; aplikacja przedstawia się w
  EHLO nazwą z `ONCALL_SMTP_LOCAL_HOSTNAME` i od razu przekazuje wiadomość, a
  przekaźnik sam decyduje po tej nazwie albo po adresie, czy wolno jej
  wysyłać. Odmowa przekaźnika też jest ostateczna. Pusta
  `ONCALL_SMTP_LOCAL_HOSTNAME` oznacza nazwę systemu, w kontenerze zwykle jego
  identyfikator, więc przekaźnik, który ufa nazwie, potrzebuje tej zmiennej.

Tylko jedna z dwóch zmiennych logowania zatrzymuje start `api` i `worker` z
wyjaśnieniem w logu: login bez hasła nie przeszedłby uwierzytelnienia, a
hasło bez loginu wysyłałoby pocztę bez logowania. Wartość z samych spacji
liczy się jako pusta; poza tym login i hasło są używane dokładnie tak, jak
je wpisano.

Połączenie wybierają `ONCALL_SMTP_PORT`, `ONCALL_SMTP_USE_TLS` i
`ONCALL_SMTP_STARTTLS`:

| Połączenie | Port | `USE_TLS` | `STARTTLS` |
| --- | --- | --- | --- |
| podniesione do TLS przez STARTTLS (domyślnie) | `587` | `false` | `true` |
| TLS od pierwszego bajtu | `465` | `true` | `false` |
| bez szyfrowania, np. przekaźnik w sieci wewnętrznej | `25` | `false` | `false` |

Obu przełączników naraz aplikacja nie przyjmuje i nie uruchomi się. Serwer,
który nie oferuje STARTTLS, wymaga `ONCALL_SMTP_STARTTLS=false`, inaczej
każda wysyłka się nie uda. Przykład przekaźnika bez logowania:

```bash
# w .env
ONCALL_SMTP_HOST=relay.firma.example
ONCALL_SMTP_PORT=25
ONCALL_SMTP_USERNAME=
ONCALL_SMTP_PASSWORD=
ONCALL_SMTP_LOCAL_HOSTNAME=oncall.firma.example
ONCALL_SMTP_STARTTLS=false
ONCALL_EMAIL_FROM="Dyżury <oncall@firma.example>"
```

Certyfikat serwera przy STARTTLS i TLS od pierwszego bajtu jest zawsze
weryfikowany. Serwer z certyfikatem wewnętrznego CA, którego obraz nie zna,
kończy każdą wysyłkę błędem `certificate verify failed: self-signed
certificate in certificate chain` (albo `unable to get local issuer
certificate`). To CA trafia do [pliku CA](#plik-ca) wdrożenia, który
nakładka `docker-compose.ca.yml` montuje do `api` (alarm o kopii) i `worker`
(powiadomienia). Gdy pliku nie da się przeczytać, każda wysyłka kończy się
błędem `Plik CA jest niedostępny`.

Zmiana działa po ponownym uruchomieniu `api` i `worker`. Czy poczta dochodzi,
sprawdza próbny alarm `./deploy/backup/oncall-backup.sh alert --test`, patrz
[Sprawdzenie](kopie-zapasowe.md#sprawdzenie).

## Retencja danych

Sześć tabel rośnie z każdym użyciem aplikacji i nic poza retencją z nich nie
usuwa: dziennik audytu (`audit_events`), kolejka e-maili z pełną treścią
każdej wiadomości (`notification_outbox`), uruchomienia generatora
(`schedule_runs`), sesje (`sessions`), jednorazowe linki aktywacyjne oraz
resetu hasła (`account_tokens`) i zapamiętany stan zakresów dostępności do
cofnięcia zapisu (`availability_range_snapshots`). Proces roboczy (`worker`) raz na
`ONCALL_RETENTION_INTERVAL_SECONDS` (domyślnie godzinę) usuwa wiersze starsze
niż skonfigurowany czas, od najstarszych, w paczkach po
`ONCALL_RETENTION_BATCH_SIZE` (domyślnie 1000) wierszy, każda w osobnej
krótkiej transakcji, najwyżej `ONCALL_RETENTION_MAX_BATCHES` (domyślnie 20)
paczek na tabelę w jednym przebiegu. Co zostało, jest po prostu starsze w
następnym przebiegu: baza, która rosła latami, jest sprzątana stopniowo, a
przerwany przebieg niczego nie psuje.

W tym samym rytmie proces roboczy zamyka wnioski o zamianę, których dzień
minął bez decyzji (patrz [Termin minął](../uzytkownik/zamiany.md#termin-minął)).
To nie retencja: wniosek zostaje w bazie jako zamknięty.

| Dane | Domyślnie | Czego retencja nie rusza |
| --- | --- | --- |
| audyt: operacje (`ONCALL_RETENTION_AUDIT_DAYS`) | 365 dni | niczego; kogo zastąpiła korekta grafiku, ponowna publikacja odczytuje z samego dyżuru, nie z dziennika |
| audyt: logowania i nieudane próby (`ONCALL_RETENTION_LOGIN_AUDIT_DAYS`) | 90 dni | ostatnich pięciu minut, z których korzysta ogranicznik prób logowania |
| e-maile wysłane, nieudane, pominięte i anulowane (`ONCALL_RETENTION_OUTBOX_DAYS`) | 90 dni | wiadomości oczekujących i w trakcie wysyłki, niezależnie od wieku |
| zakończone uruchomienia generatora (`ONCALL_RETENTION_RUNS_DAYS`) | 30 dni | uruchomień w kolejce i w toku |
| wygasłe sesje oraz linki aktywacyjne i resetu hasła | dzień po wygaśnięciu, bez ustawienia | sesji i linków jeszcze ważnych |
| stan zakresów dostępności do cofnięcia zapisu | dzień po zapisie, bez ustawienia | niczego; „Cofnij” działa przez kilka sekund |

`0` w dowolnej zmiennej `*_DAYS` wyłącza usuwanie tej kategorii. Retencja
jest włączona domyślnie, także po aktualizacji z wydania, które jej nie miało:
pierwszy przebieg po starcie zaczyna usuwać zaległości. Kto chce zachować
starszy audyt, ustawia `ONCALL_RETENTION_AUDIT_DAYS=0` w `.env` **przed**
aktualizacją albo robi [kopię bazy](kopie-zapasowe.md) - usuniętych wpisów nie da się odzyskać.
Ekran „Audyt” pokazuje administratorowi obowiązujące czasy, a każdy przebieg
zostawia w logach procesu roboczego rekord `event=retention` z liczbą
usuniętych wierszy, patrz
[Metryki procesu roboczego](../produkt/integracje.md#metryki-procesu-roboczego).

PostgreSQL po usunięciu wierszy używa zwolnionego miejsca ponownie, ale nie
zmniejsza plików na dysku: retencja zatrzymuje wzrost, a nie cofa go. Rozmiar
tabel pokazuje zapytanie:

```bash
docker compose exec db psql -U oncall -d oncall -c "select relname, pg_size_pretty(pg_total_relation_size(oid)) from pg_class where relname in ('audit_events', 'notification_outbox', 'schedule_runs', 'sessions', 'account_tokens', 'availability_range_snapshots')"
```

Miejsce zajęte przez lata bez retencji oddaje jednorazowo, w oknie
serwisowym, `VACUUM FULL audit_events, notification_outbox;` - na czas
przepisania tabele są zablokowane.

## Hasło bazy danych

`.env.example` i `docker-compose.yml` mają domyślne hasło PostgreSQL, takie samo
w każdej kopii repozytorium. Jest publicznie znane i istnieje wyłącznie dla
wygody pracy lokalnej: `docker compose up` na własnym komputerze działa bez
dodatkowej konfiguracji.

**Każde wdrożenie inne niż lokalne** - serwer testowy, przedprodukcyjny,
produkcyjny, każda maszyna współdzielona z innymi - ustawia w `.env` przed
pierwszym startem dwie wartości:

- `POSTGRES_PASSWORD` - unikalne, losowe hasło tego wdrożenia, np. z
  `openssl rand -hex 32`;
- `ONCALL_DATABASE_URL` - adres z tym samym hasłem oraz tym samym
  użytkownikiem i bazą co `POSTGRES_USER` i `POSTGRES_DB`.

```bash
POSTGRES_PASSWORD=<unikalne hasło>
ONCALL_DATABASE_URL=postgresql+asyncpg://oncall:<to samo hasło>@db:5432/oncall
```

`api` i `worker` czytają ten sam `ONCALL_DATABASE_URL`, więc to jedna zmiana w
`.env`. Hasło z `openssl rand -hex` ma tylko cyfry i litery `a-f`; znaki takie
jak `@`, `:`, `/`, `#` czy `%` trzeba w adresie zakodować procentowo (`@` to
`%40`).

**Obraz `postgres` czyta `POSTGRES_PASSWORD` tylko raz**, przy zakładaniu
pustego wolumenu `oncall-postgres-18`. Na istniejącej bazie zmiana w `.env` niczego w
PostgreSQL nie zmienia, a `api` i `worker` przestają się łączyć. Hasło działającej
bazy zmienia się najpierw w samej bazie, potem w `.env`:

```bash
docker compose exec db psql -U oncall -d oncall -c '\password oncall'
# w .env: nowe POSTGRES_PASSWORD i to samo hasło w ONCALL_DATABASE_URL
docker compose up -d
```

`psql` pyta o nowe hasło dwa razy i nie zapisuje go w historii powłoki.
`docker compose up -d` odtwarza kontenery, których konfiguracja się zmieniła.

### Granica zaufania

W `docker-compose.yml` usługa `db` nie publikuje żadnego portu: PostgreSQL
słucha na 5432 tylko w sieci Compose tego projektu, w której łączą się z nim
`api` i `worker`. Ani z innych maszyn, ani przez `localhost` na hoście bazy nie
da się osiągnąć. CI pilnuje, żeby ani plik bazowy, ani żadna nakładka z
repozytorium nie dodały jej portu (`.github/scripts/compose-hardening.sh`).

Hasło chroni więc bazę przed tym, co ma dostęp do sieci kontenerów:

- przed innymi kontenerami dołączonymi do sieci Compose, np. reverse proxy
  kierującym ruch na `web:8080`;
- przed przejętą usługą `web`, która jest w tej samej sieci co baza;
- pod Dockerem na Linuksie także przed użytkownikami samego hosta, bo adres
  kontenera w sieci mostkowej jest z hosta osiągalny.

Kto ma dostęp do demona Dockera lub Podmana na hoście, ma pełny dostęp do bazy
niezależnie od hasła. Własna nakładka, która doda usłudze `db` port, przenosi
bazę poza tę granicę: wtedy unikalne hasło jest jej jedyną ochroną, a port
powinien słuchać tylko na `127.0.0.1`.

## Uprawnienia kontenerów

Każda usługa działa z głównym systemem plików **tylko do odczytu**, bez żadnych
uprawnień jądra (`cap_drop: [ALL]`) i z `no-new-privileges`. Zapisuje wyłącznie
do swoich montowań `tmpfs` i wolumenów:

| Usługa | Użytkownik | Zapis | Porty w kontenerze |
| --- | --- | --- | --- |
| `db` | `postgres` (70) | wolumen `oncall-postgres-18`, `/var/run/postgresql`, `/tmp` | 5432 |
| `api` | `10001` | `/tmp` | 8000 |
| `worker` | `10001` | `/tmp` | - |
| `web` | `101` (nginx) | `/tmp`, `/etc/nginx/conf.d` | 8080, 8443 |

- **`web` słucha na 8080 i 8443.** Zwykły użytkownik nie otworzy portu poniżej
  1024, więc nginx w kontenerze używa 8080 (HTTP) i 8443 (HTTPS).
  `ONCALL_WEB_HTTP_PORT` i `ONCALL_WEB_HTTPS_PORT` nadal wybierają porty
  hosta. Reverse proxy w tej samej sieci Compose kieruje ruch na `web:8080`.
- **Klucz TLS czyta użytkownik `101`.** Właściciel i prawa klucza - patrz
  [TLS](tls.md#prawa-do-plików).
- **Baza dostaje kilka uprawnień z powrotem.** Skrypt startowy obrazu
  `postgres` rusza jako root, oddaje katalog danych użytkownikowi `postgres` i
  przechodzi na niego, do czego potrzebuje `CHOWN`, `DAC_READ_SEARCH`,
  `FOWNER`, `SETUID` i `SETGID`. Sam serwer bazy działa już bez żadnych.
- **`tmpfs` to pamięć RAM.** Pliki tymczasowe nginx (duże odpowiedzi API) liczą
  się do pamięci kontenera.

CI sprawdza te ustawienia dla pliku bazowego i każdej nakładki
(`.github/scripts/compose-hardening.sh`) i odrzuca obraz, który uruchamiałby
się jako root.

## Aktualizacja

Pliki Compose należą do wydania tak samo jak obrazy: zakładają te same porty,
użytkowników i ścieżki zapisu. Bierz je z tego samego tagu git co
`ONCALL_VERSION`:

```bash
git fetch --tags
git checkout v<nowy numer>
# w .env: ONCALL_VERSION=<nowy numer>
docker compose pull
docker compose up -d
```

Migracje bazy wykonują się przy starcie `api`. Cofnięcie do poprzedniej wersji
to ta sama sekwencja z poprzednim numerem - szczegóły w
[Wydania i wersje](wydania.md#aktualizacja-i-cofnięcie).

Od wydania z retencją danych pierwszy start po aktualizacji zaczyna usuwać
wpisy audytu o operacjach starsze niż rok i logowania starsze niż 90 dni.
Kto chce zachować starszą historię, wyłącza to w `.env` przed aktualizacją,
patrz [Retencja danych](#retencja-danych).

## Budowanie z repozytorium (praca deweloperska)

Budowanie obrazów z bieżącego checkoutu to **nakładka** na plik bazowy, tak
samo jak TLS. Plik `docker-compose.dev.yml` podmienia tylko źródło obrazów;
zmienne, healthchecki, wolumeny i porty zostają produkcyjne (CI pilnuje, żeby
nakładka nie zmieniała niczego więcej).

```bash
cp .env.example .env
# ONCALL_VERSION=dev  (plik bazowy wymaga wartości; nakładka i tak buduje lokalnie)
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

Żeby nie powtarzać `-f`, wpisz raz do `.env`:

```bash
COMPOSE_FILE=docker-compose.yml:docker-compose.dev.yml
```

i od tej pory `docker compose up --build` buduje z repozytorium. Lokalne obrazy
nazywają się `oncall-api:dev` i `oncall-web:dev`, więc nigdy nie przykryją
pobranego obrazu z rejestru.

## Dokumentacja w obrazie

Obraz `web` zawiera tę dokumentację jako statyczne HTML. Powstaje ona podczas
budowania obrazu:

```
docs/*.md ──► frontend/scripts/build-docs.mjs ──► frontend/public/docs/ ──► dist/docs/
```

Skrypt jest podpięty pod `prebuild` w `frontend/package.json`, więc
`npm run build` zawsze renderuje aktualną dokumentację. Dlatego kontekstem
budowania obrazu `web` jest **katalog główny repozytorium**, a nie `frontend/`:
`docs/` leży poza katalogiem aplikacji.

Ten sam skrypt w trybie `--site` renderuje samodzielną stronę publikowaną na
GitHub Pages - patrz [Wydania i wersje](wydania.md#dokumentacja-na-github-pages).

Poza obrazem:

```bash
cd frontend
npm install
npm run build:docs        # wynik w frontend/public/docs/
npm run build:docs:site   # samodzielna strona w site/ (jak na GitHub Pages)
```

Skrypt jest równocześnie testem dokumentacji: przerywa budowanie, gdy plik
`.md` nie jest wpisany do `docs/toc.json` (albo odwrotnie), gdy odsyłacz
prowadzi poza drzewo dokumentacji i gdy kotwica `#` nie odpowiada żadnemu
nagłówkowi.

## Uruchomienie lokalne bez kontenerów

Backend:

```bash
docker compose up -d db
cd backend
uv sync --extra dev
uv run alembic upgrade head
ONCALL_ADMIN_USERNAME=admin ONCALL_ADMIN_PASSWORD='change-me-now' uv run python -m oncall.seed_admin
uv run uvicorn oncall.main:app --reload
```

(`docker compose up -d db` wymaga `ONCALL_VERSION` w `.env`, choć baza go nie
używa - dowolna wartość wystarczy. uv musi być w wersji z `required-version`
w `backend/pyproject.toml`; w innej odmawia pracy i podaje polecenie, które ją
instaluje.)

Frontend:

```bash
cd frontend
npm install
npm run build:docs   # dokumentacja pod http://localhost:5173/docs/
npm run dev          # http://localhost:5173, /api przekazywane na :8000
```

## Podman

`podman compose` deleguje do zainstalowanego dostawcy Compose i akceptuje te
same pliki bez zmian. Pięć rzeczy warto wiedzieć:

- **Gniazdo API.** Dostawca Compose rozmawia z Podmanem przez gniazdo
  użytkownika. Jeśli polecenie kończy się komunikatem „failed to connect to the
  docker API”, uruchom raz `systemctl --user start podman.socket`.
- **Tryb bezrootowy.** Porty poniżej 1024 wymagają uprawnień; domyślne `8080` i
  `8443` działają bez nich.
- **Użytkownicy kontenerów mają na hoście inne numery.** Klucz TLS, który
  czyta nginx (`101` w kontenerze), dostaje właściciela przez
  `podman unshare chown` - patrz [TLS](tls.md#prawa-do-plików).
- **Brakujące źródło montowania** zachowuje się tak samo jak pod Dockerem:
  nieistniejąca ścieżka hosta zostaje utworzona jako pusty katalog, zamiast
  zatrzymać start. Dlatego plik bazowy nie montuje niczego z hosta, a
  montowania TLS są w osobnej nakładce, która sprawdza każdy plik przy
  starcie - patrz [TLS](tls.md).
- **Start po restarcie.** Jednostka systemd użytkownika, linger i skrypt
  setupu - patrz [Systemd (Podman Compose)](systemd.md).

Sprawdzenie samych plików, bez uruchamiania:

```bash
docker compose config --quiet
docker compose -f docker-compose.yml -f docker-compose.dev.yml config --quiet
podman compose config --quiet
```
