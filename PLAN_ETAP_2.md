# Plan prac — Etap 2 (`PLAN_ETAP_2`)

> **Zakres z Trello (`ŚPODA DEV`):**
> - **Etap 0 (dokończenie `[Etap 1]`):** 4 pozostałe poprawki UX (mocniejsze tło sezonu, tytuł ligi/sezonu w 1 linii, wyciszenie toasta przy kopiowaniu, 1 linia statystyk gracza w szczegółach meczu).
> - **Etap 2A & 2B (`ROZWÓJ`):** `[Etap 2] Edycja Ligi, Status Ligi & Format / Osobne ELO (1v1 vs 2v2)`
> - **Etap 2C (`REFAKTOR`):** `[Etap 2] Bezpieczna edycja meczu: Zamiana gracza, ostrzeżenia i Zapisz`
>
> **Zasada nadrzędna:** Pełna wsteczna kompatybilność z istniejącymi dokumentami na produkcji (stare ligi bez `matchFormat` działają domyślnie jako `TWO_VS_TWO` (`2v2`), bez wymogu migracji bazy).

---

## Etap 0 — Dokończenie drobiazgów UX z Etapu 1 *(wykonać jako pierwszy)*

**Cel:** Zamknięcie ostatnich 4 otwartych punktów wizualnych z kart `[Etap 1]`.

### Frontend
- `frontend/src/app/features/league-seasons/league-seasons.component.scss` & `dashboard.component.scss`
  - Mocniejsze wyeksponowanie ustawionego tła/grafiki na karcie sezonu (wyższe krycie/kontrast w stosunku do kart bez grafiki).
  - Utrzymanie nazwy ligi na karcie dashboardu oraz nazwy sezonu w 1 linii (`white-space: nowrap; overflow: hidden; text-overflow: ellipsis;` zamiast zawijania do 2 wierszy).
- `frontend/src/app/features/season/season.component.ts` & `league-seasons.component.ts`
  - Wyciszenie dublowanego `this.toast.show(...)` po kopiowaniu linku/kodu do schowka na urządzeniach mobilnych / dotykowych (pozostaje wizualna zmiana stanu przycisku na `Skopiowano`, bez nakładania się na systemowy dymek Androida).
- `frontend/src/app/features/season/components/season-matches-panel.component.ts`
  - Utrzymanie długiej nazwy gracza i kompletu statystyk (`⚽`, `👟`, `🟨`, `🟥`) w **1 linii** w szczegółach meczu (`.player-entry` z `flex-wrap: nowrap`, pomniejszony font/ikony, `ellipsis` wyłącznie na nazwie gracza).

**Effort:** `Low` / `Medium`

---

## Etap 2A — Edycja Ligi, Logo + Kłódeczka, Liczba Sezonów & `matchFormat`

**Cel:** Dodanie pełnej edycji ligi w UI, usunięcie mylącego statusu `Aktywna` z bytu Ligi, wyświetlenie logo ligi z narożną ikoną widoczności oraz dodanie wyboru formatu (`1v1`, `2v2`, `MIXED`).

### Backend
- `backend/src/main/java/pl/backend/spodek/model/LeagueMatchFormat.java` *(nowy enum)* lub wewnątrz `League.java`:
  - Wartości: `ONE_VS_ONE` (`1v1`), `TWO_VS_TWO` (`2v2`), `MIXED` (`Mieszany`).
  - W `League.java`: pole `private String matchFormat;` + helper `getEffectiveMatchFormat()` zwracający `TWO_VS_TWO` dla `null`/pustych wartości (kompatybilność z prod!).
- `backend/src/main/java/pl/backend/spodek/model/SportType.java`
  - Dodać flagę `boolean playerEloEnabled` do enuma (np. `EA_FC(4, true)`, `NBA(4, true)`, `SQUASH(4, true)`, `FOOTBALL(4, false)`), przygotowując czyste rozgraniczenie dyscyplin z ELO indywidualnym vs drużynowym w przyszłym Etapie 8.
- `backend/src/main/java/pl/backend/spodek/dto/LeagueViewResponse.java` & `RestDtos.java`
  - Dodać pola: `String matchFormat`, `int activeSeasonsCount`, `int totalSeasonsCount`, `boolean playerEloEnabled`.
  - Zachować `status` opcjonalnie wstecznie (lub wygasić z renderowania na kartach UI).
- `backend/src/main/java/pl/backend/spodek/service/LeagueService.java`
  - W `createLeague` i `updateLeague` obsługiwać `matchFormat` (walidacja dozwolonych wartości) oraz upewnić się, że `logoUrl`, `name`, `description`, `visibility` i `matchFormat` zapisują się spójnie.
  - W `getVisibleLeagues` / `toViewResponse` wyliczać `activeSeasonsCount` i `totalSeasonsCount` na podstawie sezonów danej ligi.

### Frontend
- `frontend/src/app/core/models/league.model.ts` & `core/services/league.service.ts`
  - Dodać `matchFormat?: 'ONE_VS_ONE' | 'TWO_VS_TWO' | 'MIXED'`, `activeSeasonsCount?: number`, `totalSeasonsCount?: number`, `playerEloEnabled?: boolean`.
