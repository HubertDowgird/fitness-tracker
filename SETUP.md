# Fitness Tracker na iPhonie

Przepisy i dziennik działają lokalnie. Cloudflare jest opcjonalny. Nie potrzebujesz FROG ani własnej domeny. Przed aktualizacją zrób kopię w **Backup → Export backup** i zachowaj dotychczasową ikonę aplikacji.

## Jedzenie i Muse

Dziennik działa lokalnie do czasu włączenia synchronizacji. Jeśli korzystasz już z kroków, zostaw istniejące klucze i łącznik kroków bez zmian.

1. W **Backup → Export backup** zachowaj kopię na telefonie. W **Nutrition & Muse** możesz ustawić cele dzienne i wybrać **Save goals**. Puste pole oznacza brak celu.
2. Wybierz **Enable food sync**. Po potwierdzeniu telefon łączy historię jedzenia z bazą Cloudflare D1. Poczekaj na **Food synced**. Przesyłane są też ręczne sumy żywieniowe, przepisy, produkty i cele. Waga, treningi i notatki dnia pozostają lokalne.
3. Rozwiń **Muse meal access → Copy Muse instructions**. Wklej instrukcję do Muse. Poproś o osobny łącznik Fitness Meals. Instrukcja nie zawiera klucza.
4. Wybierz **Create or replace meal key → Copy meal key**. Zapisz klucz w menedżerze haseł. Wklej go wyłącznie w bezpiecznym polu tokenu Bearer łącznika. Klucz zaczyna się od `meal_`. Nie wysyłaj go w rozmowie. Poprzedni klucz posiłków natychmiast traci ważność. **Revoke meal key** odbiera dostęp. Klucze aplikacji i kroków pozostają bez zmian.
5. Poproś o sprawdzenie biblioteki i bilansu dzisiejszego dnia bez zapisu. Następnie wyślij opis lub zdjęcie posiłku, sprawdź oszacowanie i potwierdź zapis. Wróć do **Today → Nutrition** albo wybierz **Sync**. Porównaj nazwę, datę, kalorie i makra. Zdjęcie trafia do Muse. API dziennika przyjmuje dane liczbowe i opis tekstowy.
6. **Recipes & products** pozwala przechowywać produkty z etykietami na 100 g i przepisy z liczbą porcji. Dodanie do dnia zachowuje wartości z tej chwili. Późniejsza zmiana przepisu nie zmienia historii. Ręczne sumy dodają się do listy, więc unikaj dwukrotnego wpisywania posiłku.

Synchronizacja działa przy uruchomieniu, powrocie do aplikacji, odzyskaniu połączenia i po zmianach. Zmiany offline są przechowywane lokalnie. Podczas edycji posiłku odświeżenie czeka na wyjście z formularza. Zmiany różnych wpisów są łączone według identyfikatorów. Usunięcie ma pierwszeństwo, przy równoczesnej edycji tego samego wpisu w aplikacji i Muse pierwszeństwo ma edycja lokalna. **Pause sync** zatrzymuje synchronizację telefonu, ale nie odwołuje klucza Muse. Dane w D1 są przechowywane do usunięcia. Przywracanie pliku zastępuje dane lokalne i wyłącza synchronizację jedzenia. Ponowne połączenie scala wpisy, więc przywrócenie pliku nie cofa zmian w D1.

### API jedzenia

Worker wymaga powiązania D1 o nazwie `FOOD`. Wrangler tworzy bazę przy wdrożeniu, a Worker tworzy tabele przy pierwszym uwierzytelnionym użyciu. Przy ręcznym przenoszeniu konfiguracji zachowaj istniejące powiązania baz. Wysyłaj `Authorization: Bearer <klucz posiłków>`, dla POST także `Content-Type: application/json`.

| Metoda i ścieżka | Zastosowanie |
|---|---|
| GET /meals?date=2026-12-17 | Lista posiłków, ręczne sumy, cele, spożycie i pozostałe wartości. Pole incomplete oznacza niepełne makra. |
| POST /meals | Dodanie, edycja lub usunięcie posiłku. |
| GET /library | Produkty, przepisy, cele i numer wersji rev. |
| POST /library | Zmiana produktu lub przepisu. |
| /food/sync i /food/access | Tylko dla aplikacji z APP_TOKEN. |

