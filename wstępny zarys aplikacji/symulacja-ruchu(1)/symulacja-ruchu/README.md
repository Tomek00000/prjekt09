# Symulacja ruchu miejskiego (wersja 2)

Przeglądarkowa gra i symulacja ruchu w mieście. Obejmuje pogodę ze strefami, wypadki i służby ratunkowe, policjanta kierującego ruchem, remonty, budowy, pieszych, ronda, autostradę, typy kierowców, cykl dobowy z godzinami szczytu oraz widok 3D z perspektywy pieszego.

## Uruchomienie

Otwórz `index.html` w przeglądarce (Chrome, Edge, Firefox lub Safari). Nie trzeba serwera ani internetu.

## Funkcje

### Miasto i drogi
- Mapy od 3×3 do 24×16 skrzyżowań (gotowe rozmiary: Małe, Średnie, Duże, Ogromne).
- Rodzaje dróg:

  | Rodzaj | Ograniczenie | Pasy w każdą stronę |
  |---|---|---|
  | Autostrada | 120 km/h | 2, z pasem rozdziału |
  | Aleja główna | 60 km/h | 2 |
  | Ulica zbiorcza | 50 km/h | 1 |
  | Ulica lokalna | 40 km/h | 1 |
  | Strefa osiedlowa | 30 km/h | 1, z progiem zwalniającym |
  | Łącznik autostrady | 60 km/h | 1 |

- Sterowanie skrzyżowaniami: sygnalizacja świetlna, ronda bez świateł, ronda z sygnalizacją, pierwszeństwo przejazdu (droga podporządkowana ustępuje).
- Wjazdy do miasta z zewnątrz oraz autostrada z węzłami.
- Dzielnice:
  - centrum: bloki i sklepy, przyciąga podróże do pracy;
  - przedmieścia: domy jednorodzinne, z których ludzie wyjeżdżają;
  - parki, parkingi;
  - szpital, komenda policji i straż pożarna – stąd wyjeżdżają służby.
- Niektóre ulice są bardziej uczęszczane niż inne. Widać to na „mapie natężenia ruchu”.

### Kierowcy
Typ kierowcy jest losowany przy pojawieniu się pojazdu. Użytkownik nim nie steruje.

| Typ | Zachowanie | Ryzyko wypadku |
|---|---|---|
| Spokojny | jedzie wolniej, zachowuje duży odstęp | ×0,5 |
| Standardowy | przestrzega przepisów | ×1 |
| Niepewny | hamuje wcześniej, wolniej rusza | ×1,4 |
| Rozkojarzony | reaguje z opóźnieniem, spóźnia się przy ruszaniu | ×2,5 |
| Agresywny | szybko przyspiesza, często zmienia pas, przekracza prędkość, przejeżdża na późnym żółtym | ×3 |
| Pijany (pojawia się czasem, częściej w nocy) | jedzie nierówno, reaguje z opóźnieniem, ignoruje światła | ×7 |

### Pogoda
- Rodzaje: słonecznie, deszcz, śnieg, oblodzenie, mgła.
- Można ją ustawić na całej mapie albo na zaznaczonym obszarze (narzędzie 🌦️: przeciągnij prostokąt). Stref może być wiele.
- Wpływ na kierowców:

  | Pogoda | Prędkość | Przyczepność | Widoczność | Ryzyko wypadku |
  |---|---|---|---|---|
  | Deszcz | 85% | 70% | 70% | ×2,2 |
  | Śnieg | 65% | 50% | 50% | ×3,5 |
  | Oblodzenie | 50% | 32% | 90% | ×6 |
  | Mgła | 70% | 95% | 22% | ×2,8 |

- Przy deszczu i śniegu mniej osób wychodzi na ulicę, a piesi chodzą z parasolami.

