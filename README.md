# Gitlab MR Checker

Rozszerzenie dla Firefoksa oraz Chrome i innych przeglądarek opartych na Chromium (np. Brave),
które prosi o potwierdzenie utworzenia, zapisania edycji
lub ręcznego merge merge requesta (MR) w GitLabie, gdy zaznaczono usunięcie brancha
źródłowego lub squash. Kontrolę można zawęzić do wybranych branchy źródłowych. Działa lokalnie na wskazanym przez użytkownika serwerze GitLab,
bez tokenów i wywołań API GitLaba.

**Automatic merge nie jest sprawdzany.** Dodatek pomija zarówno włączenie auto-merge,
jak i późniejsze wykonanie merge przez serwer. Ręczny „Merge immediately” jest sprawdzany.

Wersja Firefox używa Manifest V2, a wersja dla Chromium Manifest V3 ([szczegóły](browsers/chrome/README.md)).
Obie korzystają z tego samego kodu w `src/`.

## Szybki start

Wymagany jest **Firefox 142 lub nowszy** albo przeglądarka oparta na **Chromium 108
lub nowszym** (Chrome, Brave i inne). Do budowania ze źródeł potrzebny jest **Node.js 18
lub nowszy**. Budowanie nie wymaga instalacji zależności npm.

### Firefox

Do instalacji tymczasowej pobierz repozytorium i uruchom w jego katalogu
`node scripts/build.cjs firefox`.

1. Otwórz `about:debugging#/runtime/this-firefox`.
2. Kliknij „Wczytaj tymczasowy dodatek” (Load Temporary Add-on) i wskaż
   `dist/firefox/manifest.json`.
3. W otwartej stronie ustawień wpisz adres serwera, np. `https://gitlab.example.com`,
   i kliknij „Zapisz i włącz”.
4. Zaakceptuj dostęp do wskazanej domeny i odśwież wszystkie otwarte karty GitLaba.

