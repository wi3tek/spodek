# CODE_PLAN – dziennik przekazań między agentami

## Aktywny plan

- [PLAN_PLAYER_USER.md](PLAN_PLAYER_USER.md) – User 1:1 Player, zarządzani goście, claim w aplikacji, `leagueAlias` (5 etapów; stan: **Etap 1 zaimplementowany w kodzie (czeka na weryfikację na kopii prod)**).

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

### 2026-12-04 – Etap 1: model, migracja, indeksy, 1:1
- Nowe: `SportType`, `PlayerUserMigrationService` (K0–K3, dry-run, idempotentna), `PlayerUserMigrationRunner` (K4 create-before-drop indeksów partial unique + K5 znacznik; flaga `PLAYER_USER_MIGRATION_ENABLED`/`_DRY_RUN`), skrypty `preflight-/verify-player-user.js`, testy (migracja, `LeagueSportTypeTest`, `PlayerSelfServiceTest`).
- Zmienione: `Player` (managedBy/previous*/claimedAt, bez `@Indexed` na userId), `League.sportType` + DTO (`sportType`, `maxPlayersPerSide`), `PlayerRepository` (List + nowe metody), `AdminService`/`MigrationService` (obsługa List), `MongoIndexInitializer` (usunięty dedupe aliasów i globalny unikalny indeks; `ensurePartialUniqueIndex`), `PlayerSelfService` i `SupportService` (1:1), `GlobalExceptionHandler` (DuplicateKey → 409), `application.yaml`.
- `MatchServiceTest`: naprawiono istniejące błędy (brak mocka `SeasonRepository`, zbędny stubbing) – `mvnw.cmd test` zielone (47 testów).
- Wszystkie `SportType` mają na razie `maxPlayersPerSide=4` (bez zmiany zachowania; różnicowanie w Etapie 2).
- Otwarte: ręczne punkty DoD (start na kopii prod, dry-run=false, weryfikacja `verify-player-user.js`) – do wykonania przed deployem.

### 2026-12-04 – Etap 2: goście, limity, transfer opieki
- Nowe: `PlayerLinkService` (`linkToUser`/`unlinkToGuest`/`resolveFallbackManager`, czyszczenie cache), `GuestManagementService` (limit 10 gości FREE, transfer do znajomego + powiadomienie `PLAYER_TRANSFER`, lista, osierocone, reassign), `GuestDtos`; testy `GuestManagementServiceTest`, `AdminServiceGuestTest`, `AccountServiceDeleteTest`.
- Zmienione: `AdminService` (`assertAliasUnique` zamiast globalnej: podpięci globalnie, goście per opiekun; nowy gość z `managedByUserId`; `canManageUnlinkedGuest`), `MatchService` (usunięta walidacja „jeden user w lidze”, ten sam gracz 2x → 400, limit graczy z `sportType` ligi), `SupportService` (link/unlink przez `PlayerLinkService`, opcjonalny `managerId`), `AccountService` (przekazanie gości, odpięcie profilu; preview ma `managedGuestsCount`), `PlayerController` (`/managed`, `/{id}/transfer-management`), `AdminUserController` (`/players/orphans`, `/players/{id}/reassign-manager`), `PlayerSelfService`, `AppNotification`.
- `mvnw.cmd test` zielone (64 testy). Otwarte: DoD na kopii prod (goście przypisani, lista osieroconych, limit tylko dla nowych).
- Admin przekazujący cudzego gościa też musi być znajomym celu (decyzja uproszczona).

## Otwarte pytania

- Czy przejęcie profilu ma synchronizować `AppUser.name` z aliasem gościa? (`PLAN_PLAYER_USER.md`, sekcja 5, pkt 2)
- Czy demotacja nadmiarowych profili PRO do gości jest akceptowalna dla prod? (sekcja 5, pkt 1)
