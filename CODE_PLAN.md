# CODE_PLAN – dziennik przekazań między agentami

## Aktywny plan

- [PLAN_PLAYER_USER.md](PLAN_PLAYER_USER.md) – User 1:1 Player, zarządzani goście, claim w aplikacji, `leagueAlias` (5 etapów; stan: **Etapy 1–4 zaimplementowane w kodzie (czekają na weryfikację na kopii prod)**).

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

### 2026-12-04 – Etap 3: claimy, drzewo scalania, cofanie
- Nowe: `PlayerClaimRequest` + repo, `PlayerMergeService` (`decide`/`decideSwap`/`execute`, 5 gałęzi; remap przez `MongoTemplate`, ELO przez `RatingHistoryService`), `PlayerClaimService` (PUSH/PULL, accept/swap/reject/cancel/list/undo), `PlayerClaimController` `/api/player-claims`, `ClaimDtos`; testy `PlayerMergeServiceTest`, `PlayerClaimServiceTest`, `SupportServiceUnlinkTest`.
- Zmienione: `MongoIndexInitializer` (`pcr_*`), `PlayerLinkService` (`restoreOwner`, cache `stats`), `SupportService.unlinkPlayer` (ADMIN bez limitu; opiekun = wskazany → `previousManagedByUserId` → fallback), `AppNotification`.
- Decyzje: PUSH akceptuje znajomy, PULL akceptuje opiekun; w `BLOCKED` (wspólny mecz) wybiera zawsze przejmujący (swap/reject); `MERGING` + zapisane `recalcFrom` pozwala wznowić scalanie przez ponowny `accept`; undo tylko w 7 dni od `claimedAt` (były opiekun) lub ADMIN bez limitu; scalenia (A usunięty) są nieodwracalne.
- `mvnw.cmd test` zielone (123 testy). Otwarte: swap nie stosuje limitu gości; brak syncu `AppUser.name` (Etap 4); alias remap na kolekcji `league_player_aliases` (Etap 4); DoD na kopii prod (gałęzie, indeksy `pcr_*`).

### 2026-12-04 – Etap 4: unifikacja alias/leagueAlias, wygaszenie onboardingu
- Nowe: `LeaguePlayerAlias` + repo (kolekcja `league_player_aliases`, unikalny indeks `{leagueId,playerId}`), `AliasPolicyService` (jedyna ścieżka zmiany aliasu: ≤40 znaków, sync `Player.alias`+`aliasNormalized`+`AppUser.name`, kolizja z `Player`/cudzym `AppUser.name` case-insens. → 409 `ALIAS_TAKEN`), `LeaguePlayerAliasService` (`setAlias`/`removeAlias`/`preserveAlias`/`applyTo` na kopiach; unikalność efektywnego aliasu case-insens. w obrębie ligi, duplikaty między ligami OK), `AliasTakenException`; `PUT/DELETE /api/leagues/{id}/players/{pid}/alias`.
- Zmienione: `AdminService.getPlayersMapForLeague` (użyte w Stats/Season/Match/Matchmaking/LeagueService), `AccountService`, `PlayerSelfService`, `PlayerMergeService` (claim: `preserveAlias` + sync nazwy), `AuthService` (onboarding bez `TYPE_LINK_PLAYER`, nazwy ≤40), `OnboardingRequest` (@Deprecated), `LeagueAccessService`, `FriendService`, `CacheConfig`, `MongoIndexInitializer`, `GlobalExceptionHandler`; usuwanie ligi czyści aliasy.
- `mvnw.cmd test` zielone (147 testów; nowe: `AliasPolicyServiceTest`, `LeaguePlayerAliasServiceTest`, `AuthServiceOnboardingTest`).
- Otwarte: brak unikalnego indeksu na `AppUser.name` (walidacja aplikacyjna); istniejące duplikaty nazw/aliasów z prod; frontend aliasu ligowego (Etap 5); test Stats/Season z `leagueAlias` nie dodany; DoD na kopii prod.