Przykładowy wpis z oszacowania

```json
{"action":"add","date":"2026-12-17","id":"unikalny-id-1","name":"Kanapki","time":"08:15","kcal":410,"p":23,"c":45,"f":15,"estimated":true}
```

Dla gotowego produktu lub przepisu podaj `libraryId` i `amount` w gramach lub porcjach. W bibliotece produkt ma `product:true` i liczby na 100 g. Przepis ma `yield` porcji i wartości dla całości lub listę `ingredients` z nazwą, gramaturą i wartościami na 100 g. Używaj różnych UUID dla różnych wpisów i tego samego UUID przy ponawianiu. Edycja wymaga `action:"edit"`, identyfikatora, aktualnego `rev` i zmienianych pól. Usunięcie wymaga `action:"delete"`, identyfikatora i `rev`. Dla posiłku zawsze podaj datę. Przy HTTP 409 odśwież stan i sprawdź wpis przed ponowieniem. Kod 401 oznacza brak prawidłowego klucza. Testy lokalne uruchom poleceniami `node test-progress.cjs` i `node test-food.mjs` na Node 24.

## Posiłki i własne przepisy

1. W wybranym dniu wejdź w **Nutrition → Recipes & products → New recipe**. Wpisz nazwę i liczbę porcji całego dania.
2. Podaj wartości całego przepisu lub użyj **Add ingredient**. Przy każdym składniku podaj gramy oraz dane z etykiety na 100 g. Jeśli brakuje któregoś makroskładnika, aplikacja nie zgaduje jego wartości. Sprawdź wynik na porcję i zapisz przepis.
3. Na liście przepisów podaj zjedzoną liczbę porcji, np. 1,5, i wybierz **Add to day**. Zmiana przepisu nie zmienia wcześniejszych wpisów. Przycisk **Edit** obok posiłku służy do poprawienia lub usunięcia konkretnego wpisu.
4. W **Quick add / AI** wpisz opis, np. „2 cienkie naleśniki, 40 g dżemu”, lub wybierz **+ Photo**. Możesz połączyć zdjęcie z opisem. Wybierz **Estimate with AI**, popraw składniki i kliknij **Add to day**. Szacunek dotyczy całej porcji. Mnożnik działa tylko przy ręcznym wpisywaniu sum.
5. Pola **Manual entries** zawierają też stare wpisy dzienne. Ich wartości są dodawane do posiłków. Nie wpisuj ponownie całodziennej sumy, jeśli te produkty są już w dzienniku.

### Jak sprawdzić szacunek

