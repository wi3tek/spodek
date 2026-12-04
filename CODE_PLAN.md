# CODE_PLAN – dziennik przekazań między agentami

## Aktywny plan

- [PLAN_PLAYER_USER.md](PLAN_PLAYER_USER.md) – User 1:1 Player, zarządzani goście, claim w aplikacji, `leagueAlias` (5 etapów; stan: **żaden etap nie rozpoczęty**).

## Ostatnie zmiany

<!-- Nowe wpisy dopisuj na końcu tej sekcji. Format:
### YYYY-MM-DD – krótki tytuł
- Zmienione pliki: ...
- Kluczowe decyzje: ...
- Otwarte pytania: ...
(5-10 linii łącznie) -->

### 2026-12-04 – Audyt architektury Player/User i plan wdrożenia
- Zmienione pliki: dodano `PLAN_PLAYER_USER.md` (kod aplikacji bez zmian).
- Kluczowe decyzje: 5 etapów wdrożenia, migracja prod idempotentna z dry-run, nowe indeksy partial unique tworzone przed usunięciem starych.
- Nadmiarowe profile PRO (User 1:N) są demotowane do gości zarządzanych przez dawnego właściciela (odwracalne przez `previousUserId`).
- Testy w planie są wyjątkiem od reguły "bez testów w MVP" (na życzenie użytkownika).
- Otwarte pytania: patrz sekcja 5 w `PLAN_PLAYER_USER.md` (demotacja PRO, sync `AppUser.name` = `Player.alias`, goście bez opiekuna).

## Otwarte pytania

- Czy przejęcie profilu ma synchronizować `AppUser.name` z aliasem gościa? (`PLAN_PLAYER_USER.md`, sekcja 5, pkt 2)
- Czy demotacja nadmiarowych profili PRO do gości jest akceptowalna dla prod? (sekcja 5, pkt 1)