Ustawienia można ponownie otworzyć ikoną dodatku na pasku narzędzi lub przez opcje
w `about:addons`. Tymczasowa instalacja znika po ponownym uruchomieniu Firefoksa.
Stałą instalację opisuje sekcja [Pakowanie i podpisywanie](#pakowanie-i-podpisywanie).

### Chrome, Brave i inne przeglądarki Chromium

1. Pobierz `gitlab-mr-checker-X.Y.Z-chrome.zip` z [GitHub Releases](../../releases)
   i rozpakuj do katalogu, który zachowasz do kolejnych aktualizacji.
2. Otwórz `chrome://extensions` w Chrome lub `brave://extensions` w Brave.
3. Włącz „Tryb dewelopera” (Developer mode).
4. Kliknij „Załaduj rozpakowane” (Load unpacked) i wskaż katalog zawierający `manifest.json`.
5. W ustawieniach dodatku wpisz adres serwera i kliknij „Zapisz i włącz”.
6. Zaakceptuj dostęp do wskazanej domeny i odśwież wszystkie otwarte karty GitLaba.

Ustawienia można ponownie otworzyć ikoną dodatku lub przez „Szczegóły” → „Opcje rozszerzenia”.
Jeśli budujesz ze źródeł, uruchom `node scripts/build.cjs chrome` i w kroku 4 wskaż
katalog `dist/chrome/`.

**Aktualizacja ręczna.** Paczka ZIP nie aktualizuje się automatycznie.

1. Pobierz nowy ZIP. Wyczyść zawartość **tego samego katalogu**, z którego przeglądarka
   ładuje dodatek, i rozpakuj tam nową wersję.
2. Kliknij ↻ przy dodatku na stronie rozszerzeń lub uruchom ponownie przeglądarkę.
3. Odśwież otwarte karty GitLaba.
4. Sprawdź numer wersji w stopce strony ustawień dodatku.

Stałe ID z pola [`key` w manifeście](https://developer.chrome.com/docs/extensions/reference/manifest/key)
pozwala zachować ustawienia i dostęp do domeny podczas aktualizacji. Przy przejściu
z wcześniejszej wersji bez `key` przeglądarka może potraktować dodatek jako nową
instalację. Wtedy usuń poprzednią instalację, wczytaj nową wersję i ponownie skonfiguruj dostęp.
Jeśli po aktualizacji ochrona nie działa, zapisz ponownie adres serwera w ustawieniach dodatku
i odśwież karty GitLaba. Zapis sprawdza rejestrację skryptów i odtwarza ją w razie potrzeby.

W przeglądarkach zarządzanych centralnie administrator może zablokować tryb dewelopera,
np. polityką [`ExtensionDeveloperModeSettings`](https://chromeenterprise.google/policies/extension-developer-mode-settings/).
W takim środowisku instalacja wymaga udostępnienia dodatku w Chrome Web Store lub
wymuszenia instalacji przez administratora.

## Działanie

Okno potwierdzenia wymienia zaznaczone opcje: usunięcie brancha źródłowego po merge
oraz scalenie commitów (squash), a także branch źródłowy, jeśli udało się go odczytać. Dodatek odczytuje stan checkboxów i nie zmienia ich wartości.

| Akcja | Zachowanie |
| --- | --- |
| Branch źródłowy odczytany i niepasujący do listy | Akcja przechodzi bez pytania, także przy nieczytelnych opcjach merge. |
| Utworzenie lub zapis edycji MR | Pytanie, jeśli zaznaczono co najmniej jedną z kontrolowanych opcji. |
| Ręczny Merge, „Merge immediately” lub wariant „Merge now” dla merge train | Kontrola aktualnych checkboxów w panelu merge, także zaznaczonych i zablokowanych ustawieniami projektu. |
| Rozpoznany przycisk ręcznego merge, ale brak odczytu opcji | Pytanie z ostrzeżeniem, aby sprawdzić opcje w panelu GitLaba. |
| Brak zaznaczonych opcji przy poprawnym odczycie | Akcja przechodzi bez pytania. |
| Włączenie lub wykonanie automatic merge | Bez kontroli i bez pytania. |

„Zapisz MR” lub „Kontynuuj merge” wznawia pierwotną akcję.
„Wróć do MR”, Esc lub kliknięcie tła zamyka okno bez wykonania akcji.
Początkowy fokus jest na przycisku anulowania. Zmiana opcji lub brancha źródłowego podczas wyświetlania
pytania powoduje ponowną kontrolę przed wznowieniem akcji.

### Branche źródłowe wymagające potwierdzenia

Lista w ustawieniach dodatku określa, dla których branchy źródłowych działa kontrola.
Domyślna wartość `*` oznacza wszystkie. Aby pytać tylko przy branchach długożyjących, wpisz np.:

```text
main
master
develop
release/*
```

- Jeden wzorzec na linię. Puste linie i spacje na brzegach są ignorowane, a pustej listy nie da się zapisać.
- Zapis odrzuca też wzorce, które nie mogą pasować do brancha, np. kilka nazw w jednej linii lub `release/`,
  oraz przecinki i średniki. Branch z przecinkiem w nazwie można objąć wzorcem z `*`.
- Wzorzec musi pasować do całej nazwy, z rozróżnianiem wielkości liter.
- `*` zastępuje dowolny ciąg znaków, także z `/`. Pozostałe znaki są dosłowne.
- Jeśli brancha nie da się pewnie odczytać, kontrola działa jak dla brancha z listy, a okno
  o tym ostrzega. Dotyczy to też wartości z `:`, np. `grupa/projekt:main`. Nazwy branchy
  w MR z forków nie są osobno obsługiwane.
- **Po zmianie listy odśwież otwarte karty GitLaba.**

Odczyt nazwy zależy od wersji GitLaba. Strukturę stron sprawdzono na GitLabie 19.6.4.

## Konfiguracja i prywatność

- Podaj sam adres HTTPS serwera, bez ścieżki projektu, danych logowania, parametrów
  i fragmentu URL. HTTP i niestandardowe porty nie są obsługiwane.
- Obsługiwany jest jeden skonfigurowany serwer naraz. Dodatek nie zawiera firmowego adresu.
- Manifest deklaruje `https://*/*` jako uprawnienie opcjonalne, aby umożliwić wybór
  serwera. Dostęp jest przyznawany tylko do wskazanej domeny.
- Bez konfiguracji lub zgody na dostęp ochrona pozostaje wyłączona.
- Adres i lista branchy są zapisywane w `storage.local`, bez synchronizacji przez konto.
  Przy uruchomieniu dodatek odtwarza ochronę na podstawie ustawienia i uprawnienia.
- Po poprawnej zmianie adresu poprzednie uprawnienie jest usuwane.
  **Odśwież wszystkie otwarte karty GitLaba po konfiguracji lub zmianie serwera**:
  wyrejestrowanie skryptu nie usuwa obsługi zdarzeń z już otwartej strony.
- Dodatek nie zbiera ani nie przesyła danych, nie korzysta z tokenów ani cookies
  i nie przechwytuje ruchu sieciowego. Lokalnie przechowuje wyłącznie adres serwera
  i listę branchy źródłowych.

Odinstalowanie usuwa lokalne dane dodatku. Instalacja tymczasowa nie gwarantuje
zachowania ustawień między sesjami.

## Polecenia

Wszystkie polecenia uruchamiaj z katalogu głównego repozytorium.

| Polecenie | Opis |
| --- | --- |
| `node --test tests/*.test.cjs` | Testy automatyczne bez instalacji zależności. |
| `node scripts/build.cjs firefox` | Budowanie plików rozszerzenia w `dist/firefox/`, bez testów i archiwum. |
| `node scripts/build.cjs chrome` | Budowanie plików rozszerzenia w `dist/chrome/`, bez testów i archiwum. |
| `mvn test` | Testy Node.js uruchamiane przez Maven. |
| `mvn clean verify` | Usunięcie poprzednich wyników, testy, budowanie i utworzenie ZIP-ów. |
| `mvn package` | Testy, budowanie i utworzenie ZIP-ów. |
| `mvn package -DskipTests` | Budowanie i ZIP-y bez testów. |
| `mvn clean` | Usunięcie wygenerowanych katalogów `target/` i `dist/`. |

Budowanie odtwarza `dist/<przeglądarka>/`. Zmiany wprowadzaj w `src/` lub konfiguracji
przeglądarki i buduj ponownie; własne zmiany w `dist/` zostaną nadpisane.

### Maven i IntelliJ IDEA

Maven jest opcjonalny. Wymaga Maven 3.6.3 lub nowszego, JDK 8 lub nowszego
oraz Node.js 18 lub nowszego dostępnego jako `node` w `PATH`.
Przy pierwszym uruchomieniu pobiera wtyczki budowania.
Projekt pozostaje rozszerzeniem JavaScript: Maven zarządza testami i pakowaniem,
bez kompilacji Javy i tworzenia JAR-a.

W IntelliJ wybierz **File → Open** i otwórz `pom.xml` jako projekt.
Jeśli katalog jest już otwarty, kliknij `pom.xml` prawym przyciskiem i wybierz
**Add as Maven Project**.

Jeśli Maven uruchomiony z IntelliJ nie znajduje Node.js, wskaż plik wykonywalny:

```sh
mvn verify -Dnode.executable=/pełna/ścieżka/do/node
```

## Pakowanie i podpisywanie

`mvn clean verify` tworzy `dist/firefox/` i `dist/chrome/` oraz archiwa
`target/gitlab-mr-checker-X.Y.Z-firefox.zip` i `target/gitlab-mr-checker-X.Y.Z-chrome.zip`.
Numer w nazwie i w manifestach pochodzi z `pom.xml`. Wersja robocza `X.Y.Z-SNAPSHOT` zachowuje dopisek
w nazwach ZIP-ów, ale manifesty i stopka strony ustawień pokazują samo `X.Y.Z`. Każdy ZIP zawiera `manifest.json` bezpośrednio
w katalogu głównym, bez testów i dokumentacji.

Przy budowaniu samym Node.js spakuj **zawartość** `dist/firefox/` lub `dist/chrome/`, a nie cały katalog,
aby uzyskać taki sam układ archiwum. Skrypt `build.cjs` nie tworzy ZIP-a ani XPI.

Żadna z tych metod nie podpisuje dodatku. Do stałej instalacji w standardowym
Firefoxie wymagany jest podpis Mozilli. Paczkę można zgłosić jako niepubliczną
(unlisted) przez [panel deweloperski Mozilla Add-ons](https://addons.mozilla.org/developers/).
Zmiana rozszerzenia archiwum ZIP na `.xpi` nie zastępuje podpisu.

W Chrome i Brave dodatek można też instalować z Chrome Web Store. Przy ewentualnej
publikacji postępuj według [instrukcji dla Chromium](browsers/chrome/README.md).

### Automatyczne wydania

Workflow GitHub Actions w `.github/workflows/release.yml` uruchamia się po zmianie
`main`, np. po merge PR. Najpierw uruchamia testy.
Numer wersji pochodzi z `pom.xml`. O tym, czy wersja jest nowa, decyduje AMO: workflow
pyta API AMO z uwierzytelnieniem, bo tylko właściciel widzi wersje niepubliczne.

Dla wersji nieobecnej w AMO workflow buduje ZIP-y dla Firefoksa i Chromium.
Wersję dla Firefoksa podpisuje w AMO jako niepubliczną (kanał `unlisted`).
Takie wersje przechodzą tylko automatyczną weryfikację, dlatego workflow czeka na podpis
(maksymalnie 60 minut) i pobiera podpisany plik. Następnie tworzy GitHub Release oraz tag
`vX.Y.Z` wskazujący dokładnie commit uruchomienia i dołącza do wydania
`gitlab-mr-checker-X.Y.Z-firefox.zip`, podpisany `gitlab-mr-checker-X.Y.Z-firefox.xpi`,
`updates.json` wskazujący na podpisany XPI oraz `gitlab-mr-checker-X.Y.Z-chrome.zip`.
Wersji już obecnej w AMO workflow nie przesyła ponownie. Jeśli jej GitHub Release
jest nieopublikowane lub brakuje któregoś z czterech poprawnie przesłanych plików,
workflow zgłasza ostrzeżenie o niedokończonym wydaniu. Uzupełnianie opublikowanego
wydania opisuje poniższa procedura ręczna.

W ustawieniach repozytorium GitHub dodaj sekrety Actions `AMO_JWT_ISSUER`
i `AMO_JWT_SECRET` z [poświadczeń API AMO](https://addons.mozilla.org/developers/addon/api/key/).
Sekrety nie powinny trafiać do plików repozytorium. Są potrzebne także do sprawdzenia
wersji w AMO, więc bez nich workflow kończy się błędem po testach.

Na `develop` używaj wersji roboczej, np. `1.8.0-SNAPSHOT`. Kolejność wydania:

1. Na `develop` usuń `-SNAPSHOT` z wersji w `pom.xml` (budowanie wpisuje numer do obu manifestów w `dist/`).
2. Zmerguj `develop` do `main`. Wersja z `-SNAPSHOT` na `main` kończy workflow błędem, zanim cokolwiek trafi do AMO.
3. Po wydaniu ustaw na `develop` następną wersję roboczą, np. `1.9.0-SNAPSHOT`.

Nie trzeba ręcznie tworzyć ani wypychać taga. Ustaw ochronę `main`, jeśli zmiany mają
trafiać do niej wyłącznie przez PR: workflow reaguje na każdy push do `main`.

Odzyskiwanie po błędzie:

- Zawiodło tworzenie GitHub Release: wybierz w GitHub Actions **Re-run failed jobs**.
  Zadanie użyje zapisanych artefaktów, dołączy brakujące pliki (w tym ZIP dla Chromium)
  i opublikuje wcześniej zapisany szkic, jeśli taki istnieje.
  Przy publikacji porówna numery wydań, aby zachować `latest` przy wyższej opublikowanej wersji.
  Zaczekaj na zakończenie ponowienia przed ręczną edycją lub publikacją tego szkicu.
- W opublikowanym wydaniu brakuje pliku, np. ZIP-a dla Chromium: uzupełnij go ręcznie
  zgodnie z poniższą instrukcją, używając artefaktu odpowiadającego tagowi wydania.
- Zawiodło podpisanie po przesłaniu wersji (np. limit 60 minut, gdy AMO skieruje wersję
  do ręcznej weryfikacji): nie ponawiaj, bo AMO odrzuci ten sam numer. Pobierz oba ZIP-y
  i `updates.json` z artefaktu `release-packages` tego uruchomienia.
  Po podpisaniu pobierz XPI z panelu AMO i nadaj mu nazwę `gitlab-mr-checker-X.Y.Z-firefox.xpi`.

Przy ręcznym tworzeniu wydania ustaw `COMMIT_SHA` na pełny SHA commita danego uruchomienia.
Przy tworzeniu wydania lub publikowaniu szkicu użyj `--latest=true`, jeśli odzyskiwana wersja
ma najwyższy numer. Jeśli opublikowano już wyższą wersję, użyj `--latest=false`, aby Firefox
nadal pobierał jej manifest aktualizacji.

```sh
gh release create v1.6.0 gitlab-mr-checker-1.6.0-firefox.zip gitlab-mr-checker-1.6.0-firefox.xpi \
  updates.json gitlab-mr-checker-1.6.0-chrome.zip --target "$COMMIT_SHA" --latest=false
```

Jeśli wydanie już istnieje, dołącz brakujące pliki z uruchomienia dla commita wskazywanego
przez tag. Przykład dla brakującego manifestu aktualizacji i ZIP-a dla Chromium:

```sh
gh release upload v1.6.0 updates.json gitlab-mr-checker-1.6.0-chrome.zip
```

Jeśli artefakt ZIP dla Chromium jest niedostępny, zbuduj go z commita wskazywanego
przez tag wydania. Przy zastępowaniu niekompletnego pliku dodaj `--clobber`.
Po uzupełnieniu szkicu opublikuj go poleceniem
`gh release edit v1.6.0 --draft=false --latest=false`. Opublikowane wydanie o najwyższym numerze
możesz ustawić jako najnowsze poleceniem `gh release edit v1.6.0 --latest=true`.

Firefox sprawdza aktualizacje przez `gecko.update_url`, który wskazuje na
`releases/latest/download/updates.json`. W GitHub Actions adres manifestu i adres XPI
korzystają z `GITHUB_REPOSITORY`. Lokalny build bez tej zmiennej używa adresu z manifestu
źródłowego. `updates.json` zawiera minimalną wersję Firefoksa wymaganą przez dany XPI.
Jeśli zainstalowana wersja nie ma ustawienia `gecko.update_url`,
zainstaluj raz ręcznie podpisany XPI z najnowszego GitHub Release. Przy kolejnym wydaniu
sprawdź aktualizację w `about:addons` → ⚙ → „Sprawdź dostępność aktualizacji”.
Zainstalowaną wersję pokazuje stopka strony ustawień dodatku.

Każda wersja musi mieć numer wyższy niż poprzednia wersja w AMO. Workflow publikuje
paczkę Chromium bez podpisu w GitHub Release. Publikacja w Chrome Web Store jest poza zakresem.

## Architektura

```text
src/                  kod rozszerzenia, strona ustawień i ikony
browsers/firefox/     manifest Firefoksa (Manifest V2)
browsers/chrome/      manifest Chromium (Manifest V3) i service worker
scripts/              budowanie, konfiguracja ZIP-a i generowanie ikon
tests/                testy Node.js
dist/                 wygenerowane pliki rozszerzenia (pomijane w Git)
target/               wyniki Mavena, w tym ZIP (pomijane w Git)
```

- `settings.js` waliduje adres serwera i udostępnia `extensionApi` (`browser` w Firefoksie,
  `chrome` w Chromium), a `options.js` obsługuje zapis konfiguracji i uzyskanie uprawnienia do domeny.
- `background.js` odtwarza konfigurację i rejestruje skrypty tylko dla wybranego
  serwera: w Firefoksie przez `contentScripts.register`, w Chromium przez
  `scripting.registerContentScripts`. Chromium sam pamięta rejestrację, więc identyczna
  nie jest wymieniana przy każdym uruchomieniu service workera.
- `browsers/chrome/service-worker.js` ładuje `settings.js` i `background.js`,
  bo Chromium przyjmuje jeden plik tła.
- `guard.js` kontroluje zapis formularzy MR, a `merge-guard.js` ręczne akcje merge.
  Delegacja zdarzeń pozwala obsługiwać elementy dodawane przy nawigacji GitLaba
  bez pełnego przeładowania strony.
- `branches.js` wczytuje listę branchy źródłowych i ocenia, czy odczytany branch wymaga potwierdzenia.
- `dialog.js` udostępnia wspólne okno potwierdzenia oparte na `<dialog>` i Shadow DOM,
  aby odizolować jego style od strony GitLaba.
- `scripts/build.cjs` kopiuje wspólny kod z `src/` i pliki z `browsers/<przeglądarka>/`
  (bez `README.md`). Przyjmuje cele `firefox` i `chrome`.

## Weryfikacja

```sh
node --test tests/*.test.cjs
```

Testy obejmują konfigurację, stronę ustawień, uprawnienia, rejestrację skryptów, zapis formularzy,
ręczny merge i wyjątek dla auto-merge oraz zawartość budowanego rozszerzenia.
Logika formularzy i merge jest testowana z atrapami DOM i zdarzeń.
Testy nie zastępują instalacji w przeglądarce i próby na docelowej wersji GitLaba.

Przed użyciem sprawdź na testowym MR:

1. Utworzenie i edycję MR bez opcji, z każdą osobno i z obiema.
   Pytanie powinno wymieniać tylko zaznaczone opcje.
2. Anulowanie: MR nie powstaje lub zmiany nie zapisują się, a formularz i checkboxy pozostają.
3. Potwierdzenie: pojedyncze pytanie i pojedynczy zapis.
4. Zapis klawiaturą oraz po nawigacji bez pełnego odświeżenia strony.
   Komentarze i inne formularze nie powinny wywoływać pytania.
5. Ręczny Merge z każdą opcją, obiema oraz żadną, także gdy zaznaczone pole jest zablokowane.
   Anulowanie powinno pozostawić MR otwarty. Sprawdź też aktywację klawiaturą.
6. Przy zawężonej liście branchy: brak pytania dla brancha spoza listy i pytanie z nazwą brancha
   z listy, osobno przy tworzeniu, edycji i ręcznym merge.
7. Brak pytania przy włączaniu auto-merge oraz pytanie dla „Merge immediately”,
   gdy zaznaczono kontrolowaną opcję.

Potwierdzaj merge wyłącznie na MR przeznaczonym do scalenia.

## Ograniczenia

Dodatek jest pomocą przy pracy w interfejsie, a nie regułą wymuszaną przez serwer.
Nie obejmuje API/CLI, automatic merge ani zapisów omijających obsługiwane zdarzenia,
np. bezpośredniego `form.submit()`.

Rozpoznawanie formularzy opiera się na adresie akcji zakończonym `/merge_requests`
lub `/merge_requests/<numer>` i nazwach pól `merge_request[force_remove_source_branch]`,
`merge_request[remove_source_branch]` oraz `merge_request[squash]`.
Branch źródłowy jest odczytywany z pola `merge_request[source_branch]` i `.branch-selector`
w formularzach oraz z `.js-source-branch-copy` i `a.ref-container` w nagłówku MR.
Ręczny merge jest rozpoznawany po selektorach przycisków i panelu w `src/merge-guard.js`,
a auto-merge po etykiecie lub zaznaczonym polu `auto_merge` / `merge_when_pipeline_succeeds`.
Zmiany DOM, nazw pól, tłumaczeń lub mechanizmu zapisu GitLaba mogą wymagać aktualizacji
rozszerzenia. Zgodność trzeba potwierdzić na docelowej instancji GitLaba.

## Wprowadzanie zmian

- Edytuj źródła w `src/` i pliki przeglądarek w `browsers/`; nie edytuj wyników budowania.
  Różnice API przeglądarek trzymaj w `background.js` i `extensionApi`, bez kopiowania logiki MR.
- Przy zmianie zachowania zaktualizuj odpowiednie testy w `tests/` i opis w README.
- Uruchom testy i zbuduj rozszerzenie, a zmiany obsługi GitLaba sprawdź też na testowym MR.
- Numer wersji (`X.Y.Z` lub robocze `X.Y.Z-SNAPSHOT`) zmieniaj tylko w `pom.xml`. Nie dodawaj pola `version` do manifestów w `browsers/`.
- Ikona źródłowa znajduje się w `src/icons/icon.svg`. PNG w rozmiarach 16, 32, 48, 96 i 128 px
  odtwarza `python3 scripts/render-icons.py` (wymagany Pillow). Gotowe PNG są w repozytorium,
  więc zwykłe budowanie nie wymaga Pythona ani Pillow.
