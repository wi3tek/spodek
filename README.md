# 🎮 Algorytm Matchmakingu v2 — Konfiguracja i Zasady

Algorytm opiera się na **systemie punktów karnych**. Kiedy szuka optymalnego składu (4 graczy z listy obecności na kanapie), generuje wszystkie możliwe warianty dwójek A vs B, a następnie ocenia każdy wariant pod kątem rotacji, sprawiedliwej liczby meczów, przerw na ławce oraz balansu umiejętności. **Wygrywa wariant z najniższym (lub najbardziej ujemnym) wynikiem punktowym.**

---

## 1. Tryby matchmakingu w sezonie (`matchmakingMode`)

Każdy sezon może mieć ustawiony własny tryb matchmakingu (domyślnie `FAIR_MIX`, aby nowe osoby i „starzy wyjadacze” grali razem w mieszanych składach bez zabetonowanych par):

| Tryb | Mnożnik ELO | Jak działa dla graczy |
| :--- | :---: | :--- |
| **`FAIR_MIX`** *(domyślny)* | `0.25x` | **Najpierw mieszanie składów i równa liczba meczów**, a w drugiej kolejności łagodny balans sił. Uwzględnia wygaszanie starego ELO po `400` dniach bez gry oraz aktualną formę z ostatnich 5 meczów (`±60` pkt). |
| **`SEASON_RESET`** | `0.30x` | ELO liczone z perspektywy bieżącego sezonu — historyczne rankingi sprzed lat nie narzucają składów od pierwszego spotkania. |
| **`ROTATION_ONLY`** | `0.0x` | **Czysta rotacja** — ranking ELO jest całkowicie wyłączony. Liczą się wyłącznie różne pary, różni przeciwnicy, równa liczba meczów i kolejność z ławki. |
| **`BALANCED_ELO`** | `1.0x` | Pełne wyrównanie poziomu drużyn na podstawie ELO. Najlepszy tryb, gdy priorytetem są maksymalnie zacięte mecze o zbliżonej sile ekip. |

> W generatorze par można też tymczasowo przełączyć tryb dla pojedynczej propozycji meczu bez zmiany ustawień całego sezonu.

---

## 2. Jak liczone jest ELO w Matchmakingu v2?

Aby stare rankingi sprzed lat nie krzywdziły wracających lub sporadycznych graczy w grupie:

1. **Wygaszanie nieaktywnego ELO (`elo.decay-after-days: 400`):** Jeśli gracz nie rozegrał meczu w lidze przez dłuższy czas (ponad `400` dni), waga jego historycznego ELO jest płynnie wygaszana w stronę neutralnego poziomu startowego.
2. **Aktualna forma (`elo.form-step: 12`):** System patrzy na bilans z ostatnich **5** meczów (maksymalnie `±60` pkt korekty, po `12` pkt za wynik), dzięki czemu dyspozycja dnia ma realny wpływ na dobór par.
3. **Mnożnik trybu:** Dopiero tak wyliczona różnica sił między Drużyną A i Drużyną B jest mnożona przez `elo.difference-weight` (`0.5`) oraz mnożnik wybranego trybu (`0.0` / `0.25` / `0.30` / `1.0`).

---

## 3. Wagi główne (`matchmaking.weights` w `application.yaml`)

| Zmienna | Domyślnie | Cel i Działanie |
| :--- | :---: | :--- |
| `global-match-difference-penalty` | `1000` | Pilnuje sprawiedliwości rozegranych meczów na przestrzeni całego turnieju/wieczoru. Wysoka kara powoduje, że nikt nie stoi długo z boku. |
| `history.same-team-penalty` | `50` | Wymusza rotację *wewnątrz* drużyny. Kara dodawana, jeśli proponowana dwójka grała już dziś ramię w ramię. |
| `history.same-opponent-penalty` | `100` | Wymusza rotację *przeciwników*. Kara za każdą osobę z drużyny przeciwnej, z którą dany gracz już dziś rywalizował. |
| `history.season-history-weight` | `0.2` | Łagodna pamięć historii między kolejkami w tym samym sezonie (`20%` wagi kar dzisiejszych), żeby składy nie powtarzały się co tydzień. |
| `elo.difference-weight` | `0.5` | Bazowa waga różnicy ELO między Drużyną A a Drużyną B (skalowana mnożnikiem trybu sezonu). |
| `elo.decay-after-days` | `400` | Próg dni bez meczu w lidze używany do wygaszania starego historycznego ELO. |
| `elo.form-step` | `12` | Krok punktowy formy z ostatnich 5 meczów (daje maksymalnie `±60` pkt korekty). |

---

## 4. Zmęczenie i Głód gry (`matchmaking.streaks`)

System „poziomów” (levels) kontrolujący płynność zmian na kanapie. Działa bezpośrednio na konkretnego gracza:

* **Zmęczenie (`played-consecutive`) — Punkty Dodatnie (Kary)**
  * `level-1`: Pierwszy mecz (`0` — brak kary).
  * `level-2`: Drugi mecz z rzędu (`50` — lekki sygnał do rotacji).
  * `level-3`: Trzeci mecz z rzędu (`300` — wyraźna zachęta do odpoczynku).
  * `level-4`: Czwarty mecz z rzędu (`2000` — twardy hamulec, próba posadzenia gracza na ławce).
* **Głód gry (`benched-consecutive`) — Punkty Ujemne (Bonusy)**
  * `level-1`: Pierwszy mecz pauzy (`-100` — premia za powrót do gry).
  * `level-2`: Drugi mecz pauzy (`-1000` — silny priorytet wejścia na boisko w kolejnym meczu).

---

## 5. Jak to dostroić pod swoją ekipę?

- **„Chcemy maksymalnie różnych składów, ELO nas irytuje”:** ustaw na sezonie tryb `ROTATION_ONLY` lub zostaw `FAIR_MIX`.
- **„Dwójki grają za często razem w trakcie długiego sezonu”:** podnieś `same-team-penalty` (np. `50` → `80`) lub `season-history-weight` (`0.2` → `0.35`).
- **„Mecze bywają zbyt jednostronne”:** przełącz sezon na `BALANCED_ELO` albo zwiększ `elo.difference-weight` w `application.yaml`.
