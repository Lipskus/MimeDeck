# MimeDeck

[README in English](../README.md) · [Historia zmian](../CHANGELOG.md) · [Postaw mi kawę](https://buycoffee.to/lipskus)

Dodatek do zarządzania certyfikatami S/MIME w Thunderbirdzie. Zmiana nazwy zachowuje identyfikator dodatku, ustawienia i konfigurację źródeł. W menu **Ustawienia → Wygląd i język** dostępne są języki polski, angielski, niemiecki, francuski, hiszpański i włoski. Cztery nowe tłumaczenia wymagają korekty językowej.

Dodatek korzysta z Experiment API z pełnym dostępem. Przed odinstalowaniem odłącz źródła WebDAV. [Testy i ograniczenia](testing.md).

Przycisk **Postaw mi kawę** znajdziesz pod ustawieniami w lewym menu oraz w sekcji **Informacje → O autorze**.

Od wersji 0.9.9 Thunderbird sprawdza aktualizacje w GitHub Releases zgodnie z ustawieniami dodatków. Na wersję 0.9.8 lub starszą zainstaluj nowszy plik XPI bez odinstalowywania dodatku. GitHub otrzymuje standardowe żądania pobrania. Kanał aktualizacji wskazuje stabilny pakiet XPI, sumę SHA-256 i zakres zgodnych wersji Thunderbirda.

## Instalacja i pierwsze uruchomienie

1. Pobierz pliki XPI i SHA256SUMS z [najnowszego wydania](https://github.com/Lipskus/MimeDeck/releases/latest). Sprawdź sumę SHA-256. W Thunderbirdzie otwórz **Menu → Dodatki i motywy → Rozszerzenia**. Z menu zębatki wybierz **Zainstaluj dodatek z pliku** i wskaż pobrany plik XPI.
2. Gdy kompilacja Thunderbirda wymaga podpisu dla stałej instalacji, do przeglądu użyj **Debuguj dodatki → Wczytaj tymczasowy dodatek** i wskaż XPI lub `extension/manifest.json`. Instalacja tymczasowa obowiązuje do ponownego uruchomienia Thunderbirda.
3. Kliknij ikonę certyfikatu na pasku i wybierz **Otwórz panel**. Panel otworzysz również z ustawień dodatku.
4. Jeżeli chcesz synchronizować certyfikaty odbiorców, w kreatorze wybierz HTTPS, WebDAV, folder lokalny, dysk mapowany lub ścieżkę UNC, np. `\\files.example.org\PKI\Certyfikaty`. Dostęp do udziału działa w kontekście konta Windows uruchamiającego Thunderbird.
5. Dla źródeł lokalnych i SMB zaznacz katalogi w drzewie i wybierz, czy skanować podkatalogi rekurencyjnie. Domyślne tryb i interwał to **Audyt** i **30 minut**. Uruchom synchronizację w panelu.
6. Aby zatwierdzać import przez podgląd, wybierz **Ustawienia → Synchronizacja → Ręczny**. W trybie **Automatyczny** synchronizacja sama dodaje kwalifikujące się certyfikaty publiczne.

Pakiet jest niepodpisany. [Instrukcja instalacji XPI](https://support.mozilla.org/pl/kb/instalowanie-dodatkow-w-thunderbirdzie) · [Instalacja tymczasowa](https://developer.thunderbird.net/add-ons/hello-world-add-on)

## Wersja 0.9.0 • Wygląd, prywatność i odnowienia

### Motyw

1. Otwórz **Ustawienia → Wygląd i język**. Wybierz **Jasny**, **Ciemny** lub **Automatyczny**. Jasny pozostaje domyślny po aktualizacji.
2. Ustaw skalę od 85% do 150%. Kliknij **Zapisz zmiany**. Przełącznik motywu daje podgląd w panelu. Po zapisaniu ustawienia obejmą również dymek oraz pasek w oknach wiadomości.
3. Tryb automatyczny korzysta ze schematu kolorów dostępnego w danym oknie. Kolory niestandardowej skórki Thunderbirda mogą się różnić. W razie potrzeby wybierz motyw ręcznie.

### Wsparcie i eksport

- Wybierz **Eksportuj raport → Podgląd JSON**. Pobierz lub skopiuj domyślne zestawienie dla wsparcia. Zawiera wersję dodatku, tryb, liczby i kody błędów. Pomija dane identyfikujące źródła, ścieżki, konta, nazwy, adresy i odciski.
- W **Ustawienia → Diagnostyka** uruchom testy. Raport dla wsparcia z tego widoku dodatkowo zawiera wersję Thunderbirda, system, stany kontroli i czasy. Nazwy i ścieżki widoczne na ekranie pozostają poza kopiowanym tekstem.
- Pełny eksport lokalny wymaga zaznaczenia zgody w oknie eksportu. Dane CSV i JSON zależą od widoku. Szczegóły mogą zawierać dane osobowe i nazwy firmowe. Eksport konfiguracji pozostaje osobną operacją. Żaden raport nie jest automatycznie wysyłany.

### Przypomnienia po zmianie klucza

- W widoku **Ważność → Wszystkie** zobaczysz etykiety przypisania oraz starsze wpisy. Wyciszenie dotyczy przypomnień i nie usuwa kluczy ani certyfikatów.
- Własny starszy certyfikat zostaje oznaczony jako historyczny, jeśli nie jest już przypisany i dla wszystkich jego adresów istnieje ten sam nowszy, ważny i lokalnie zweryfikowany certyfikat osobisty przypisany do podpisu oraz szyfrowania na każdej odpowiadającej tożsamości. Rozdzielone role lub brak pewnego dopasowania pozostawiają przypomnienia. Ponowne przypisanie przywraca monitorowanie.
- Dla odbiorców najpierw sprawdź adres w diagnostyce. Przy starszym wpisie wybierz **Wycisz starszy** i potwierdź oba odciski. Zapisany zostaje lokalnie związek dwóch odcisków. Wyciszenie działa, gdy wskazany nowszy certyfikat pozostaje właściwym kandydatem w NSS, obejmuje te same adresy i przechodzi lokalną weryfikację. Nie oznacza to potwierdzenia jego wyboru do wiadomości.
- Aby cofnąć wyciszenie, wybierz **Ważność → Wszystkie → Przywróć alerty**. Już wysłane przypomnienia dla tego samego progu i odcisku nie powtarzają się.

## Wersja 0.8.0 • Konfiguracja i ciągłość synchronizacji

### Pierwsze uruchomienie i edycja

1. Wybierz folder lokalny, SMB, HTTPS albo WebDAV. W kroku **Zasady** wybierz tryb ogólny dla pierwszego źródła. Domyślnie działa audyt. Podgląd nie importuje certyfikatów.
2. Przy kolejnych uruchomieniach wybierz **Ustawienia → Ogólne → Kreator konfiguracji**. Możesz wskazać istniejące źródło lub dodać nowe. Edycja od razu otwiera połączenie. Typ wybierasz wyłącznie przy dodawaniu.
3. Dla źródła WebDAV z błędem logowania otwórz szczegóły i wybierz **Zmień dane logowania**. Podaj login i hasło aplikacji, wykonaj podgląd i zapisz. Jeśli podgląd się nie powiedzie, poprzednie dane pozostaną bez zmian.

### Kontrola polityki

Otwórz **Ustawienia → Konfiguracja administracyjna**. Tabela pokazuje wartości po zastosowaniu blokad i reguły poszczególnych źródeł. Przycisk **Odczytaj ponownie** sprawdza aktualny stan zablokowanej preferencji w Thunderbirdzie. Jeśli zmiana pliku policies.json wymaga ponownego uruchomienia klienta, zamknij Thunderbird i uruchom go ponownie.

- Nieznana nazwa pola, błędny JSON lub nieprawidłowa wartość powodują przejście do audytu. Wstrzymane są automatyczne skany źródeł, import odbiorców i zmiany CA we wtyczce. Lokalne ustawienia użytkownika pozostają zapisane. Popraw wszystkie wskazane pola i odśwież politykę.
- Interwał przyjmuje 5–1440 minut, próg ważności 1–180 dni, skala 85–150%, język pl lub en. Klucz theme przyjmuje light, dark lub system. Ustawienia logiczne wymagają wartości true albo false. Identyfikatory źródeł muszą być unikalne.
- Źródła polityki mogą wskazywać folder, udział SMB lub HTTPS. Konto WebDAV wymaga konfiguracji lokalnej. Nie umieszczaj poświadczeń w polityce. Aby użytkownik mógł dodać WebDAV, pozostaw listę sources niezablokowaną.
- Automatyczne dodawanie CA wymaga pełnej ścieżki folderu i listy zatwierdzonych odcisków SHA-256. Usunięcie polityki lub odcisku nie wycofuje zmian w NSS. Po uzgodnieniu z administratorem otwórz **Urzędy CA → Magazyn NSS**, wybierz główny CA dodany przez wtyczkę, sprawdź odcisk i użyj **Cofnij zaufanie**. Następnie kliknij **Sprawdź ponownie** i sprawdź konkretny adres odbiorcy. Wycofanie może dotyczyć wielu adresów w profilu.

### Przerwa w dostępie do źródła

Brak odczytu pozostawia ostatnie wyniki do podglądu. Po zdarzeniu powrotu sieci wtyczka ponawia nieudane zaplanowane odczyty. Po dłuższej przerwie w pracy sprawdza zaległe terminy. Samo zestawienie VPN nie zawsze zgłasza zdarzenie sieciowe. Można wtedy użyć **Synchronizuj to źródło** lub poczekać do terminu pokazanego w panelu. Limit jednego indeksu HTTPS lub katalogu WebDAV wynosi 100 plików. Przy przekroczeniu limitu podziel zbiór na mniejsze źródła.

## Zmiany w 0.7.1

- Panel i dymek otwierają listy po kliknięciu licznika. Grupy „W obu”, „Nowe”, „Nowsze dostępne” i „Do weryfikacji” rozdzielają wpisy ze źródeł. Terminy i duplikaty pozostają osobnymi filtrami. Tryb audytu nadal wyklucza import.
- Podsumowanie importu sprawdza pierwsze cztery pary adres–odcisk. Przycisk „Sprawdź kolejne” ładuje następne. Wynik dotyczy wyszukiwania w Thunderbirdzie w chwili kontroli. Po operacji w tle otwórz diagnostykę adresu. Otwarte okna pisania odświeżają się po zmianie.
- Przy NSS -8179 sprawdź łańcuch z administratorem, potem użyj **Urzędy CA → Sprawdź ponownie** i ponów diagnostykę. Wtyczka nie zmienia zaufania w trakcie tej kontroli.
- Kontrola przy pisaniu uwzględnia pominięte wpisy w mianowniku i błędy w liczbie niesprawdzonych adresów.
- Testy lokalne uruchom z katalogu projektu poleceniami `node tests/inventory.cjs` oraz `node tests/expiry-stages.cjs`. Test UI z atrapą API wymaga Python, Playwright i Chromium. Uruchom `python tests/dashboard.py`.

## Wersja 0.7.0 • Przypomnienia o wygasaniu

1. Zainstaluj XPI na poprzedniej wersji i otwórz ponownie panel. W **Ustawienia → Powiadomienia** zaznacz **Certyfikaty osobiste w NSS** lub **Certyfikaty odbiorców w NSS**. Możesz włączyć obie grupy. Oba przełączniki są domyślnie wyłączone, również po aktualizacji. Dotychczasowe powiadomienia o synchronizacji pozostają niezależne.
2. Ustaw próg od 1 do 180 dni i kliknij **Zapisz zmiany**. Ten próg obowiązuje również przy oznaczaniu wygasających certyfikatów w panelu i podczas tworzenia wiadomości. Wartość domyślna wynosi 30 dni.
3. Otwórz **Ważność → Przypomnienia**. To bieżąca lista certyfikatów objętych włączonymi regułami, także tych, o których alert już wysłano. **Wszystkie** pokazuje także starsze i później wygasające pozycje. Możesz filtrować według typu, wystawcy, źródła i dostępności odnowienia. Eksport CSV lub JSON obejmuje widoczne po filtracji pozycje. Raport może zawierać dane osobowe.
4. **Odśwież NSS** ponownie odczytuje magazyn Thunderbirda bez pobierania danych ze źródeł i bez generowania przypomnienia. Dla plików spoza magazynu widoczne są dane z poprzedniej synchronizacji. Aby pobrać aktualne dane z serwerów i katalogów, kliknij **Synchronizuj teraz**.

### Kiedy pojawi się alert

- Kontrola odbywa się po włączeniu przypomnień i zmianie ich ustawień, przy uruchomieniu dodatku, co 24 godziny podczas działania Thunderbirda oraz po udanym imporcie odbiorców przez dodatek. Działa również bez skonfigurowanych katalogów i przy wyłączonej synchronizacji cyklicznej. Po ręcznym imporcie w menedżerze Thunderbirda najbliższa kontrola obejmie nowe certyfikaty.
- Dla progu 30 dni możliwe są cztery etapy. Pierwszy przypada na 30 dni przed wygaśnięciem, kolejne na 7 dni, 1 dzień oraz po wygaśnięciu. Krótszy próg pomija wcześniejsze etapy. Po dłuższej przerwie dodatek zgłasza tylko aktualny etap. Alert o wygaśnięciu dotyczy maksymalnie ostatnich 7 dni. Kontrola uwzględnia wszystkie pasujące certyfikaty w profilu, również starsze zachowane po odnowieniu.
- Jeden zbiorczy komunikat podaje liczbę nowych przypomnień w obu grupach i liczbę wygasłych. Kliknięcie prowadzi do karty **Ważność** w środowiskach obsługujących kliknięcia powiadomień. Dostarczenie komunikatu na pulpit zależy od ustawień systemu. W profilu zapisywane są odciski SHA-256 i ostatni zgłoszony etap oraz czasy i liczniki kontroli. Powtórzenie kontroli na tym samym etapie nie wywołuje kolejnego alertu.
- Wykrywanie certyfikatów osobistych opiera się na typie USER_CERT w NSS. Alerty nie obejmują urzędów CA ani plików dostępnych wyłącznie w źródłach. Kontrola terminu nie weryfikuje zaufania i nie odnawia certyfikatów. Wyłączenie obu grup usuwa harmonogram przypomnień.

Test granic czasowych uruchomisz poleceniem `node tests/expiry-stages.cjs`. Integracyjny test `tests/expiry.py` wchodzi w skład zestawu opisanego na końcu instrukcji.

## Wersja 0.6.1 • Nagłówek tworzonej wiadomości

Pasek S/MIME zajmuje osobny wiersz nad tematem i dopasowuje kolory do okna Thunderbirda. Po aktualizacji otwórz ponownie okno pisania. Główny panel pozostaje jasny.

## Wersja 0.6.0 • S/MIME w oknie pisania wiadomości

1. Po aktualizacji otwórz nową wiadomość. Wpisz odbiorców w polach **Do**, **DW** i **UDW**. Nad tematem pojawi się pasek S/MIME. Wartość 2/3 oznacza, że dla dwóch spośród trzech sprawdzonych adresów Thunderbird wybrał certyfikat, który przeszedł lokalną weryfikację.
2. Kliknij **Szczegóły**, aby zobaczyć wyniki według adresów. Rozwinięcie listy pokazuje również adresy UDW. Sam pasek jest elementem okna i nie jest dopisywany do wiadomości.
3. **Rozwiąż problem** otwiera diagnostykę konkretnego adresu w głównym oknie. Gdy certyfikat jest tylko w źródle, wybierz **Porównaj certyfikaty**. Sprawdź adres, odcisk i zaufanie przed importem. Przy błędzie zaufania sprawdź urzędy CA. Przy braku certyfikatu sprawdź pisownię adresu, aliasy i źródła.
4. Wróć do okna tworzenia wiadomości. Użyj **Sprawdź ponownie** po zmianach w magazynie certyfikatów. Dodatek ponawia sprawdzenie także po zmianie adresów, powrocie do okna i zakończeniu synchronizacji.
5. W ustawieniach dodatku w sekcji **Powiadomienia** możesz wyłączyć sprawdzanie odbiorców i zmienić próg ostrzeżenia o ważności. Kliknij **Zapisz zmiany**. Ustawienie administracyjne `composeChecks` domyślnie ma wartość `true`.

### Jak interpretować wynik

- **Zaufany · wybrany** oznacza, że Thunderbird wskazał certyfikat, a lokalna weryfikacja NSS zakończyła się powodzeniem. **Wkrótce wygasa** i **Dostępny nowszy** dotyczą nadal działającego certyfikatu. Nowszy kandydat pochodzi z ostatniego skanowania.
- **Certyfikat tylko w źródle** oznacza dostępnego kandydata z ostatniego skanu. Możliwość importu zależy od trybu i reguł źródła. Nieaktualne źródło wymaga ponownego odczytu.
- **Niezaufany certyfikat**, **Wygasł**, **Niewybrany lub nieważny** i **Brak certyfikatu** wymagają sprawdzenia. W diagnostyce można zobaczyć szczegóły NSS. Nie zmieniaj zaufania na podstawie samego komunikatu.
- Kontrola jest informacyjna. Nie potwierdza konfiguracji nadawcy, włączenia S/MIME, unieważnienia online ani możliwości odszyfrowania wiadomości przez odbiorcę. Dodatek nie ustawia szyfrowania, nie blokuje wysyłki i nie zmienia listy adresatów. Przed wysłaniem sprawdź natywne ustawienia oraz ostrzeżenia Thunderbirda.
- W jednym oknie sprawdzanych jest maksymalnie 50 unikatowych adresów. Powtarzające się adresy pojawiają się raz, przy pierwszym polu. Listy adresowe, niekompletne wpisy i odbiorcy poza limitem wymagają osobnego sprawdzenia. Po wpisaniu adresu odczekaj chwilę na wynik i zatwierdź adres w Thunderbirdzie.
- Kontrola korzysta z NSS i wyników wcześniejszej synchronizacji. Nie wywołuje pobierania z WebDAV ani HTTPS przy wpisywaniu adresu. Przekazanie odbiorcy do diagnostyki używa jednorazowego identyfikatora ważnego przez 30 sekund. Adres z okna pisania nie jest umieszczany w URL ani dopisywany do historii synchronizacji. Same certyfikaty, raporty i wyniki skanów mogą zawierać adresy e-mail.

## Wersja 0.5.0 • WebDAV przez HTTPS

Ten wariant służy do odczytu publicznych certyfikatów odbiorców z jednego katalogu WebDAV. Nie wymaga pliku index.json. Serwer musi obsługiwać uwierzytelnianie Basic przez HTTPS, metodę PROPFIND z Depth 1 oraz GET. Integracja używa standardowego WebDAV, bez API producentów. Zgodność z konkretnym modelem Synology lub QNAP zależy od konfiguracji urządzenia i wymaga testu. Klient nie wysyła poleceń zmieniających pliki na serwerze.

### Konfiguracja

1. Na serwerze włącz WebDAV przez HTTPS. Przygotuj oddzielne konto z odczytem tylko wskazanego katalogu. Użyj adresu obsługi WebDAV i certyfikatu TLS zaufanego przez Thunderbirda. Nie podawaj adresu panelu administracyjnego ani linku do udostępniania. Jeśli serwer wymaga dodatkowego składnika logowania, użyj zgodnego hasła aplikacji.
2. Umieść w katalogu wyłącznie publiczne pliki .cer odbiorców. Nie udostępniaj tam kluczy prywatnych. Podfoldery i inne rozszerzenia są pomijane. Dla kolejnego katalogu utwórz oddzielne źródło.
3. Po instalacji otwórz ponownie kartę wtyczki. Jeśli uruchomił się pierwszy kreator folderów, wybierz **Pomiń konfigurację**. Otwórz **Katalogi źródłowe → Dodaj źródło → WebDAV · NAS**.
4. Wpisz nazwę, adres katalogu, np. `https://nas.example.com:5006/Certyfikaty/`, login i hasło. Port w przykładzie zastąp portem ze swojego serwera. Nie dodawaj parametrów, loginu ani hasła do adresu. Wybierz **Dalej** i przyznaj dostęp HTTPS do hosta. Zgoda na host obejmuje wszystkie porty. Dane logowania są przypisane do konkretnego źródła i pełnego adresu katalogu wraz z portem.
5. Ustaw **Tylko audyt**, harmonogram i opcjonalny filtr domen. Wybierz **Pokaż podgląd**. Po sprawdzeniu wyników wybierz **Zapisz źródło**. Kliknij **Synchronizuj to źródło**. Zmiana trybu importu wymaga zgodności z ustawieniami ogólnymi.
6. **Testuj dostępność** sprawdza listę katalogu. Dopiero podgląd i synchronizacja odczytują pliki. Przed importem wtyczka ponownie sprawdza obecność pliku, pobiera go i porównuje odcisk SHA-256. Obowiązuje weryfikacja NSS.
7. **Edytuj** otwiera od razu ustawienia połączenia. Pozostaw oba pola konta puste, aby zachować bieżące dane, albo wypełnij oba, aby je wymienić. Zmiana adresu wymaga ponownego podania danych.

### Dane konta i ograniczenia

- Login i hasło trafiają po zapisaniu źródła do menedżera haseł Thunderbirda pod wpisem smime-dav. Ochrona zależy od profilu i konfiguracji hasła głównego. Gdy menedżer jest zablokowany, synchronizacja może wymagać odblokowania. Podgląd z nowymi danymi nie zapisuje ich w menedżerze.
- Eksport JSON zawiera adres, nazwę i reguły źródła. Nie zawiera loginu, hasła ani identyfikatora wpisu menedżera. Na nowym profilu trzeba przyznać dostęp i wpisać dane w edycji. Nie blokuj edycji listy WebDAV polityką administracyjną przed skonfigurowaniem konta. Nazwy źródeł, serwerów i plików mogą występować w historii.
- **Odłącz** usuwa źródło i próbuje usunąć jego dane logowania. Jeżeli menedżer odmówi, usuń stary wpis smime-dav ręcznie. Przed odinstalowaniem rozszerzenia odłącz źródła. **Dostęp HTTPS → Cofnij dostęp** wstrzymuje pobieranie dla całego hosta, zachowując konfigurację i konto.
- Limity odczytu to 100 plików .cer, 256 KiB na plik, 512 KiB na odpowiedź katalogu i 30 sekund na skan źródła. Serwer zwracający przekierowanie, adres spoza folderu, dane zamiast odpowiedzi WebDAV lub błędny certyfikat TLS może spowodować błąd. Sprawdź adres końcowy, uprawnienia odczytu i obsługę metody PROPFIND. Digest, OAuth, logowanie formularzem i skan rekurencyjny WebDAV pozostają poza zakresem tego wydania.

## Wersja 0.4.0 • Źródła HTTPS

1. Otwórz **Katalogi źródłowe → Dodaj źródło → HTTPS · Plik lub indeks**. Przy pierwszym uruchomieniu możesz pominąć konfigurację folderu.
2. Wprowadź nazwę i pełny adres HTTPS. Podaj adres pojedynczego certyfikatu, np. `https://pki.example.com/certyfikaty/anna.cer`, albo listy `https://pki.example.com/certyfikaty/index.json`.
3. Kliknij **Dalej** i przyznaj dostęp do wskazanego hosta. Zgoda obejmuje HTTPS na całym hoście, także na innych portach. Anulowanie kreatora i odłączenie źródła nie cofają zgody. W **Katalogi źródłowe → Dostęp HTTPS** możesz sprawdzić i odebrać uprawnienia, również dla hostów bez aktywnego źródła.
4. Ustaw tryb, harmonogram i dozwolone domeny. Na początek wybierz audyt. **Pokaż podgląd** pobiera zawartość bez importowania jej do NSS. Sprawdź odczytane dane i użyj **Zapisz źródło**. Synchronizację uruchom z panelu. Edycja zaczyna się od adresu, bez ponownego wyboru dostawcy.
5. Przy źródle indeksowym **Testuj dostępność** sprawdza sam indeks. Podgląd i synchronizacja odczytują także wymienione pliki.

Przykład pliku `index.json` w UTF-8 umieszczonego obok publicznych certyfikatów odbiorców na wewnętrznym serwerze HTTPS

```json
{"files":["anna.cer","jan.kowalski.cer"]}
```

- Do 100 różnych nazw na indeks. Nazwa zaczyna się od litery ASCII lub cyfry. Dozwolone są litery ASCII, cyfry i znaki `@._+-`. Rozszerzenie .cer, maksymalnie 185 znaków łącznie. Bez ścieżek, spacji i adresów URL. Indeks do 32 KiB, plik do 256 KiB. Limit czasu odczytu źródła wynosi 30 s. Import ponownie pobiera dany plik, sprawdza obecność w indeksie, odcisk i zaufanie NSS.
- Serwer musi pozwalać na odczyt bez logowania. Żądania GET nie zawierają cookies ani danych logowania. Serwer widzi adres klienta i żądane ścieżki. URL jest przechowywany w profilu i może trafić do eksportu konfiguracji. Nie umieszczaj w nim sekretów. Parametry zapytania, fragmenty, dane logowania i przekierowania są odrzucane. Używaj zaufanego serwera wewnętrznego. Nie publikuj plików prywatnych ani list pracowników w internecie.
- Przy imporcie ustawień użyj `"provider":"https"` oraz `"path":"https://pki.example.com/certyfikaty/index.json"`. Dostęp przyznasz w **Katalogi źródłowe → Dostęp HTTPS → Zezwól** również dla źródeł zarządzanych przez administratora.
- To bezpośredni odczyt HTTP przez TLS. Udostępnianie plików przez strony logowania chmur, OAuth, FTP i SFTP nie jest obsługiwane.

## Wersja 0.3.2 • Edycja źródła

Wybór typu pojawia się tylko podczas dodawania źródła. Edycja zaczyna się od połączenia i zachowuje dotychczasowy typ. Aby przejść z katalogu lokalnego na SMB lub odwrotnie, dodaj nowe źródło.

## Wersja 0.3.1 • Układ okien

Oddzielne numery kroków w kreatorach źródeł i certyfikatów osobistych. Szerszy panel synchronizacji i przyciski dopasowane do długości tekstu.

## Wersja 0.3.0 • Źródła i harmonogramy

Zainstaluj XPI na poprzedniej wersji i otwórz panel ponownie. Dotychczasowe źródła dziedziczą tryb, interwał i harmonogram. Filtr domen jest dla nich domyślnie pusty. W przypadku aktualizacji nie trzeba powtarzać pierwszej konfiguracji.

1. W menu wybierz **Katalogi źródłowe → Dodaj źródło**. Wybierz folder lokalny, dysk mapowany lub udział SMB przez UNC. Folder synchronizowany przez klienta chmurowego traktuj jak lokalny. Pliki muszą być dostępne w systemie. Wydanie nie loguje się bezpośrednio do usług chmurowych.
2. Wpisz nazwę i ścieżkę albo wybierz katalog z dysku. Kliknij **Testuj dostępność**. Dla SMB uprawnienia zapewnia sesja systemowa. Wtyczka nie przyjmuje danych logowania do serwera.
3. Zaznacz gałęzie w drzewie i zdecyduj, czy uwzględniać podfoldery. Po włączeniu rekursji odznaczanie podfolderów dodaje wykluczenia.
4. Ustaw tryb źródła. Globalny audyt wyklucza każdy import odbiorców. Globalny tryb ręczny pozwala najwyżej na import zatwierdzony przez użytkownika. Przy globalnym trybie automatycznym każde źródło może działać w trybie audytu, ręcznym lub automatycznym. Tryb „Z ustawień ogólnych” zmienia się wraz z ustawieniem globalnym.
5. Ustaw interwał od 5 do 1440 minut albo pozostaw puste pole. Osobno zaznacz skanowanie przy starcie i odczyty cykliczne. Oba przełączniki ogólne są nadrzędne. Zablokowany interwał administratora ma pierwszeństwo. Pełny harmonogram działa przy uruchomionym Thunderbirdzie.
6. Opcjonalnie wpisz dozwolone domeny oddzielone przecinkiem, np. firma.pl, oddzial.firma.pl. Każdy adres w certyfikacie musi należeć do jednej z podanych domen. Dopasowanie jest dokładne, bez automatycznego uwzględniania subdomen. Podawaj nazwy ASCII bez @ i gwiazdek, dla domen międzynarodowych użyj Punycode. Puste pole dopuszcza wszystkie domeny. Filtr dotyczy wyłącznie tego źródła. Nie blokuje innych źródeł ani odrębnego importu plików.
7. Kliknij **Pokaż podgląd**. Podsumowanie dotyczy całego odczytu. Lista pokazuje do 40 pozycji. Podgląd nie importuje plików ani nie zapisuje ustawień. Zapisz źródło, a następnie użyj **Synchronizuj to źródło**. Przycisk **Synchronizuj teraz** na górnym pasku obejmuje wszystkie aktywne źródła.
8. Wybierz nazwę źródła, aby zobaczyć jego czas odczytu, ostatnią udaną próbę, liczbę odfiltrowanych plików i planowany odczyt. **Historia** w panelu źródła otwiera operacje filtrowane po tym katalogu. **Odłącz** usuwa konfigurację źródła z aktywnego wykazu. Nie kasuje plików ani zawartości NSS.

Po nieudanej próbie odczytu katalogu bez wyników poprzednia lista pozostaje do podglądu. Import z tej kopii jest blokowany. Źródła z harmonogramem ponawiają odczyt po 5, 10, 20 minutach i dalej z podwajanym odstępem, maksymalnie do ustawionego interwału. Udany odczyt przywraca zwykły rytm. Odczyt częściowy pokazuje dostępną część. Każdy import nadal sprawdza aktualny plik i odcisk SHA-256. Po zmianie zakresu lub domen ponów synchronizację.

### Polityka źródeł

Przykładowy wpis w tablicy sources w ustawieniach administratora lub konfiguracji JSON

```json
{
  "id": "biuro",
  "name": "Biuro",
  "path": "C:\\Certyfikaty",
  "active": true,
  "folders": [""],
  "recursive": true,
  "excluded": ["Archiwum"],
  "mode": "manual",
  "startup": true,
  "scheduled": true,
  "interval": 15,
  "domains": ["example.com"]
}
```

Stosuj unikatowe stabilne id. Tryby źródła to inherit, audit, manual, auto. Wartość null dla interval oznacza dziedziczenie. Typ folder lub smb wynika ze ścieżki. Kod obsługi źródeł znajduje się w extension/providers.js.

## Urzędy CA i błąd -8179

Dodatek pracuje na magazynie NSS bieżącego profilu. Przed zmianami zamknij Thunderbird i wykonaj kopię profilu. Wersja 0.2.0 dodaje osobne operacje administracyjne CA. Tryb audytu blokuje automatyczne importy. Nadal można ręcznie zaakceptować zmianę w zakładce Urzędy CA.

1. Zainstaluj XPI na poprzedniej wersji i otwórz panel ponownie. Wybierz **Urzędy CA → Nieznany wystawca**. Odczytaj pełną nazwę wystawcy problematycznego wpisu. Ta lista pochodzi z ostatniego skanowania. Kod NSS -8179 nie wskazuje, którego ogniwa brakuje.
2. Poproś administratora wystawcy o publiczny łańcuch CA dla poczty i niezależne potwierdzenie odcisków SHA-256. Nie korzystaj z pliku P12/PFX kontrahenta. Zweryfikuj, że Twoja organizacja dopuszcza zaufanie do wskazanego głównego CA.
3. Sprawdź, co już znajduje się w **Magazynie NSS**. Jeżeli właściwy urząd główny ma zaufanie S/MIME, uzupełnij wyłącznie brakujące certyfikaty pośrednie. Użyj **Importuj CA → Podgląd → Dodaj do NSS** dla każdego pliku. Dodatek przyjmuje pojedyncze aktualne certyfikaty CA z Basic Constraints CA i Key Cert Sign, DER lub PEM do 256 KiB, z rozszerzeniem CER, CRT, DER lub PEM.
4. Jeżeli brakuje zatwierdzonego głównego CA, dodaj go tak samo. Następnie dla nowego wpisu użyj **Nadaj zaufanie S/MIME**. Wklej odcisk zweryfikowany u wystawcy niezależnym kanałem. Nie kopiuj odcisku z samego podglądu jako dowodu pochodzenia. Zmiana obejmuje cały profil i może dotyczyć wielu domen.
5. Wybierz **Sprawdź ponownie**. Przycisk ponownie czyta źródła odbiorców w trybie audytu. Po poprawnej weryfikacji otwórz **Porównanie**, zaznacz właściwy certyfikat odbiorcy i zatwierdź import w trybie ręcznym albo uruchom synchronizację w trybie automatycznym. Sprawdź adres w **Diagnostyce** i otwórz nowe okno wiadomości.
6. W razie potrzeby wybierz **Cofnij zaufanie** i powtórz sprawdzanie. Cofnięcie usuwa bezpośrednie zaufanie S/MIME do tego CA. Nie usuwa certyfikatów i nie wyklucza innej poprawnej ścieżki zaufania.

### Ograniczenia i historia

- Etykieta „Główny” oznacza zgodność nazwy wystawcy i podmiotu. To wskazówka, która nie potwierdza autentyczności. O poprawności łańcucha odbiorcy rozstrzyga NSS.
- Zmiana zaufania przez dodatek jest dostępna tylko dla głównych CA wprowadzonych przez ten dodatek bez zaufania TLS. Wbudowane i wcześniej zainstalowane urzędy pozostają w widoku tylko do odczytu. Zmiany w NSS pozostają po odinstalowaniu rozszerzenia. Nie usuwaj dodatku przed ewentualnym cofnięciem zaufania.
- Weryfikacja jest lokalna. **Historia CA** przechowuje 250 ostatnich udanych operacji dodatku w profilu. To dziennik lokalny, który nie obejmuje zmian wprowadzonych innymi narzędziami.
- **Folder CA** czyta do 100 plików z jednego katalogu bez podkatalogów. Wskazanie folderu przez użytkownika umożliwia przegląd i ręczne dodawanie. Nie nadaje automatycznie zaufania. Przeniesienie lub usunięcie pliku z folderu nie usuwa wpisów NSS.

### Polityka opcjonalna

Administrator może rozszerzyć wartość JSON istniejącej zablokowanej preferencji extensions.smimecertsync.policy o pole ca. Przykład celowo nie zawiera zatwierdzonych odcisków.

```json
{"ca":{"folder":"C:\\FirmoweCA","auto":false,"pins":[]}}
```

W pins umieść odrębny pełny SHA-256 DER dla każdego zatwierdzonego certyfikatu, 64 znaki szesnastkowe, opcjonalnie rozdzielone dwukropkami między bajtami. Pusta lista blokuje nowe importy CA i nadawanie zaufania w dodatku. Nie blokuje cofania zaufania. Nie jest to globalna blokada menedżera Thunderbirda.

Tylko podczas skanowania obejmującego co najmniej jedno źródło odbiorców w trybie automatycznym i przy ca.auto równym true dodatek przed skanowaniem wczytuje nowe pasujące pliki z folderu administratora. Główne CA z tej listy otrzymują zaufanie do poczty, a pośrednie są zapisywane bez bezpośredniego zaufania. Wpisy już obecne w NSS są pomijane, również po ręcznym cofnięciu zaufania. Usunięcie odcisku z polityki nie cofa wcześniejszej decyzji. Harmonogram wymaga aktywnego źródła odbiorców.

## Certyfikaty osobiste

Zainstaluj XPI jako aktualizację wersji 0.1.1. Identyfikator dodatku pozostał ten sam. Do pracy z certyfikatami osobistymi nie potrzebujesz katalogu źródłowego. Jeżeli po pierwszej instalacji widzisz kreator katalogów, zamknij go. Przed zmianami wykonaj kopię profilu i zamknij edytor ustawień konta w Thunderbirdzie.

1. Wybierz **Moje certyfikaty → Importuj P12 / PFX**. Wskaż tożsamość pocztową i przejdź dalej.
2. Kliknij **Otwórz menedżer**. W zakładce z własnymi certyfikatami użyj funkcji importu. Wskaż własny zaufany plik P12 lub PFX. Hasło wpisz w oknie Thunderbirda.
3. Zamknij menedżer i kliknij **Sprawdź po imporcie**. Porównaj adres, wystawcę, ważność i przeznaczenia. Gdy importujesz kilka wpisów, wybierz właściwy certyfikat z listy. Możesz też wybrać wcześniej zaimportowany certyfikat.
4. Zaznacz zastosowania i wybierz **Zapisz przypisanie**. Niezaznaczone zastosowanie zachowuje wcześniejszy wybór. Anulowanie kreatora pozostawia w profilu certyfikaty już zaimportowane przez Thunderbird.
5. W **Kontach pocztowych** możesz wybrać osobne certyfikaty do podpisywania i szyfrowania. Włączanie podpisu i wymóg szyfrowania dotyczą całej tożsamości, także przy użyciu OpenPGP. Dodatek nie zmienia preferowanej technologii ani samoistnie nie wyłącza wymogu szyfrowania. Test konfiguracji pokazuje zapisany stan. Po zmianach otwórz nowe okno wiadomości.
6. **Odnów** przełącza konto na już wydany certyfikat z późniejszą datą końcową. Jeśli masz dopiero plik P12, użyj importu. Poprzedni klucz pozostaje w profilu.
7. **Kopia zapasowa** otwiera menedżer z zaznaczonymi wpisami. Sprawdź zaznaczenie, kliknij przycisk kopii zapasowej w Thunderbirdzie, ustaw silne hasło i zapisz plik w bezpiecznym miejscu. Niektóre tokeny sprzętowe blokują eksport.
8. W **Diagnostyce** sprawdź osobno konto nadawcy i adres odbiorcy. Błąd -8179 oznacza nieznanego wystawcę. Administrator powinien zweryfikować łańcuch CA. Sama diagnostyka nie zmienia zaufania urzędom.

NSS klasyfikuje certyfikaty użytkownika na podstawie powiązania z kluczem. Diagnostyka sprawdza klasyfikację, daty, adres oraz lokalne wyniki weryfikacji NSS. Nie wykonuje próbnego podpisu ani faktycznego odszyfrowania. W przypadku tokena sprawdź także jego podłączenie i dostępność. Certyfikaty publiczne pasujące do adresu konta mogą pojawić się na liście z informacją o braku klucza. Tryb audytu dotyczy synchronizacji odbiorców. Ręczne operacje w menedżerze i zatwierdzone zmiany konta są osobnymi działaniami.

## Certyfikaty i dane

- Plik `.cer` może zawierać pojedynczy certyfikat w DER lub PEM. To samo DER w opakowaniu PEM ma identyczny odcisk SHA-256.
- Rozszerzenie porównuje zawartość katalogów z NSS. Oddzielnie pokazuje obecność wpisu, ważność oraz wynik lokalnej weryfikacji NSS dla szyfrowania S/MIME.
- Import sprawdza aktualny odcisk, ważność, przeznaczenie, adres e-mail i zaufanie przed zapisem. Materiał CA, PFX/P12 oraz paczki certyfikatów są pomijane. Do dodawania CA służy osobna zakładka Urzędy CA.
- Lokalna weryfikacja NSS korzysta z danych dostępnych w profilu. Rozszerzenie nie pobiera online informacji o unieważnieniu w trakcie synchronizacji.
- W razie niedostępności źródła panel oznacza częściowy wynik. Zaimportowane wcześniej certyfikaty pozostają w NSS. Ponowienie synchronizacji nie usuwa ani nie zastępuje wpisów, nie modyfikuje zaufania i nie importuje kluczy prywatnych.
- Skanowanie raportuje limity 10 000 plików certyfikatów i 2 000 katalogów na źródło oraz limit 256 KiB na plik. Raporty i konfigurację można eksportować lokalnie. Dodatek nie stosuje telemetrii.

## Polityka administratora

Dodatek odczytuje zablokowaną preferencję tekstową `extensions.smimecertsync.policy`. Każdy podany klucz blokuje odpowiednie pole w interfejsie i obowiązuje także podczas importu konfiguracji. W istniejącym `distribution/policies.json` można dodać wpis do sekcji `Preferences`:

```json
{
  "policies": {
    "Preferences": {
      "extensions.smimecertsync.policy": {
        "Value": "{\"mode\":\"manual\",\"interval\":30,\"scheduled\":true}",
        "Status": "locked"
      }
    }
  }
}
```

Dostępne klucze to `alertOwn`, `alertRecipients`, `composeChecks`, `mode` (`audit`, `manual`, `auto`), `startup`, `scheduled`, `interval`, `notify`, `language`, `theme`, `scale`, `expires` i `sources`. Źródła mają pola `id`, `name`, `path`, `active`, `recursive`, `folders` i opcjonalnie `excluded`. W listach katalogów pusty ciąg oznacza korzeń, a względne podkatalogi zapisuje się z separatorem `/`.

[Zarządzanie politykami Thunderbirda](https://enterprise.thunderbird.net/manage-updates-policies-and-customization/managing-thunderbird-policies/customizing-thunderbird-using-policies-json)

## Budowanie

```bash
python3 build.py
```

Projekt używa wbudowanych API Thunderbirda i nie wymaga instalacji zależności Node. Kod UI jest w `extension/ui-070`, a integracja NSS i odczyt katalogów w `extension/experiments/native.js`. Manifest deklaruje minimalną wersję Thunderbirda 140.0.

## Test odbiorcy

Wybierz Ustawienia → Diagnostyka. Wpisz pojedynczy adres z pola Do i kliknij Sprawdź odbiorcę. Test wywołuje asyncFindCertByEmailAddr na nowym obiekcie nsIMsgComposeSecure, porównuje wynik z bieżącą bazą NSS i ostatnim skanowaniem. Ocena zaufania przy każdym wpisie korzysta z lokalnej weryfikacji NSS. Wynik wyszukiwania może różnić się od stanu wcześniej otwartego okna lub wyniku po dodatkowym wyszukiwaniu LDAP. Test nie sprawdza certyfikatu nadawcy, nie wysyła wiadomości i nie zmienia zaufania. Przycisk Kopiuj raport dla wsparcia dotyczy osobnych testów ogólnych. Logika importu z 0.1.0 pozostała bez zmian.

## Testy CA i źródeł

W jednorazowym środowisku testowym Linux z Pythonem 3, OpenSSL, wolnym portem 28289 i testową instalacją Thunderbirda wykonaj po zbudowaniu XPI polecenie `bash tests/test-ca.sh /ścieżka/do/thunderbird`. Uruchomienie tworzy lokalne syntetyczne klucze w katalogu tests i jednorazowe profile w katalogu tymczasowym. Używaj odizolowanego środowiska. Nie dołączaj wygenerowanych materiałów do publikowanej paczki.