### Wypadki i służby
- Wypadek może wynikać z ryzyka: jazdy na zderzaku, przejazdu na czerwonym, nadmiernej prędkości, zmiany pasa, typu kierowcy i pogody. Może też wynikać z fizycznego najechania na poprzedzający pojazd. Kolizję można też wywołać ręcznie (narzędzie 💥).
- Rodzaje wypadków: najechanie na tył, zderzenie boczne, poślizg. Ciężkość: lekka, poważna, ciężka.
- Wysyłane służby:
  - zawsze policja;
  - karetka przy rannych;
  - straż pożarna przy ciężkich wypadkach.
- Służby jadą na sygnale, a pozostałe pojazdy zjeżdżają na bok i je przepuszczają. Na skrzyżowaniach inne wloty się zatrzymują.
- Po przyjeździe policji policjant kieruje ruchem:
  - na zablokowanym skrzyżowaniu zastępuje sygnalizację;
  - na drodze prowadzi ruch wahadłowo obok wraków.
- Po zakończeniu akcji wraki są usuwane, a służby wracają do bazy.
- Trasy omijają miejsca wypadków i zamknięte drogi. Pojazdy przeliczają trasę w trakcie jazdy.

### Remonty i budowy
- Narzędzie 🚧 pozwala zamknąć całą drogę albo zwęzić ją do jednego pasa. Na drodze jednopasowej powstaje wtedy ruch wahadłowy. Opcjonalnie pojawiają się też losowe remonty.
- Przy placu budowy obowiązuje 30 km/h. Dostawy materiałów co jakiś czas blokują pas, a budynek rośnie z czasem (dźwig, kolejne piętra).

### Doba i godziny szczytu
- Zegar 24-godzinny o regulowanym tempie (domyślnie 1 s = 20 s, czyli doba trwa ok. 72 minuty).
- Natężenie ruchu zmienia się w ciągu dnia: szczyt ok. 7–9 i 15–18, w nocy jest pusto. Rano ruch płynie do centrum, po południu z powrotem.
- Noc: oświetlenie uliczne, światła pojazdów, okna budynków.

### Piesi
Piesi chodzą chodnikami i przechodzą przez przejścia. Przy sygnalizacji czekają na swoją fazę, a przy przejściach bez świateł na lukę w ruchu. Pojazdy przepuszczają pieszych na przejściach.

### Widok 3D (perspektywa pieszego)
- Wejście:
  - przewinięcie kółkiem dalej przy maksymalnym zbliżeniu;
  - przycisk „👁 Widok 3D”;
  - narzędzie 🚶 i kliknięcie miejsca;
  - klawisz `V`.
- Obserwator stoi na chodniku na wysokości oczu (1,7 m). Widzi:
  - budynki z oknami, dachy domów, drzewa;
  - jadące pojazdy, pieszych, sygnalizatory, latarnie;
  - remonty, dźwigi, policjanta przy wypadku.
- Widok uwzględnia porę dnia (niebo, gwiazdy, światła) i pogodę (deszcz, śnieg, mgła ograniczająca widoczność).
- Sterowanie: `W/S/A/D` – chodzenie, `Q/E` lub `←/→` – obrót, przeciąganie myszą – rozglądanie, `Shift` – bieg, kółko w dół lub `Esc` – powrót do widoku z góry. W rogu wyświetla się minimapa z kierunkiem północy.

### Zapis
Zapisywane są: miasto, remonty, budowy, strefy pogody, godzina i ustawienia. Zapis odbywa się w pamięci przeglądarki albo do pliku JSON, który można później zaimportować. Pliki z wersji 1 również się wczytują.

## Sterowanie (skrót)

| Akcja | Klawisz / mysz |
|---|---|
| Start / pauza | `Spacja` |
| Prędkość czasu ×½ … ×8 | `1`–`5` |
| Zoom / przesuwanie | kółko / przeciąganie |
| Dopasuj widok | `F` |
| Widok 3D | `V`, kółko przy maks. zbliżeniu |
| Wybór pojazdu lub wypadku | kliknięcie (karta z informacjami, śledzenie kamerą) |
| Wyjście z narzędzia / 3D / zamknięcie karty | `Esc` |

