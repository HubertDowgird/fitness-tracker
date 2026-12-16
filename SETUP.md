# Fitness Tracker na iPhonie

Przepisy i dziennik działają lokalnie. Cloudflare jest opcjonalny. Nie potrzebujesz FROG ani własnej domeny. Przed aktualizacją zrób kopię w **Backup → Export backup** i zachowaj dotychczasową ikonę aplikacji.

## Posiłki i własne przepisy

1. W wybranym dniu wejdź w **Nutrition → Recipes → New recipe**. Wpisz nazwę i liczbę porcji całego dania.
2. Podaj wartości całego przepisu lub użyj **Add ingredient**. Przy każdym składniku podaj gramy oraz dane z etykiety na 100 g. Jeśli brakuje któregoś makroskładnika, aplikacja nie zgaduje jego wartości. Sprawdź wynik na porcję i zapisz przepis.
3. Na liście przepisów podaj zjedzoną liczbę porcji, np. 1,5, i wybierz **Add to day**. Zmiana przepisu nie zmienia wcześniejszych wpisów. Przycisk **Edit** obok posiłku służy do poprawienia lub usunięcia konkretnego wpisu.
4. **Quick add / AI** pozwala wpisać posiłek bez tworzenia przepisu. Po podłączeniu usługi wpisz np. „2 cienkie naleśniki, 40 g dżemu, smażone na łyżeczce oleju” i wybierz **Estimate with AI**. Sprawdź założenia, popraw liczby i dopiero wtedy wybierz **Add to day**. Dla całego opisanego posiłku zostaw mnożnik 1. Przybliżenie modelu może odbiegać od rzeczywistej wartości.
5. Pola **Manual entries** zawierają też stare wpisy dzienne. Ich wartości są dodawane do posiłków. Nie wpisuj ponownie całodziennej sumy, jeśli te produkty są już w dzienniku.

## Opcjonalne połączenie z Cloudflare

Dla jednej osoby można zacząć od planu Free. [Cennik Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) i [limity KV](https://developers.cloudflare.com/kv/platform/pricing/). Po przekroczeniu darmowego limitu usługa może przestać odpowiadać do odnowienia limitu.

1. Załóż konto w [Cloudflare](https://dash.cloudflare.com/). Pobierz aktualne repozytorium i otwórz terminal w folderze z plikiem `wrangler.jsonc`. Potrzebujesz Node.js w aktualnej wersji LTS z npm. Plik konfiguracyjny zakłada adres aplikacji w domenie `https://hubertdowgird.github.io`. Jeśli używasz innego hosta, wpisz jego adres w `APP_ORIGIN` bez ścieżki i ukośnika na końcu.
2. W terminalu wykonaj kolejno poniższe polecenia. Zaloguj się w przeglądarce i potwierdź utworzenie przestrzeni KV dla `STEPS`. Sprawdź, czy Worker ma też powiązanie Workers AI o nazwie `AI`. Zachowaj identyfikator KV wygenerowany w konfiguracji przy kolejnych wdrożeniach. Do czasu ustawienia obu sekretów usługa odrzuca żądania.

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
5. Uruchom raz na odblokowanym iPhonie, potwierdź dostęp i sprawdź, czy odpowiedź zawiera `saved: true`. W aplikacji wybierz **Apple Health steps → Sync now**. Porównaj liczbę ze Zdrowiem. KV może potrzebować chwili na udostępnienie zmiany.
6. W **Skróty → Automatyzacja → Pora dnia** wybierz codziennie o 23:55 i automatyczne uruchomienie tego skrótu. To stan na godzinę wysłania. [Przy zablokowanym telefonie](https://developer.apple.com/documentation/healthkit/protecting-user-privacy) odczyt może się nie udać. Dla pełnej doby można ustawić drugie uruchomienie rano, ustawiając w kopii Skrótu zarówno filtr próbek, jak i datę na wczoraj.

Aplikacja pobiera kroki przy otwarciu lub powrocie na ekran. Ponowne przesłanie tej samej daty zastępuje zsynchronizowany wynik. Ręczne wpisy mają pierwszeństwo. Aby ponownie synchronizować konkretną datę, wyczyść ręczną liczbę kroków i wybierz **Sync now**.

**Bez Cloudflare** zakończ Skrót na kroku 3 i utwórz tekst `FITSTEPS|2026-12-16|8450`, podstawiając zmienne zamiast przykładowej daty i liczby. Skopiuj go do schowka albo dopisuj codziennie po jednym wierszu do tego samego pliku TXT. W **Today → Apple Health steps** wklej wynik lub wybierz **Choose steps file**, przejrzyj zmiany i zapisz.

## Co opuszcza telefon

Skrót przesyła wyłącznie datę i sumę kroków. Worker przechowuje je w KV przez 31 dni od zapisu. Na żądanie AI aplikacja wysyła sam opis posiłku do Workers AI. Kod Workera nie odkłada opisów ani odpowiedzi AI w KV. Historia treningów, przepisy i dziennik pozostają w telefonie. **Disconnect** usuwa lokalną konfigurację, ale osobno wyłącz automatyzację Skrótu. Tokeny nie wchodzą do eksportu. Synchronizacja kroków nie zastępuje kopii zapasowej.

[Dokumentacja wdrożenia](https://developers.cloudflare.com/workers/get-started/guide/) · [Dane w Workers AI](https://developers.cloudflare.com/workers-ai/platform/data-usage/) · [Automatyzacje Apple](https://support.apple.com/pl-pl/guide/shortcuts/-apd602971e63/ios)