- `frontend/src/app/features/dashboard/dashboard.component.html` / `.ts` / `.scss` & `league-seasons/league-seasons.component.html` / `.ts`
  - **Karta ligi:**
    - W miejscu ikony `globe`/`lock` wyświetlać **logo ligi** (`liga.logoUrl`, z fallbackiem na ikonę `stadium` przy pustym URL).
    - Małą ikonkę kłódki / globusa umieścić jako dyskretny znacznik w rogu emblematu.
    - Usunąć badge `Aktywna` / `Zakończona` dla samej Ligi; zamiast niego pokazywać pigułkę liczby sezonów (np. `{{ activeSeasonsCount }} / {{ totalSeasonsCount }} sez.`) oraz format (`1v1`, `2v2`, `Mieszany`).
  - **Modale `Nowa liga` & `Edytuj ligę`:** dodać pola `Logo ligi (URL)` (z podglądem/walidacją URL) oraz wybór `Format rozgrywek` (`1v1`, `2v2`, `Mieszany`), a w widoku ligi/dashboardzie przycisk edycji ligi dla właściciela/uprawnionych.

**Effort:** `Medium`

---

## Etap 2B — Reguły formatu w meczu, walidacja `1v1` / `2v2` i oznaczenie ELO w `MIXED`

**Cel:** Wymuszenie reguł liczebności składów dla `1v1` i `2v2`, obsługa `MIXED` (średnia ELO drużyny działa elastycznie w `RatingMode.TEAM`) oraz uogólnienie/zabezpieczenie silnika ELO pod przyszłe dyscypliny.

### Backend
- `backend/src/main/java/pl/backend/spodek/service/MatchService.java`
  - Przy tworzeniu i edycji meczu sprawdzać liczbę graczy po obu stronach zgodnie z `league.getEffectiveMatchFormat()` i `league.getEffectiveSportType().getMaxPlayersPerSide()`:
    - `ONE_VS_ONE`: dokładnie `1` gracz po stronie gospodarzy i `1` po stronie gości.
    - `TWO_VS_TWO`: dokładnie `2` graczy po stronie gospodarzy i `2` po stronie gości (twarde wymuszenie `2v2`).
    - `MIXED`: od `1` do `maxPlayersPerSide` (w praktyce `1v1`, `2v2`, `1v2`, zachowana pełna kompatybilność z historią).
- `backend/src/main/java/pl/backend/spodek/rating/service/ExpectedScoreService.java` & `RatingHistoryService.java`
  - W `ExpectedScoreService.prepareTeamBaseRating`: zastąpić sztywny `switch (1, 2)` ogólną średnią arytmetyczną dla `teamSize >= 1` (czytelniejszy kod, zachowuje identyczny wynik dla `1v1`, `2v2` i `1v2` w `MIXED`).
  - Respektować flagę `sportType.isPlayerEloEnabled()` (dla `EA_FC`/`NBA`/`SQUASH` ELO graczy działa jak dotychczas; gotowe wyłączenie dla sportów zespołowych typu `FOOTBALL` w Etapie 8).

### Frontend
- `frontend/src/app/features/season/components/season-match-form-modal.component.ts` (+ HTML)
  - Dynamiczne limity z `league.matchFormat`:
    - w `ONE_VS_ONE`: max `1` gracz na stronę + wymóg `1` po obu stronach w walidacji formularza,
    - w `TWO_VS_TWO`: wymóg `2` graczy po obu stronach w walidacji (`isFormValid()`),
    - w `MIXED`: od `1` do `maxPlayersPerSide` (domyślnie do `2` w esporcie).
- `frontend/src/app/features/season/components/season-table-panel.component.ts` & `league-seasons.component.html`
  - Dla lig z formatem `MIXED`: przy kolumnie `ELO` w tabeli sezonu (i nagłówku ligi) wyświetlać dyskretną gwiazdkę `*` z tooltipem/legendą informującą o większej chwiejności ELO przy mieszaniu meczów `1v1` i `2v2`.

**Effort:** `High`

---

## Etap 2C — Bezpieczna edycja meczu: Zamiana gracza, ostrzeżenia i jawny `Zapisz` (Wariant A)

**Cel:** Wprowadzenie przewidywalnego, bezpiecznego UX formularza meczu bez ukrytego auto-zapisu w tle i bez przypadkowej utraty statystyk zawodnika.

### Backend
- `backend/src/main/java/pl/backend/spodek/service/MatchService.java`
  - Zweryfikować ścieżkę `updateMatch`: przy zmianie `playerId` na danej stronie (zamiana gracza) statystyki (`goals`, `assists`, `ownGoals`, `yellowCards`, `redCards`), `rosterPlayerIds` oraz przeliczenie ELO (`RatingHistoryService.recalculateHistoryFromMatch`) muszą zapisać się czysto i deterministycznie.