## Struktura plików

```
index.html               – interfejs: pasek sterowania, mapa z narzędziami, panel z zakładkami, menu
css/style.css            – wygląd
js/konfiguracja.js       – typy dróg, pojazdów, kierowców, parametry pogody, ryzyka, doby
js/narzedzia.js          – losowość z ziarnem, kopiec, ścieżki, indeks przestrzenny, kolory
js/modele.js             – encje ERD: Miasto, Droga, PasDrogi, Skrzyzowanie, SygnalizacjaSwietlna,
                           Pojazd, Symulacja, HistoriaSymulacji (+ tory przejazdu przez skrzyżowania i ronda)
js/czasIPogoda.js        – ZegarDobowy (doba, szczyty, światło), SystemPogody (pogoda globalna i strefy)
js/nawigacja.js          – trasy (Dijkstra z karami za wypadki, omijanie zamkniętych dróg)
js/generatorMiasta.js    – GENERATOR_MIASTA: dzielnice, klasy dróg, autostrada, ronda, sterowanie, stacje, budowy
js/generatorPojazdow.js  – GENERATOR_POJAZDOW: natężenie wg godziny, popularne kierunki, typy kierowców, pijani
js/piesi.js              – SystemPieszych: chodniki, przejścia, fazy dla pieszych
js/zdarzenia.js          – SystemZdarzen: wypadki, dysponowanie służb, policjant, remonty, budowy
js/silnikSymulacji.js    – SilnikSymulacji: model jazdy IDM, zmiana pasa, pierwszeństwo, ronda,
                           objazdy, ustępowanie służbom, kolizje i ryzyko
js/renderer.js           – widok z góry: kafelki w pamięci podręcznej, pogoda, noc, pojazdy, służby
js/widok3d.js            – widok 3D pieszego: własne rzutowanie perspektywiczne na Canvas 2D
js/magazynMiast.js       – zapis w przeglądarce, eksport/import JSON
js/aplikacja.js          – interfejs: menu, narzędzia, zakładki, karta informacji, klawiatura
```

## Zgodność z diagramami

- **Diagram aktywności.** Kroki są te same: menu → parametry → mapa → drogi → skrzyżowania → sygnalizacja → pojazdy → start. W pętli symulacji: polecenia (pauza, prędkość) → światła → możliwość ruchu → przesunięcie lub zatrzymanie → odświeżenie widoku. Przy zakończeniu wszystkie pojazdy są zatrzymywane.
- **Diagram sekwencji.** Te same klasy i metody: `generujMiasto`, `utworzMape`, `generujDrogi`, `generujSkrzyzowania`, `dodajSygnalizacje`, `generujPojazdy`, `pobierzDrogi`, `dodajPojazd`, `rozpocznij`, `aktualizujStan`, `pobierzPojazdy`, `sprawdzMozliwoscRuchu`, `przesunPojazd`, `zatrzymajPojazd`, `aktualizujWidok`, `ustawPredkoscCzasu`, `zatrzymaj`, `wznow`.
- **Diagram ERD.** Pliki JSON zapisują encje z nazwami pól w camelCase. Pola dodane względem ERD, potrzebne do działania symulacji:
  - `DROGA`: `idSkrzyzowaniaA/B` (końce drogi), `zamknieta`, `limitBudowy`;
  - `PAS_DROGI`: `zSkrzyzowania`, `doSkrzyzowania`, `indeksWKierunku`;
  - `SKRZYZOWANIE`: `sterowanie`, `osGlowna`, `promien` (rondo), `atrakcyjnosc`, `mieszkalnosc`;
  - `SYGNALIZACJA_SWIETLNA`: `idDrogi`, `grupa`, `przesuniecie`;
  - `POJAZD`: typ kierowcy, `pijany`, stan wypadku, misja służb.

  `HISTORIA_SYMULACJI` to dziennik zdarzeń w zakładce „Zdarzenia”.