- Zdjęcie wybierasz z telefonu. Możesz je usunąć przed wysyłką. Z samego obrazu trudno określić masę, nadzienie, sos lub tłuszcz użyty do smażenia. Podaj znaną gramaturę i zaznacz, czy produkt był ważony przed czy po gotowaniu.
- [Llama 4 Scout](https://developers.cloudflare.com/workers-ai/models/llama-4-scout-17b-16e-instruct/) opisuje zdjęcie. [Llama 3.3 70B](https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/) rozpisuje posiłek na składniki. Bez zdjęcia działa tylko model tekstowy. Oba korzystają z jednego [limitu Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/).
- Sprawdź każdy wiersz. Zmień gramy lub otwórz **Edit ingredient** i popraw dane na 100 g. Możesz dodać brakujący składnik, usunąć zbędny lub wybrać zapisany produkt. Po korekcie liczą się wartości z wierszy. Opis założeń pokazuje pierwotne przypuszczenia modelu.
- Przy dokładnym dopasowaniu nazwy jednego własnego produktu aplikacja bierze wartości z biblioteki. Podanie jego nazwy i gramatury, np. „150 g Skyr waniliowy”, pozwala pominąć AI. Przepisy rozliczane w porcjach nadal są w **Recipes & products**.
- **Look up barcode** w edycji składnika i przy tworzeniu produktu pobiera etykietę z [Open Food Facts](https://world.openfoodfacts.org/) na licencji [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Wpisz cyfry kodu, wybierz **Look up** i porównaj wynik z opakowaniem. Zwróć uwagę na różnicę między 100 g a 100 ml. Zatwierdzenie podmienia dane w formularzu.
- Kontrola porównuje energię z orientacyjną sumą 4 kcal/g białka i węglowodanów oraz 9 kcal/g tłuszczu. [Inne składniki, np. błonnik i poliole](https://eur-lex.europa.eu/legal-content/PL/TXT/?uri=CELEX%3A32011R1169), mogą powodować różnice. Ostrzeżenie pojawia się powyżej 12% i 10 kcal. **Use kcal from macros** zmienia wartość tylko na życzenie. Brakujące makra zostają puste.
- **Remember these portions on this device** zapamiętuje gramy dopiero po dodaniu do dnia. W kolejnym opisie bez cyfr dla tego samego składnika aplikacja podpowie zapamiętaną porcję, jeśli model oznaczy ilość jako domyślną. Przy zdjęciach lub podanej ilości możesz ją wybrać ręcznie. Ostatnie 150 porcji wchodzi do kopii JSON i pozostaje na telefonie poza synchronizacją D1. Usuń je w **Backup → Forget saved portions**.
- Do dziennika trafiają nazwa, czas, ilość i wyliczone wartości. Rozpiska służy do sprawdzenia przed zapisem. Późniejsze **Edit** zmienia sumy posiłku.

Przy własnym wdrożeniu wgraj razem `worker.mjs`, `estimate.mjs` i `food-api.mjs`. Oba nowe działania korzystają z dotychczasowego klucza aplikacji. Łączniki Muse oraz token kroków pozostają bez zmian.

## Opcjonalne połączenie z Cloudflare

Dla jednej osoby można zacząć od planu Free. [Cennik Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) i [limity KV](https://developers.cloudflare.com/kv/platform/pricing/). Po przekroczeniu darmowego limitu usługa może przestać odpowiadać do odnowienia limitu.

1. Załóż konto w [Cloudflare](https://dash.cloudflare.com/). Pobierz aktualne repozytorium i otwórz terminal w folderze z plikiem `wrangler.jsonc`. Potrzebujesz Node.js w aktualnej wersji LTS z npm. Plik konfiguracyjny zakłada adres aplikacji w domenie `https://hubertdowgird.github.io`. Jeśli używasz innego hosta, wpisz jego adres w `APP_ORIGIN` bez ścieżki i ukośnika na końcu.
2. W terminalu wykonaj kolejno poniższe polecenia. Zaloguj się w przeglądarce i potwierdź utworzenie przestrzeni KV dla `STEPS`. Sprawdź, czy Worker ma też powiązanie Workers AI o nazwie `AI` i D1 o nazwie `FOOD`. Zachowaj identyfikator KV wygenerowany w konfiguracji przy kolejnych wdrożeniach. Do czasu ustawienia obu sekretów usługa odrzuca żądania.

```sh
npx wrangler@latest login
npx wrangler@latest deploy
```

3. Wygeneruj **dwa różne prywatne klucze**. Poniższe polecenie uruchom dwa razy. Każdy wynik zapisz osobno w menedżerze haseł. Nie publikuj ich w repozytorium ani w czacie.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

4. Wklej pierwszy wynik do pierwszego polecenia na jego prośbę, drugi do drugiego. Klucz aplikacji umożliwia odczyt kroków i zamawianie obliczeń AI. Klucz Skrótu umożliwia tylko zapis kroków.

```sh
npx wrangler@latest secret put APP_TOKEN
npx wrangler@latest secret put STEPS_TOKEN
```

5. W aplikacji wejdź w **Backup → Connect steps & meal AI**. Podaj bazowy adres HTTPS z wdrożenia, np. `https://fitness-personal.twoje-konto.workers.dev`, oraz wartość `APP_TOKEN`. Naciśnij **Connect**. Po połączeniu możesz używać AI od razu, nawet bez Skrótu kroków.

## Skrót Fitness Steps

1. W Zdrowiu sprawdź źródła danych dla kroków. Jeśli Garmin nadal zapisuje kroki, wyłącz mu zapis lub ogranicz próbki do iPhone’a. Proste sumowanie nakładających się próbek z kilku źródeł może zawyżać wynik. [Zarządzanie źródłami w Zdrowiu](https://support.apple.com/pl-pl/108779).
2. W Skrótach utwórz **Fitness Steps**. Pobierz bieżącą datę, a następnie znajdź próbki zdrowia typu Kroki z datą rozpoczęcia „dzisiaj”, bez limitu liczby próbek. Nadaj dostęp do odczytu kroków. Jeśli nie ma próbek, zakończ bez wysyłania zera.
3. Pobierz wartości próbek, oblicz sumę, zaokrąglij do pełnej liczby i wyłącz separator tysięcy. Sformatuj datę z pierwszej czynności jako `yyyy-MM-dd`.
4. Dodaj **Pobierz zawartość adresu URL** i użyj adresu Workera z końcówką `/steps`. Wybierz metodę POST, nagłówek `Authorization` z wartością `Bearer TWOJ_STEPS_TOKEN` (jedna spacja po Bearer, wstaw rzeczywisty drugi klucz). W treści żądania wybierz JSON i dodaj pola `date` z datą jako tekstem oraz `steps` z wynikiem sumowania jako liczbą. Użyj zmiennych Skrótu. [Żądania API w Skrótach](https://support.apple.com/guide/shortcuts/request-your-first-api-apd58d46713f/ios).
5. Uruchom raz na odblokowanym iPhonie, potwierdź dostęp i sprawdź, czy odpowiedź zawiera `saved: true`. W aplikacji wybierz **Backup → Connect steps & meal AI → Sync now**. Porównaj liczbę ze Zdrowiem. KV może potrzebować chwili na udostępnienie zmiany.
6. W **Skróty → Automatyzacja → Pora dnia** wybierz codziennie o 23:55 i automatyczne uruchomienie tego skrótu. To stan na godzinę wysłania. [Przy zablokowanym telefonie](https://developer.apple.com/documentation/healthkit/protecting-user-privacy) odczyt może się nie udać. Dla pełnej doby można ustawić drugie uruchomienie rano, ustawiając w kopii Skrótu zarówno filtr próbek, jak i datę na wczoraj.

Aplikacja pobiera kroki przy otwarciu lub powrocie na ekran. Ponowne przesłanie tej samej daty zastępuje zsynchronizowany wynik. Ręczne wpisy mają pierwszeństwo. Aby ponownie synchronizować konkretną datę, wyczyść ręczną liczbę kroków i wybierz **Sync now**.

**Bez Cloudflare** zakończ Skrót na kroku 3 i utwórz tekst `FITSTEPS|2026-12-16|8450`, podstawiając zmienne zamiast przykładowej daty i liczby. Skopiuj go do schowka albo dopisuj codziennie po jednym wierszu do tego samego pliku TXT. W **Backup → Import steps manually** wklej wynik lub wybierz **Choose steps file**, przejrzyj zmiany i zapisz.

## Co opuszcza telefon

Skrót przesyła wyłącznie datę i sumę kroków. Worker przechowuje je w KV przez 31 dni od zapisu. Przy szacowaniu wysyłasz do Workers AI opis lub zdjęcie zmniejszone na telefonie do maksymalnie 896 pikseli na dłuższym boku. Możesz wysłać oba razem. Aplikacja nie zapisuje zdjęć w dzienniku, kopii, KV ani D1. Przy wyszukiwaniu produktu Worker przekazuje Open Food Facts wyłącznie kod kreskowy. Historia treningów i waga pozostają w telefonie. Włączenie synchronizacji jedzenia przesyła dane żywieniowe do D1. **Disconnect** usuwa lokalną konfigurację, ale osobno wyłącz automatyzację Skrótu. Tokeny nie wchodzą do eksportu. Synchronizacja kroków nie zastępuje kopii zapasowej.

[Dokumentacja wdrożenia](https://developers.cloudflare.com/workers/get-started/guide/) · [Dane w Workers AI](https://developers.cloudflare.com/workers-ai/platform/data-usage/) · [Automatyzacje Apple](https://support.apple.com/pl-pl/guide/shortcuts/-apd602971e63/ios)