### Frontend
- `frontend/src/app/features/season/components/season-match-form-modal.component.ts` (+ HTML/SCSS)
  - **Wyłączenie ukrytego auto-zapisu (`Wariant A`):**
    - Usunąć całkowicie `autoSaveGoalIfEditing()` z metod `changePlayerGoals` / `changePlayerAssists` / `changePlayerOwnGoals` (brak cichych zapisów przy klikaniu `+1` w tle!).
    - Wszystkie modyfikacje bramek, asyst, kartek i składów trafiają do bazy **wyłącznie po kliknięciu przycisku zapisu**:
      - w meczu zakończonym: przycisk `Zapisz zmiany`,
      - w meczu trwającym (`!newMatch.finished`): główny przycisk `Zapisz i zamknij` oraz opcjonalny pomocniczy `Zapisz (aktualizuj LIVE)` (wysyła `updateMatch` i odświeża tablicę LIVE bez zamykania okna edycji).
    - Dodać śledzenie zmian (`hasUnsavedChanges`): przy próbie zamknięcia (`Anuluj`, `Esc`, kliknięcie poza modal) z niezapisanymi zmianami wyświetlić lekkie potwierdzenie (`ConfirmDialogService`), aby zapobiec przypadkowej utracie wpisów.
  - **Akcja „Zamień gracza” (`⇄`):**
    - Przy każdym zawodniku w składzie dodać przycisk `Zamień gracza`, który otwiera kompaktowy wybór innego gracza dostępnego w lidze (bez zbędnego zagnieżdżonego modala) i **przenosi na niego wszystkie statystyki** (`goals`, `assists`, `ownGoals`, `yellowCards`, `redCards`) dotychczasowego gracza.
  - **Ostrzeżenie przy usuwaniu gracza:**
    - Jeśli usuwany gracz ma niezerowe statystyki (`goals > 0 || assists > 0 || ownGoals > 0 || yellowCards > 0 || redCards > 0`), wywołać `ConfirmDialogService` z konkretną informacją o usuwanych statystykach (np. `⚽ 2, 👟 1`) i podpowiedzią użycia funkcji „Zamień gracza”.

**Effort:** `High`

---

## Przewodnik uruchamiania etapów (oszczędzanie tokenów i Effort)

- **Zasada:** Każdy pod-etap (**`0`**, **`2A`**, **`2B`**, **`2C`**) uruchamiaj w **osobnej, świeżej konwersacji** z `@PLAN_ETAP_2.md`.
- **Zalecany Effort:**
  - **Etap 0:** `Low` lub `Medium`
  - **Etap 2A:** `Medium`
  - **Etap 2B:** `High`
  - **Etap 2C:** `High`

### Gotowe prompty startowe

**Etap 0 (`Effort: Low` / `Medium`):**
```text
Realizuj wyłącznie Etap 0 z @PLAN_ETAP_2.md.
Czytaj wyłącznie wskazane pliki frontendowe (`league-seasons`, `dashboard`, `season`, `season-matches-panel`).
Nie skanuj całego repozytorium i nie uruchamiaj testów przeglądarkowych.
Po zmianach uruchom `npm run build` w `frontend/` i podaj zwięzłe podsumowanie zmian.
```

**Etap 2A (`Effort: Medium`):**
```text
Realizuj wyłącznie Etap 2A z @PLAN_ETAP_2.md.
Zachowaj 100% wstecznej kompatybilności ze starymi ligami w MongoDB (brak `matchFormat` oznacza domyślnie `TWO_VS_TWO`).
Czytaj wyłącznie pliki z Etapu 2A i ich bezpośrednie importy; nie generuj nowych testów jednostkowych (dostosuj istniejące tylko jeśli wymaga tego sygnatura DTO).
Po zmianach uruchom `mvnw.cmd test` oraz `npm run build` i podsumuj zmienione fragmenty.
```

**Etap 2B (`Effort: High`):**
```text
Realizuj wyłącznie Etap 2B z @PLAN_ETAP_2.md.
Czytaj wyłącznie `MatchService`, `ExpectedScoreService`, `RatingHistoryService`, `season-match-form-modal.component`, `season-table-panel.component` oraz `league-seasons.component`.
Zachowaj kompatybilność wsteczną dla historycznych meczów z produkcji i respektuj `SportType.playerEloEnabled`.
Po zmianach uruchom `mvnw.cmd test` oraz `npm run build`.
```

**Etap 2C (`Effort: High`):**
```text
Realizuj wyłącznie Etap 2C z @PLAN_ETAP_2.md.
Czytaj wyłącznie `season-match-form-modal.component.*` oraz `MatchService` (ścieżkę `updateMatch`).
Wdróż Wariant A (zero ukrytego `autoSaveGoalIfEditing`, jawne przyciski zapisu + potwierdzenie wyjścia przy niezapisanych zmianach), akcję `Zamień gracza` z zachowaniem statystyk oraz ostrzeżenie przy usuwaniu gracza ze statystykami.
Po zmianach uruchom `mvnw.cmd test` oraz `npm run build`.
```