### 2026-12-04 – Etap 5a: weryfikacja claimu, frontend API + Moi goście
- Claim nie nadpisuje `AppUser.name` (`PlayerMergeService.linkClaimant` bez `syncUserName`); testy `PlayerMergeServiceTest` zielone.
- Nowe: `core/services/player-claim.service.ts` (goście, transfer, claimy, undo, `leagueAlias` PUT/DELETE), `core/models/player-claim.model.ts`, `features/auth/profile/guest-management.component.ts` (lista, wskaźnik x/10 dla FREE, transfer do znajomego).
- Zmienione: `profile.component.ts` (sekcja „Moi goście” przed „Moi gracze”).
- Otwarte pytania #1 i #2 zamknięte (#2: demotacja PRO zweryfikowana na dry-run prod).
- `npm run build -- --configuration production`: 0 błędów. Otwarte: UI claimów/aliasu ligowego (reszta Etapu 5), DoD na kopii prod.

### 2026-12-04 – Etap 5b: claim przez znajomych, modal scalania, cofanie 7 dni
- Nowe FE: `shared/components/claim-dialog/claim-dialog.component.ts` (ostrzeżenie o nieodwracalności scalenia + checkbox, `ALIAS_TAKEN` → nowy alias, BLOCKED → zamień/odrzuć), `features/auth/profile/claims-panel.component.ts` (do rozpatrzenia / wysłane / cofnij 7 dni), `features/friends/friend-claim-actions.component.ts` (PUSH i PULL przy znajomym).
- Zmienione FE: `guest-management` (przycisk „Zaproś do przejęcia”), `profile.component.ts`, `friends.component.ts`, `header.component.ts` (ikona `PLAYER_CLAIM_*`), serwis/model claimów.
- Minimalny backend (brak źródła danych w API): `GET /api/player-claims/undoable` (`PlayerClaimService.listUndoable`) i `GET /api/players/friends/{id}/guests` (`GuestManagementService.listFriendGuests`, wymaga ACCEPTED).
- Admin unlink: bez zmian (istniejący `DELETE /api/admin/users/unlink-player/{id}`); UI admina nie zrobiony.
- Otwarte: testy jednostkowe nowych endpointów; i18n ikon `PLAYER_TRANSFER`; ręczne scenariusze 4–7.

### Etap 5c: UI aliasu w lidze, uproszczony onboarding
- BE: `LeaguePlayerEntry` (`dto/LeaguePlayerDtos.java`) ma `leagueAlias` i `canEditLeagueAlias` (self lub zarządca ligi, zgodnie z `LeaguePlayerAliasService.authorize`); `LeagueService` je wypełnia.
- FE: `league-seasons` – edycja/przywracanie `leagueAlias` inline, obsługa 409 `ALIAS_TAKEN` (toast, edytor otwarty), badge „Ksywka w lidze”.
- Onboarding: `welcome` to tylko potwierdzenie; usunięto `playedBefore`/`requestedPlayerAlias`/`description` z payloadu (`OnboardingPayload` – pola opcjonalne). `messages` nie tworzy już wątków LINK_PLAYER.
- Weryfikacja: `npm run build -- --configuration production` OK; `mvnw.cmd test` 147/147 testów, BUILD SUCCESS.
- Otwarte: ręczny test UI aliasu; ikona `x` w `spoda-icon` do weryfikacji.

## Otwarte pytania

- (brak)


### 2026-12-04 – Wdrożenie migracji player-user na prod
- Prod: `player-user-v1` DONE, 40 opiekunów przypisanych, 0 gości bez opiekuna, 0 duplikatów aliasów, usunięto `player_alias_normalized_idx`.
- Baza lokalna: `createdBy: SYSTEM_MIGRATION` zamienione na ID właściciela (prod bez zmian).
- Config: `player-user` domyślnie `enabled=false`, `dry-run=false`.
- Do zrobienia: usunąć zmienne `PLAYER_USER_MIGRATION_*` z Render; usunąć `backend/scripts/mongo/` po akceptacji; ręczny test aliasu ligowego.