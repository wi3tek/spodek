# PLAN WDROŻENIA: User 1:1 Player + Zarządzani Goście + Claim w aplikacji

Źródło decyzji: `transkrypcja_analizy_architektury_player_user.md` · Zasady: `AGENTS.md`.
Plan powstał na podstawie audytu kodu (backend + frontend). **Kod aplikacji nie był zmieniany.**
Każdy etap = osobna sesja czatu + osobny deploy. Ścieżki backendu względem `backend\src\main\java\pl\backend\spodek\` (skrót `~`), frontend względem `frontend\src\app\` (skrót `FE`).

> Uwaga: `AGENTS.md` zabrania testów w fazie MVP. Testy w tym planie są wymagane **wyjątkowo, na wyraźne życzenie** (migracje produkcyjne). Testy piszemy tylko dla elementów z tego planu (Mockito, styl jak `MatchServiceTest`), uruchamianie: `cd backend; .\mvnw.cmd test`.

## Spis decyzji (stan docelowy)

| Temat | Decyzja |
|---|---|
| Relacja | `User 1:1 Player` (unikalny `Player.userId` tylko gdy `userId` jest stringiem) |
| Goście | `userId = null`, `createdBy` niezmienny (audyt), `managedByUserId` zmienny |
| Limit | FREE: `countByManagedByUserIdAndUserIdIsNull(userId) < 10` przy **tworzeniu** i **przejmowaniu opieki**; PRO/ADMIN bez limitu; claim zwalnia slot |
| Alias | `AppUser.name` = `Player.alias` (nazwa profilu). Globalna unikalność tylko dla `userId != null` (Partial Unique Index). Goście mogą mieć duplikaty |
| `leagueAlias` | Lekka kolekcja `league_player_aliases` (wzór: `LeagueTeamAlias`); wyświetlanie `leagueAlias ?? player.alias` |
| Claim | `PlayerClaimRequest` (PUSH/PULL, TTL 7 dni) + `Friendship.ACCEPTED` + `AppNotification`; bez tokenów |
| Cofanie | 7 dni dla byłego opiekuna (`previousManagedByUserId`), potem tylko ADMIN |
| Sport | `League.sportType` (null ⇒ `EA_FC`), `maxPlayersPerSide` z konfiguracji sportu |

---

## 1. Luki i kolizje w obecnym kodzie

### 1.1 Model i indeksy (MongoDB)

| # | Miejsce | Kolizja z architekturą docelową |
|---|---|---|
| M1 | `~\model\Player.java` | Brak `managedByUserId`, `previousUserId`, `previousManagedByUserId`, `claimedAt`. `userId` ma `@Indexed(sparse = true)` (nieunikalny) → 1:N. `leagueId` legacy (zawsze null). |
| M2 | `~\config\MongoIndexInitializer.java` `migratePlayerIndexes()` (l. 110–138) | Tworzy **globalny unikalny** `player_alias_normalized_idx` na `aliasNormalized` – blokuje duplikaty aliasów gości. |
| M3 | ten sam plik, `migratePlayersToFreeAgents()` (l. 140–204) | **Przy każdym starcie** deduplikuje aliasy WSZYSTKICH graczy (sufiksy 2,3…) i zeruje `leagueId`. Po zmianie modelu psułby aliasy gości i cofał nową politykę. Musi zostać wyłączony/zawężony przed zmianą indeksu. |
| M4 | ten sam plik, `ensureIndex(...)` (l. 223–235) | Sprawdza istnienie indeksu **tylko po polach** (`isIndexForFields`), nie po nazwie/opcjach, a wyjątki połyka (`log.warn`). Stary unikalny indeks zostałby uznany za „istniejący”, nowy partial nigdy by nie powstał, a błąd utworzenia unikalnego indeksu przeszedłby po cichu. Wymaga `ensurePartialUniqueIndex` (porównanie `name` + `partialFilterExpression` + `unique`). |
| M5 | `application.yaml` | Profil prod: `auto-index-creation: false` → adnotacje `@Indexed`/`@CompoundIndex` **nie tworzą** indeksów na prod; wszystkie indeksy muszą powstać programowo. Profil dev: `auto-index-creation: true` → pozostawienie `@Indexed(sparse=true)` na `Player.userId` obok indeksu partial da `IndexOptionsConflict` (ta sama para kluczy, inne opcje) – adnotację trzeba usunąć. |
| M6 | `~\model\League.java` | Brak `sportType`. `@Builder` – nowe pole musi mieć getter null-safe (`getEffectiveSportType()`), bo prod ma dokumenty bez pola. |
| M7 | `~\model\AppUser.java` | `name` `@Indexed(unique)` (limit 60 w `AccountService.updateProfile`, unikalność przez `findByEmailOrName` – rozróżnia wielkość liter), `Player.alias` ma limit 40 i unikalność po `aliasNormalized` (lowercase). Dla legacy: nazwy z Google (`AuthService.resolveUniqueName`, np. „Jan Kowalski #1”) mogą być >40 znaków lub różnić się od aliasu. **Nie wolno** automatycznie ujednolicać przy starcie (ryzyko `DuplicateKeyException`). |
| M8 | Brak | Brak kolekcji `PlayerClaimRequest`, `LeaguePlayerAlias`; brak typów `AppNotification` dla claim/transferu (`~\model\AppNotification.java` ma tylko `TYPE_MATCH_ADDED`, `TYPE_ACCOUNT_LINKED` + stałe w `FriendService`). |

### 1.2 Repozytoria – pułapki po zmianie indeksu

- `~\repository\PlayerRepository.java`: `Optional<Player> findByAliasNormalized(String)` i `Optional<Player> findByAliasIgnoreCase(String)` – po dopuszczeniu duplikatów gości rzucą `IncorrectResultSizeDataAccessException`. Użycia: `~\service\AdminService.java` l. 200–201 (`assertAliasUniqueGlobally`), `~\migration\MigrationService.java` l. 329–330 (`getOrCreatePlayers`). **Zmiana na `List`/`findFirst…` MUSI wyjść przed zamianą indeksu.**
- `findByUserId` → `List<Player>` (użycia: `LeagueAccessService` l. 66, 172; `AccountService` l. 82, 165; `MatchService` l. 394; `AdminUserController` l. 88; `PlayerSelfService` l. 50; `SupportService` l. 202; mock w `MatchServiceTest` l. 124). Można zostawić `List` (kompatybilność), dodając `Optional<Player> findFirstByUserId`.
- Brak: `countByManagedByUserIdAndUserIdIsNull`, `findByManagedByUserIdAndUserIdIsNull`, `findByUserIdIsNull`, `findByUserIdIsNotNull`, wariantu aliasu ograniczonego do `userId != null`.

### 1.3 Logika serwisów

| # | Plik / metoda | Konflikt |
|---|---|---|
| S1 | `~\service\PlayerSelfService.java` (`FREE_MAX_OWN_PLAYERS = 1` l. 34, `getMyPlayersOverview` l. 48–61, `createMyPlayer` ~l. 72–106) | PRO ma nielimitowanych własnych graczy (1:N). Docelowo 1:1 dla wszystkich planów. DTO `MyPlayersOverviewResponse` (`maxAllowed/unlimited/canCreateMore`) – zachować kształt dla starego frontu. |
| S2 | `~\service\AdminService.java` `savePlayer` (l. 117–153), `assertAliasUniqueGlobally` (l. 195–206) | Nowy gość: brak `managedByUserId`, brak limitu 10, unikalność aliasu globalna dla wszystkich. |
| S3 | `AdminService.canManageUnlinkedGuest` (l. 179–193), `canCreateGuestPlayer` (l. 155–161) | Opiera się na `createdBy`/ownerze ligi. Docelowo `managedByUserId` (z fallbackiem dla legacy `null`). |
| S4 | `AdminService.getPlayersMap()` (`@Cacheable("playersCache")`, l. 50–55) | Zwraca globalnie wszystkich graczy; **brak** miejsca na `leagueAlias`. Cache współdzieli obiekty `Player` – nie wolno mutować aliasu in-place (patrz Etap 4). |
| S5 | `~\service\MatchService.java` `validateUserUniquenessInLeague` (l. 354–409; wywołania l. 51, 269) | Wymusza „1 user = 1 gracz w lidze” – przy 1:1 zbędne (po demotacji nadmiarowych graczy do gości). Zostaje tylko kontrola duplikatu `playerId` w meczu (obecna `validatePlayersAvailability` używa `Set`, nie wykrywa tego samego gracza po obu stronach). |
| S6 | `MatchService.sanitizeSide` (l. 544–561, komunikat l. 551) | **Hardcode max 4 graczy na stronę.** Do zastąpienia `maxPlayersPerSide` z `League.getEffectiveSportType()`. Frontend ma hardcode `>= 2` (`FE\features\season\components\season-match-form-modal.component.ts` l. 487) i `>= 4` (l. 454). |
| S7 | `~\service\SupportService.java` `linkUserToPlayer` (l. 186–239), `unlinkPlayer` (l. 241–247), `linkPlayerAndResolve` (l. 149–176) | Link bez kontroli 1:1; `unlinkPlayer` ustawia tylko `userId = null` (brak `previousUserId`, `managedByUserId`, `claimedAt`) → odpięty gość byłby osierocony. |
| S8 | `~\service\AccountService.java` `deleteMyAccount` (l. 109–187), `getDeletePreview` | Odpina wszystkich graczy (`userId = null`), nie przekazuje gości zarządzanych przez usuwanego usera → osierocenie. `updateProfile` zmienia tylko `AppUser.name` (bez syncu z `Player.alias`). |
| S9 | `~\service\AuthService.java` `completeOnboarding` (l. 214–232), `resolveUniqueName` (l. 304–320); `~\dto\OnboardingRequest` | Stary onboarding: `playedBefore` → wątek `TYPE_LINK_PLAYER` do ręcznej obsługi admina (wąskie gardło). Do wygaszenia (z zachowaniem obsługi istniejących wątków). |
| S10 | `~\security\LeagueAccessService.java` `resolveDisplayAlias` (l. 168–198), `getMemberLeagueIds` (l. 65–92) | Obsługa wielu playerów usera; `getMemberLeagueIds` liczy ligi z meczów (brak encji członkostwa) – zostaje, bo działa dla 1:1. |
| S11 | `~\service\FriendService.java` `searchCandidates` (l. 93–130), `resolveTargetUserId` (l. 270–286) | `playerRepository.findAll()` w pętli (wydajność); po zmianie powinno iść po `userId != null`. `targetPlayerId` zwraca `player.getUserId()` – działa dla gościa zablokowanego (poprawne). |
| S12 | `~\config\GlobalExceptionHandler.java` | Brak handlera `DuplicateKeyException` → wyścig przy unikalnym indeksie = HTTP 500. Dodać → 409. |
| S13 | `~\migration\MigrationService.java` `getOrCreatePlayers` (l. 320–350) | Importer ustawia `createdBy = "SYSTEM_MIGRATION"` i szuka po aliasie globalnie → po zmianie powinien preferować gościa/`List`. `createdBy` ≠ ID usera: backfill musi to walidować. |
| S14 | `~\config\MongoAuditConfig.java` | `createdBy` = ID usera, ale `"system"` bez auth. W prod występują wartości: ID usera / `"system"` / `"SYSTEM_MIGRATION"` / `null`. |
| S15 | Poza zakresem (tylko odnotowane) | `MatchService.notifyLeagueMilestonesIfReached` używa `playerRepository.findByLeagueId` (legacy `leagueId` zawsze `null`) – kamienie milowe praktycznie nie działają. Nie naprawiamy w tym planie. |

### 1.4 Miejsca przechowujące `playerId` (remap przy scalaniu A→B; przy migracji NIE ruszamy)

`Match.homeSide.players[].playerId`, `Match.awaySide.players[].playerId` (indeksy `match_home_players_idx`, `match_away_players_idx`), `PlayerRatingHistory.playerId` (`prh_league_player_created_idx`), `Matchweek.presentPlayerIds`, `SupportThread.linkedPlayerId`, (nowe) `LeaguePlayerAlias.playerId`. Metody pomocnicze: `MatchRepository.findByPlayerInvolvement / countByPlayerInvolvement / findByLeagueIdAndPlayerInvolvement`. Przeliczanie ELO: `~\rating\service\RatingHistoryService.recalculateHistoryFromMatch(leagueId, changeTime)` – kasuje historię `createdAt >= changeTime` i liczy mecze `finished` po **`Match.createdAt`**.

### 1.5 Konsumenci `Player.getAlias()` (do fallbacku `leagueAlias ?? alias`)

`~\mapper\MatchMapper` (l. 84, `resolvePlayerAlias`), `~\service\SeasonService` (l. 197, 290), `~\service\StatsService` (l. 46, 75, 127, 303, 323, 554, 599, 661, 795, 798, 830, 921, 942), `~\service\stats\funfacts\*` (przez `FunFactInput.getPlayersMap()`), `~\service\LeagueService.getLeaguePlayers` (l. 168–219), `~\service\MatchmakingService` (l. 148, 149, 184), `~\service\FriendService` (l. 112, 369), `MatchService` (l. 105, 130). Strategia: **jeden punkt wstrzyknięcia** – mapa graczy per liga z kopiami `Player` z podmienionym aliasem (Etap 4), zamiast edytować każde wywołanie.

### 1.6 Frontend (kolizje)

| Plik | Problem |
|---|---|
| `FE\features\auth\profile\profile.component.ts` (l. ~105–190, 992–1180) | UI „moi gracze” (lista, `canCreateMore`, dodawanie wielu, `deleteOwnPlayer`) – 1:N. |
| `FE\features\auth\welcome\welcome.component.ts` (l. 28–110, 269–295), `FE\core\services\auth.service.ts` (`OnboardingPayload` l. 34–35, `completeOnboarding` l. 249) | Stary onboarding `playedBefore` + `requestedPlayerAlias`. |
| `FE\core\services\admin.service.ts` (l. 53–66), `FE\core\models\player.model.ts` | `getMyPlayers/createMyPlayer/updateMyPlayer/deleteMyPlayer`, `MyPlayersOverview`, brak `managedByUserId`, `leagueAlias`. |
| `FE\features\admin\player-modal\player-modal.component.ts` (`isAliasUnique` l. 65–70) | Globalna unikalność aliasu po stronie klienta – dla gości ma zniknąć. |
| `FE\features\season\components\season-match-form-modal.component.ts` (l. 454, 463–479, 487) | Hardcode limitów stron + kontrola „ten sam user dwa razy” (`userId`). |
| `FE\features\league-seasons\league-seasons.component.html` (l. 183–222, `canManageLeague() && !p.userId`) | Miejsce akcji dla gości: zaproszenie do przejęcia, przekazanie opieki. |
| `FE\features\admin\admin-users\admin-users.component.ts` (l. 36, 782, 871–876), `FE\features\support\messages.component.ts` (l. 71, 281), `FE\core\services\support.service.ts` (l. 89–113) | Ręczne linkowanie gracza do usera / wątki `requestedPlayerAlias` – zostają (legacy + admin), z poprawkami. |
| `FE\core\services\notification.service.ts` (l. 8), `FE\shared\components\header\header.component.ts` (`notifIconName` l. 146–153) | Brak typów powiadomień `PLAYER_CLAIM_*`, `PLAYER_TRANSFER`. |
| `FE\features\friends\friends.component.ts` | Miejsce na skrót „przypisz mojego gościa tej osobie”. |
| Testy FE | W repo **brak** plików `*.spec.ts` → DoD frontu = `npm run build` + scenariusze ręczne. |

---

## 2. Plan bezpiecznej migracji produkcji (MongoDB + kompatybilność wsteczna)

### 2.0 Zasady ogólne

1. **Backup przed każdym etapem:** `mongodump --uri "$MONGO_URI" --out backup-YYYYMMDD` (kolekcje: `players`, `users`, `matches`, `player_rating_history`, `leagues`, `friendships`, `notifications`, `support_threads`).
2. **Zmiany addytywne:** nowe pola nullable; kod czyta je null-safe; **żadnych** zapisów do `matches`/`player_rating_history` w migracji.
3. **Brak transakcji** w kodzie (poza `MigrationService`; standalone Mongo ich nie wspiera) → każdy krok migracji idempotentny, z filtrem „jeszcze nie zrobione”, oraz uruchamiany z flagą.
4. **Dwufazowy rollout migracji:** deploy z `app.migration.player-user.dry-run=true` (tylko raport w logach) → przegląd → drugi start z `dry-run=false`. Flagi: `app.migration.player-user.enabled` (domyślnie `false`) i `app.migration.player-user.dry-run` (domyślnie `true`), env: `PLAYER_USER_MIGRATION_ENABLED`, `PLAYER_USER_MIGRATION_DRY_RUN`.
5. **Weryfikacja po deployu** (`getIndexes`), bo `MongoIndexInitializer` połyka wyjątki (M4).
6. Skrypty `mongosh` w `backend\scripts\mongo\` (obok `getCurrentIndexes.js`, `removeAllIndexes.js`): `preflight-player-user.js` (tylko odczyt), `verify-player-user.js` (po deployu).

### 2.1 Zapytania pre-flight (mongosh, tylko odczyt – uruchomić na prod PRZED Etapem 1)

```javascript
// P0. Stan indeksów
db.players.getIndexes();            // oczekiwane: player_alias_normalized_idx (unique), userId_1 (sparse)
db.users.getIndexes();

// P1. Userzy z >1 powiązanym Playerem (blokuje unikalny indeks userId)
db.players.aggregate([
  { $match: { userId: { $type: "string", $ne: "" } } },
  { $group: { _id: "$userId", n: { $sum: 1 }, ids: { $push: "$_id" }, aliases: { $push: "$alias" } } },
  { $match: { n: { $gt: 1 } } }
]).toArray();

// P2. Dziwne wartości userId (muszą być string albo brak/null)
db.players.countDocuments({ userId: "" });                                            // pusty string -> normalizować do null
db.players.countDocuments({ userId: { $exists: true, $ne: null, $not: { $type: "string" } } }); // np. ObjectId -> oczekiwane 0

// P3. Brakujący / niespójny aliasNormalized
db.players.countDocuments({ $or: [{ aliasNormalized: { $exists: false } }, { aliasNormalized: null }, { aliasNormalized: "" }] });
db.players.find({ alias: { $exists: true } }, { alias: 1, aliasNormalized: 1 })
  .toArray().filter(p => (p.alias || "").trim().toLowerCase() !== p.aliasNormalized);

// P4. Duplikaty aliasu wśród podpiętych (zablokowałyby partial unique) – oczekiwane 0 (stary indeks globalny)
db.players.aggregate([
  { $match: { userId: { $type: "string", $ne: "" } } },
  { $group: { _id: "$aliasNormalized", n: { $sum: 1 }, ids: { $push: "$_id" } } },
  { $match: { n: { $gt: 1 } } }
]).toArray();

// P5. Goście (userId null/brak) – rozkład createdBy
db.players.aggregate([
  { $match: { $or: [{ userId: null }, { userId: { $exists: false } }, { userId: "" }] } },
  { $group: { _id: "$createdBy", n: { $sum: 1 } } }, { $sort: { n: -1 } }
]).toArray();

// P6. createdBy gości, które NIE wskazują istniejącego usera (kandydaci do fallbacku na ownera ligi)
const validUser = id => { try { return !!db.users.findOne({ _id: ObjectId(id) }, { _id: 1 }); } catch (e) { return false; } };
db.players.find({ $or: [{ userId: null }, { userId: { $exists: false } }] }, { alias: 1, createdBy: 1 })
  .toArray().filter(p => !p.createdBy || !validUser(p.createdBy));

// P7. Goście bez żadnego meczu i bez ważnego createdBy (nie da się wyznaczyć ownera ligi) – raport końcowy
// (po P6: dla każdego sprawdzić db.matches.findOne({$or:[{"homeSide.players.playerId":id},{"awaySide.players.playerId":id}]}, {leagueId:1}))

// P8. Niespójność AppUser.name vs Player.alias (informacyjnie; NIE naprawiamy automatycznie)
db.players.find({ userId: { $type: "string", $ne: "" } }, { alias: 1, aliasNormalized: 1, userId: 1 }).toArray().forEach(p => {
  let u = null; try { u = db.users.findOne({ _id: ObjectId(p.userId) }, { name: 1 }); } catch (e) {}
  if (!u) print("ORPHAN userId", p.userId, p.alias);
  else if ((u.name || "").trim().toLowerCase() !== p.aliasNormalized) print("MISMATCH", u.name, "|", p.alias);
});
db.users.countDocuments({ $expr: { $gt: [{ $strLenCP: "$name" }, 40] } });   // nazwy dłuższe niż limit aliasu (40)
db.users.aggregate([{ $group: { _id: { $toLower: "$name" }, n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }]).toArray(); // kolizje case-insensitive

// P9. Ligi bez sportType (informacyjnie – NIE backfillujemy, getter zwraca EA_FC)
db.leagues.countDocuments({ sportType: { $exists: false } });

// P10. Mecze wskazujące nieistniejących graczy (przed remapem w Etapie 3 muszą być zrozumiane)
const ids = new Set(db.players.distinct("_id").map(String));
db.matches.distinct("homeSide.players.playerId").concat(db.matches.distinct("awaySide.players.playerId")).filter(id => id && !ids.has(String(id)));
```

### 2.2 Idempotentna migracja (klasa `~\migration\PlayerUserMigrationService` + uruchamiacz `~\config\PlayerUserMigrationRunner`)

Wykonywana w tej kolejności, każdy krok ma filtr „jeszcze nie zrobione” i w trybie dry-run tylko liczy/loguje:

| Krok | Działanie | Filtr idempotencji |
|---|---|---|
| K0 | Normalizacja: `userId == ""` → `unset`; `aliasNormalized` brak/null → `Player.normalizeAlias(alias)` | tylko wadliwe dokumenty |
| K1 | **Demotacja nadmiarowych profili 1:N.** Dla każdego `userId` z >1 graczem wybierz głównego: (1) najwięcej meczów (`countByPlayerInvolvement`), (2) `aliasNormalized == normalize(user.name)`, (3) najstarszy `createdAt`, (4) najmniejsze `id`. Pozostałych: `previousUserId = userId`, `userId = null`, `managedByUserId = userId` (były właściciel), `claimedAt` bez zmian. **Mecze i ELO nietknięte.** Limit 10 nie obowiązuje wstecz. | grupa `userId` z `n > 1` (po wykonaniu = 0) |
| K2 | **Backfill `managedByUserId` dla gości** (`userId == null && managedByUserId == null`): (a) `createdBy` jeśli `ObjectId.isValid` **i** `userRepository.existsById`; (b) ownerId ligi z największą liczbą meczów gracza (`MatchRepository` → `League.ownerId`, istniejąca); (c) w ostateczności `null` + wpis w raporcie (`log.warn` z listą ID) – takim gościem zarządza owner ligi i ADMIN (fallback w `canManageUnlinkedGuest`). | `managedByUserId == null` |
| K3 | Weryfikacja duplikatów aliasu wśród `userId != null` (P4). Jeśli >0 → **przerwij** krok indeksów, zaloguj ERROR (aplikacja startuje normalnie, indeksy zostają stare). | – |
| K4 | **Wymiana indeksów (patrz 2.3).** | sprawdzenie po nazwie i opcjach |
| K5 | Zapis znacznika w kolekcji `migrations` (`_id: "player-user-v1"`, `status`, liczniki, `finishedAt`). Znacznik jest informacyjny – kroki i tak są idempotentne. | upsert |

`League.sportType`: **bez backfillu** (null ⇒ `EA_FC` w getterze) – zero ryzyka i zero zapisów.

### 2.3 Kolejność wymiany indeksów (create-before-drop, bez okna bez ochrony)

1. Deploy Etapu 1 w trybie dry-run → przegląd logów → drugi start z `dry-run=false`.
2. K1 (demotacja) → kontrola P1 = pusty wynik.
3. **Utworzenie nowych indeksów pod NOWYMI nazwami** (unikamy konfliktu nazw ze starym):
   - `player_alias_user_unique_idx`: `{aliasNormalized: 1}`, `unique: true`, `partialFilterExpression: { userId: { $type: "string" } }`
   - `player_user_unique_idx`: `{userId: 1}`, `unique: true`, `partialFilterExpression: { userId: { $type: "string" } }`
   - (`$type`/`$exists` są wspierane w partial; `$ne: null` – nie, dlatego `$type`.) Spring: `new Index().named(...).on(...).unique().partial(PartialIndexFilter.of(Criteria.where("userId").type(2)))`.
   - Dodatkowo (zwykłe): `player_managed_by_idx` `{managedByUserId: 1, userId: 1}` pod `countByManagedByUserIdAndUserIdIsNull`.
4. Dopiero po potwierdzeniu istnienia (`getIndexes`) → `dropIndex("player_alias_normalized_idx")` (stary globalny unikalny) oraz `dropIndex("userId_1")` (stary sparse).
5. Usunięcie `@Indexed(sparse = true)` z `Player.userId` (M5), by dev nie próbował odtworzyć `userId_1`.
6. Wyłączony `migratePlayersToFreeAgents()` (dedupe) – **zmiana w tym samym wydaniu**, ale dedupe przestaje być uruchamiany **przed** utworzeniem nowych indeksów.
7. `ensurePartialUniqueIndex` nie może uznać indeksu za istniejący po samych polach; loguje `ERROR` przy niezgodnych opcjach.

### 2.4 Rollback

- **Kod:** powrót do poprzedniego obrazu jest bezpieczny dla danych (nowe pola są ignorowane przez stary kod). **Uwaga:** stary `migratePlayersToFreeAgents()` zdeduplikowałby aliasy gości z sufiksami przy starcie → przed rollbackiem kodu odtworzyć stary indeks (pkt niżej) i sprawdzić P4 dla wszystkich graczy; jeśli są duplikaty gości – rollback kodu tylko z wyłączonym dedupe (hotfix) albo ręcznie.
- **Indeksy:** `db.players.dropIndex("player_alias_user_unique_idx"); db.players.dropIndex("player_user_unique_idx");` → odtworzenie `db.players.createIndex({aliasNormalized:1},{name:"player_alias_normalized_idx",unique:true})` (tylko gdy brak duplikatów globalnie, inaczej nieunikalny) i `db.players.createIndex({userId:1},{sparse:true})`.
- **Dane (K1):** odwracalne – `previousUserId` zawiera dawny `userId`: `db.players.updateMany({previousUserId:{$ne:null}, userId:null}, [{$set:{userId:"$previousUserId"}}])` (wymaga uprzedniego usunięcia unikalnego `player_user_unique_idx`).
- **Dane (K2):** pole addytywne; można wyzerować `managedByUserId` zachowując mecze.
- **Backup** z 2.0 jako ostateczność.

### 2.5 Weryfikacja po deployu (`verify-player-user.js`)

`db.players.getIndexes()` zawiera dwa nowe unikalne partial (z `partialFilterExpression`) i **nie zawiera** `player_alias_normalized_idx`/`userId_1`; P1 = pusty; liczba gości bez `managedByUserId` = raport K2; `db.matches.countDocuments()` i `db.player_rating_history.countDocuments()` identyczne jak przed (zero utraty).

---

## 3. Podział na 5 niezależnych etapów

Każdy etap kończy się działającą, wdrożoną aplikacją zgodną ze starym frontem (nowe pola/endpointy opcjonalne).

| Etap | Zakres | Wymaga |
|---|---|---|
| 1 | Model, migracja danych & indeksy (+ 1:1 w backendzie, bezpieczne repozytoria) | pre-flight z 2.1 |
| 2 | Goście, limity, transfer opieki, sportType w walidacji meczu | Etap 1 |
| 3 | `PlayerClaimRequest`, drzewo scalania, cofanie | Etap 2 |
| 4 | Unifikacja `alias`/`leagueAlias`, wygaszenie starego onboardingu | Etap 3 |
| 5 | Frontend | Etapy 1–4 |

---

## 4. Checklisty

### ETAP 1 – Model, migracja danych & indeksy

**Cel:** nowe pola, bezpieczne repozytoria, migracja K0–K5, wymiana indeksów, 1:1 wymuszone w API. Zero zmian widocznych dla użytkownika poza zablokowaniem 2. profilu.

**Pliki do utworzenia**
- [x] `~\model\SportType.java` – enum `EA_FC(4)`, `NBA`, `SQUASH`, `FOOTBALL` z `getMaxPlayersPerSide()` (domyślnie 4, bez zmiany obecnego zachowania) i `static SportType DEFAULT = EA_FC`.
- [x] `~\migration\PlayerUserMigrationService.java` – logika K0–K3 (czysta, testowalna na repozytoriach + `MongoTemplate`), tryb dry-run, raport.
- [x] `~\config\PlayerUserMigrationRunner.java` – `CommandLineRunner` `@Order(2)` (po `MongoIndexInitializer` `@Order(1)`), warunkowy `@ConditionalOnProperty("app.migration.player-user.enabled")`; K4 (indeksy) + K5.
- [x] `backend\scripts\mongo\preflight-player-user.js` (zapytania P0–P10 z 2.1), `backend\scripts\mongo\verify-player-user.js` (2.5).
- [x] Testy: `backend\src\test\java\pl\backend\spodek\migration\PlayerUserMigrationServiceTest.java`, `...\model\LeagueSportTypeTest.java`, `...\service\PlayerSelfServiceTest.java`.

**Pliki do edycji**
- [x] `~\model\Player.java` – pola `managedByUserId`, `previousUserId`, `previousManagedByUserId`, `claimedAt` (`LocalDateTime`); usunąć `@Indexed(sparse = true)` z `userId`; wszystkie null-safe.
- [x] `~\model\League.java` – `sportType` (String/enum), `getEffectiveSportType()` (null/nieznany ⇒ `EA_FC`). Kontrola `@Builder` i `RestEntityMapper` (`LeagueUpsertRequest`/`LeagueResponse` w `~\dto\RestDtos.java`: opcjonalne `sportType`, w odpowiedzi także `maxPlayersPerSide`).
- [x] `~\repository\PlayerRepository.java` – `findByAliasNormalized`/`findByAliasIgnoreCase` → `List<Player>`; dodać `Optional<Player> findFirstByUserId`, `long countByManagedByUserIdAndUserIdIsNull(String)`, `List<Player> findByManagedByUserIdAndUserIdIsNull(String)`, `List<Player> findByUserIdIsNull()`, `List<Player> findByAliasNormalizedAndUserIdIsNotNull(String)`, `List<Player> findByAliasNormalizedAndManagedByUserId(String,String)`.
- [x] `~\service\AdminService.java` (`assertAliasUniqueGlobally` l. 195–206) i `~\migration\MigrationService.java` (l. 329–330) – dostosować do `List` (zachowanie bez zmian: nadal blokuje duplikaty do czasu zamiany indeksu; w imporcie wybór pierwszego, preferując `userId == null`).
- [x] `~\config\MongoIndexInitializer.java` – usunąć wywołanie `migratePlayersToFreeAgents()` z `migratePlayerIndexes()` i **nie** tworzyć już globalnego unikalnego indeksu; dodać `ensurePartialUniqueIndex(...)` (porównanie nazwy i opcji, `log.error` przy niezgodności); stary kod `ensureIndex` bez zmian dla pozostałych kolekcji.
- [x] `~\service\PlayerSelfService.java` – 1:1 dla wszystkich planów: `createMyPlayer` → `IllegalStateException` (409) jeśli user ma już gracza; `FREE_MAX_OWN_PLAYERS` stosować do wszystkich; `getMyPlayersOverview` zwraca `maxAllowed = 1`, `unlimited = false`, `canCreateMore = players.isEmpty()` (kształt DTO bez zmian).
- [x] `~\service\SupportService.java` `linkUserToPlayer` (l. 186–239) – odmowa, jeśli user ma już gracza (spójnie z unikalnym indeksem).
- [x] `~\config\GlobalExceptionHandler.java` – `@ExceptionHandler(DuplicateKeyException.class)` → 409 „Taki alias/profil już istnieje”.
- [x] `backend\src\main\resources\application.yaml` – flagi `app.migration.player-user.enabled=${PLAYER_USER_MIGRATION_ENABLED:false}`, `...dry-run=${PLAYER_USER_MIGRATION_DRY_RUN:true}`.

**Testy jednostkowe (`.\mvnw.cmd test`)**
- [x] `PlayerUserMigrationServiceTest`: user z 2 graczami → wybrany główny wg kolejności kryteriów (mecze > alias==name > createdAt > id), drugi trafia do `userId=null`, `previousUserId`, `managedByUserId=userId`.
- [x] `...Test`: drugi przebieg migracji nic nie zmienia (idempotencja) i dry-run nie wywołuje `save`.
- [x] `...Test`: backfill `managedByUserId` – (a) `createdBy` = istniejący user, (b) `createdBy="SYSTEM_MIGRATION"`/`"system"`/`null`/nie-ObjectId → owner ligi z największą liczbą meczów, (c) brak meczów → `null` bez wyjątku.
- [x] `...Test`: `userId == ""` znormalizowane; brakujący `aliasNormalized` uzupełniony.
- [x] `...Test`: duplikaty aliasu wśród `userId != null` → krok indeksów przerwany (brak wyjątku).
- [x] `LeagueSportTypeTest`: `sportType == null` / nieznany ⇒ `EA_FC`; `getMaxPlayersPerSide()` = 4.
- [x] `PlayerSelfServiceTest`: drugi `createMyPlayer` (FREE i PRO) → `IllegalStateException`; overview `canCreateMore=false` po utworzeniu.
- [x] Aktualizacja `MatchServiceTest` (mock `findByUserId` l. 124 działa dalej – kontrola kompilacji po zmianie repo).

**Definition of Done**
- [ ] `.\mvnw.cmd test` zielone (✅ zrobione); aplikacja startuje na kopii prod (`mongorestore` do `spodek_dev`) z flagą `enabled=false` (zachowanie 1:1 z dzisiejszym) i `enabled=true, dry-run=true` (tylko raport).
- [ ] Po `dry-run=false`: P1 puste, `getIndexes` zawiera oba partial unique, brak `player_alias_normalized_idx` i `userId_1`; liczby dokumentów `matches` i `player_rating_history` bez zmian.
- [ ] Zalogowany istniejący user widzi swój profil i ligi (`/api/players/me`, `/api/leagues`) bez błędów; stary frontend działa.

---

### ETAP 2 – Goście, limity i transfer opieki

**Pliki do utworzenia**
- [x] `~\service\PlayerLinkService.java` – wspólna logika `linkToUser(player, userId, via)` i `unlinkToGuest(player, newManagerId)`: ustawia `previousUserId`, `previousManagedByUserId`, `managedByUserId`, `claimedAt`, czyści cache (`playersCache`, `userDetailsCache`, `playerProfileStats`). Używana też w Etapie 3.
- [x] `~\service\GuestManagementService.java` – `countManaged`, `assertCanManageMore(user)` (limit `FREE_MAX_MANAGED_GUESTS = 10`; PRO/ADMIN bez limitu – użyć `LeagueAccessService.isProOrAdmin`), `transferManagement(playerId, toUserId)`, `listManaged()`.
- [x] `~\dto\GuestDtos.java` – rekordy `ManagedGuestResponse`, `TransferManagementRequest` (`@NotBlank toUserId`), `ReassignManagerRequest`.
- [x] Testy: `backend\src\test\java\pl\backend\spodek\service\GuestManagementServiceTest.java`, `...\service\AdminServiceGuestTest.java`.

**Pliki do edycji**
- [x] `~\model\AppNotification.java` – stała `TYPE_PLAYER_TRANSFER = "PLAYER_TRANSFER"`.
- [x] `~\service\AdminService.java` – `savePlayer`: nowy gość → `managedByUserId = currentUser.getId()`, `createdBy` nie nadpisywać; limit 10 (409 z czytelnym komunikatem); `assertAliasUniqueGlobally` → `assertAliasUnique(candidate)`: dla `userId != null` unikalność globalna wśród podpiętych, dla gościa unikalność tylko w obrębie jednego `managedByUserId`; `canManageUnlinkedGuest` → `managedByUserId == user` **albo** (`managedByUserId == null` ∧ (legacy `createdBy == user` ∨ owner ligi)) **albo** ADMIN; `deletePlayer` bez zmian (blokada przy meczach).
- [x] `~\web\PlayerController.java` – `GET /api/players/managed`, `POST /api/players/{id}/transfer-management` (cel: znajomy `Friendship.STATUS_ACCEPTED`, limit celu sprawdzany; powiadomienie przez `NotificationService.createAndPush`).
- [x] `~\web\AdminUserController.java` – `POST /api/admin/players/{id}/reassign-manager` (osierocone `managedByUserId == null`), `GET /api/admin/players/orphans`.
- [x] `~\service\SupportService.java` – `linkUserToPlayer` i `unlinkPlayer` przez `PlayerLinkService` (zapis `previousUserId`, `managedByUserId` = wskazany przez admina lub fallback owner ligi; `claimedAt`).
- [x] `~\service\AccountService.java` – `deleteMyAccount`: gości z `managedByUserId == currentUser` przekazać ownerowi ligi (fallback `null` + log), własnego `Player` odpiąć przez `PlayerLinkService.unlinkToGuest` (zachowanie „profil zostaje jako gość”, mecze/ELO bez zmian); `getDeletePreview` uwzględnia liczbę zarządzanych gości.
- [x] `~\service\MatchService.java` – usunąć `validateUserUniquenessInLeague` (l. 354–409; wywołania l. 51, 269), dodać walidację „ten sam `playerId` po obu stronach/dwa razy”; `sanitizeSide(side, maxPlayersPerSide)` z `league.getEffectiveSportType().getMaxPlayersPerSide()` (komunikat parametryzowany, domyślnie nadal 4).
- [x] `~\repository\FriendshipRepository.java` – ewentualnie metoda `existsAcceptedBetween(a, b)` (po `pairKey`) – sprawdzić istniejące metody przed dodaniem.

**Testy jednostkowe**
- [x] `GuestManagementServiceTest`: FREE z 9 gośćmi tworzy 10., z 10 → 409; PRO/ADMIN bez limitu; claim (`userId` ustawiony) zwalnia slot (`countByManagedByUserIdAndUserIdIsNull` maleje).
- [x] `GuestManagementServiceTest`: transfer – tylko aktualny opiekun lub ADMIN; cel musi być znajomym; limit celu FREE; wysyła `PLAYER_TRANSFER`; `createdBy` niezmieniony; transfer gracza z `userId != null` → odmowa.
- [x] `AdminServiceGuestTest`: legacy gość `managedByUserId == null` zarządzany przez ownera ligi i admina (nie przez obcego); duplikat aliasu gościa u różnych opiekunów dozwolony, u tego samego – zablokowany; alias podpiętego gracza globalnie unikalny.
- [x] `MatchServiceTest` (aktualizacja): `sanitizeSide` respektuje `maxPlayersPerSide`; liga z `sportType == null` → max 4; ten sam gracz po obu stronach → `IllegalArgumentException`; brak już wymogu „jeden user w lidze”.
- [x] Test `AccountService.deleteMyAccount` (nowy `AccountServiceDeleteTest`): goście przekazani, profil odpięty z `previousUserId`.

**Definition of Done**
- [x] `.\mvnw.cmd test` zielone.
- [ ] Na kopii prod: wszyscy dotychczasowi goście zarządzani przez właściwego usera/ownera; admin widzi listę osieroconych (jeśli są); stary frontend tworzy gości jak dotąd.
- [ ] Limit 10 działa tylko dla nowych gości; istniejący (>10) nie są usuwani.

---

### ETAP 3 – `PlayerClaimRequest`, drzewo scalania, cofanie

**Pliki do utworzenia**
- [x] `~\model\PlayerClaimRequest.java` (`@Document("player_claim_requests")`, `extends BaseDocument`): `playerId` (Player_A), `playerBId` (nullable), `direction` (`PUSH`/`PULL`), `managerUserId`, `claimantUserId`, `status` (`PENDING`, `ACCEPTED`, `REJECTED`, `CANCELLED`, `EXPIRED`, `MERGING`, `BLOCKED`), `resolution` (`LINKED`, `B_DELETED_EMPTY`, `MERGED_DISJOINT`, `MERGED_RECALC`, `SWAPPED`), `chosenAlias`, `expiresAt` (+7 dni), `resolvedAt`.
- [x] `~\repository\PlayerClaimRequestRepository.java` – `findByClaimantUserIdAndStatus`, `findByManagerUserIdAndStatus`, `findByPlayerIdAndClaimantUserIdAndStatus`, `findByPlayerIdAndStatus`.
- [x] `~\service\PlayerClaimService.java` – `requestPush(playerId, friendUserId)` (manager→znajomy; wymaga `Friendship.ACCEPTED` i `managedByUserId == me`), `requestPull(playerId)` (znajomy→manager; wymaga znajomości z `managedByUserId`; gość musi mieć opiekuna), `accept(requestId, chosenAlias)`, `reject`, `cancel`, `list` (leniwe wygaszanie: `expiresAt < now` ⇒ `EXPIRED` przy odczycie; opcjonalnie `@Scheduled` – `@EnableScheduling` już jest w `BackendApplication`), `undo(playerId)` (okno 7 dni).
- [x] `~\service\PlayerMergeService.java` – drzewo decyzyjne (niżej), remap przez `MongoTemplate` (`filterArray`), dedykowane wyjątki.
- [x] `~\web\PlayerClaimController.java` (`/api/player-claims`): `GET`, `POST /push`, `POST /pull`, `POST /{id}/accept`, `POST /{id}/reject`, `POST /{id}/cancel`, `POST /undo/{playerId}`; rekordy z `jakarta.validation` w `~\dto\ClaimDtos.java`.
- [x] Indeksy w `MongoIndexInitializer` (prod ma `auto-index-creation: false`): `pcr_claimant_status_idx {claimantUserId,status}`, `pcr_manager_status_idx {managerUserId,status}`, `pcr_pending_unique_idx {playerId,claimantUserId}` unikalny z partial `{status:"PENDING"}`.
- [x] Testy: `...\service\PlayerMergeServiceTest.java`, `...\service\PlayerClaimServiceTest.java` (+ `SupportServiceUnlinkTest`).

**Drzewo decyzyjne `PlayerMergeService.resolve(A, userId)`** (B = `findFirstByUserId(userId)`); kolejność kroków zawsze: remap → (recalc) → delete A, każdy idempotentny i wznawialny po statusie `MERGING`:
1. brak B → `PlayerLinkService.linkToUser(A)` (zapis `previousManagedByUserId`, `managedByUserId=null`, `claimedAt`).
2. B ma 0 meczów (`MatchRepository.countByPlayerInvolvement`) → przenieś `imageUrl`/alias A→B tylko tam, gdzie B puste; usuń B; link A (alias patrz Etap 4 – kolizja ⇒ `chosenAlias`).
3. B ≥1 meczów, zbiory lig rozłączne (`mongoTemplate.findDistinct(query,"leagueId",Match.class,String.class)`) → remap `playerId` A→B w `matches` (home/away), `player_rating_history`, `matchweeks.presentPlayerIds`, `support_threads.linkedPlayerId`, `league_player_aliases` – **bez** przeliczania ELO; usuń A.
4. Wspólna liga, brak wspólnego meczu → remap jak wyżej + `RatingHistoryService.recalculateHistoryFromMatch(leagueId, minCreatedAt)` per wspólna liga (`minCreatedAt` = najwcześniejszy `Match.createdAt` z meczów A i B w tej lidze); usuń A.
5. Wspólna liga i ≥1 wspólny mecz (A i B w tym samym `Match`) → `status=BLOCKED`, brak scalania; użytkownik wybiera: **zamiana profilu** (B → gość `managedByUserId = userId`, `previousUserId`; A → link) lub odrzucenie.
- Po każdej gałęzi: eviction `playersCache`, `playerProfileStats`, `stats`, `userDetailsCache`; powiadomienia dla managera.

**Pliki do edycji**
- [x] `~\model\AppNotification.java` – `TYPE_PLAYER_CLAIM_REQUEST`, `TYPE_PLAYER_CLAIM_ACCEPTED`, `TYPE_PLAYER_CLAIM_REJECTED`, `TYPE_PLAYER_CLAIM_UNDONE`.
- [x] `~\config\MongoIndexInitializer.java` – indeksy powyżej.
- [x] `~\repository\MatchRepository.java` – metoda pomocnicza „wspólne mecze A i B” (jeśli nie da się wyrazić istniejącymi `findByPlayerInvolvement`). *Nie dodano – wspólne mecze liczone w pamięci z `findByPlayerInvolvement`.*
- [x] `~\service\SupportService.java` `unlinkPlayer` / `AdminUserController` `DELETE /api/admin/users/unlink-player/{playerId}` – pozostaje ścieżką ADMIN po 7 dniach; dodać kontrolę, że zwykły użytkownik (były opiekun) może cofać **tylko** w oknie 7 dni (`claimedAt` + `previousManagedByUserId`).
- [x] `~\config\SecurityConfig.java` – bez zmian (`/api/player-claims/**` pokryte `anyRequest().authenticated()`); sprawdzić.

**Testy jednostkowe**
- [x] `PlayerMergeServiceTest`: 5 gałęzi drzewa (brak B; B bez meczów; B z meczami + rozłączne ligi – brak wywołania `recalculateHistoryFromMatch`; wspólna liga bez wspólnego meczu – wywołanie z poprawnym `minCreatedAt`; wspólny mecz – `BLOCKED` i brak zapisów); zamiana profilu; idempotencja (ponowny przebieg po „przerwaniu” w `MERGING`).
- [x] `PlayerMergeServiceTest`: po remapie suma meczów A+B = meczów B; brak rekordów z `playerId == A`; `PlayerRatingHistory` rozłączne ligi nietknięte.
- [x] `PlayerClaimServiceTest`: PUSH/PULL wymagają `Friendship.ACCEPTED`; tylko `managedByUserId` może wysłać PUSH; wygaśnięcie po 7 dniach; duplikat PENDING odrzucony; `accept` zwalnia slot opiekuna.
- [x] `PlayerClaimServiceTest`: `undo` – dozwolone tylko dla `previousManagedByUserId` ≤ 7 dni (przywraca `userId=null`, `managedByUserId`), po 7 dniach 403 (tylko ADMIN); `previousUserId`/`claimedAt` zapisane.

**Definition of Done**
- [x] `.\mvnw.cmd test` zielone.
- [ ] Na kopii prod: scenariusze ręczne dla każdej gałęzi drzewa; po scaleniu `db.matches.countDocuments()` i `db.player_rating_history.countDocuments()` zgodne z oczekiwaniem (brak utraty), ELO w ligach rozłącznych identyczne przed/po.
- [ ] Indeksy `pcr_*` obecne w `getIndexes()` na prod.

---

### ETAP 4 – Unifikacja `alias`/`leagueAlias` i wygaszenie starego onboardingu

**Pliki do utworzenia**
- [x] `~\model\LeaguePlayerAlias.java` (`@Document("league_player_aliases")`, `leagueId`, `playerId`, `leagueAlias`; wzór `LeagueTeamAlias`; indeks programowo w `MongoIndexInitializer`: `league_player_alias_idx {leagueId,playerId}` unikalny). Rekord tworzony **leniwie** tylko gdy alias ustawiony.
- [x] `~\repository\LeaguePlayerAliasRepository.java`.
- [x] `~\service\LeaguePlayerAliasService.java` – `getAliases(leagueId)` (`@Cacheable("leaguePlayerAliases")` + eviction), `setAlias(leagueId, playerId, alias)` (uprawnienia: sam gracz lub `canManageLeague`), `preserveGuestAlias(player, oldAlias)` (zapis `leagueAlias = stary alias` we **wszystkich** ligach z meczami gracza – użyte przy kolizji aliasu na claim), `applyTo(leagueId, Map<String,Player>)` → **kopie** `Player` z podmienionym aliasem (nie mutować obiektów z `playersCache`).
- [x] `~\service\AliasPolicyService.java` – `isGlobalAliasFree(alias, exceptUserId)` (brak innego `Player` z `userId != null` i aliasem po normalizacji **oraz** brak innego `AppUser.name` po `equalsIgnoreCase`), `changeGlobalAlias(user, player, alias)` – walidacja (≤ 40 znaków, `@NotBlank`), zapis `Player.alias` + `aliasNormalized` + `AppUser.name` w jednym miejscu, eviction cache; przy kolizji `IllegalStateException` z kodem `ALIAS_TAKEN`.
- [x] Testy: `...\service\AliasPolicyServiceTest.java`, `...\service\LeaguePlayerAliasServiceTest.java`, `...\service\AuthServiceOnboardingTest.java`.

**Pliki do edycji**
- [x] `~\config\CacheConfig.java` – `buildCache("leaguePlayerAliases", 30, TimeUnit.MINUTES, 500)`.
- [x] `~\config\MongoIndexInitializer.java` – indeks `league_player_alias_idx`.
- [x] `~\service\AdminService.java` – `getPlayersMapForLeague(leagueId)` (kopie z `leagueAlias`); podmienić wywołania w `StatsService`, `SeasonService`, `LeagueService.getLeaguePlayers`, `MatchmakingService`, `MatchService`, `MatchMapper` (przez przekazaną mapę) tam, gdzie znane jest `leagueId`; `FunFactInput.getPlayersMap()` zasilany już mapą ligową. Globalny `getPlayersMap()` (bez ligi) zostaje.
- [x] `~\service\AccountService.java` `updateProfile` i `~\service\PlayerSelfService.java` `updateMyPlayer` – jedna ścieżka przez `AliasPolicyService.changeGlobalAlias` (sync `AppUser.name` ↔ `Player.alias`, bez `DuplicateKeyException`; legacy rozbieżności tolerowane do pierwszej edycji).
- [x] `~\service\PlayerClaimService.accept` / `PlayerMergeService` – kolizja aliasu przy claimie: jeśli alias gościa zajęty globalnie → wymagane `chosenAlias` (kod `ALIAS_TAKEN`), `preserveGuestAlias` zapisuje stary alias jako `leagueAlias` w dotychczasowych ligach; brak kolizji → alias gościa zostaje, `AppUser.name` synchronizowany.
- [x] `~\service\AuthService.java` – `completeOnboarding`: nie tworzyć już `TYPE_LINK_PLAYER` dla `playedBefore`; po rejestracji/onboardingu utworzyć `Player` (alias = `user.name` przycięty do 40, sufiks przy kolizji wg `AliasPolicyService`) **lub** zostawić tworzenie przez `POST /api/players/me`; `resolveUniqueName` zwraca nazwy zgodne z limitem 40. Stare żądania z `playedBefore`/`requestedPlayerAlias` nadal akceptowane (pola `@Deprecated` w `~\dto\OnboardingRequest`), ale ignorowane (zgodność ze starym frontem w cache).
- [x] `~\service\SupportService.java` `linkPlayerAndResolve` i `AdminUserController` `/support/threads/{id}/link-resolve` – **zostają** do obsługi istniejących wątków `TYPE_LINK_PLAYER` (usunąć w osobnym sprzątaniu).
- [x] `~\security\LeagueAccessService.java` `resolveDisplayAlias` – uproszczenie do 1:1 + `leagueAlias`.
- [x] `~\service\FriendService.java` `searchCandidates` – zamiast `playerRepository.findAll()` użyć `findByUserIdIsNotNull`/zapytania po aliasie.
- [x] `~\web\LeagueController.java` – `PUT /api/leagues/{leagueId}/players/{playerId}/alias` (rekord z `@Size(max=40)`), `DELETE` (powrót do globalnego aliasu).

**Testy jednostkowe**
- [x] `AliasPolicyServiceTest`: zajęty alias wśród `userId != null` → `ALIAS_TAKEN`; alias gościa o tym samym brzmieniu nie blokuje; kolizja z cudzym `AppUser.name` (case-insensitive) → `ALIAS_TAKEN`; zmiana aliasu aktualizuje `Player.alias`, `aliasNormalized` i `AppUser.name`; legacy user z nazwą 55 znaków loguje się i widzi profil bez błędu (sync dopiero przy edycji, z limitem 40).
- [x] `LeaguePlayerAliasServiceTest`: `leagueAlias ?? player.alias`; `applyTo` nie mutuje oryginałów mapy z cache; `preserveGuestAlias` zapisuje alias we wszystkich ligach gracza; brak rekordu ⇒ globalny alias.
- [x] `AuthServiceOnboardingTest`: `playedBefore=true` nie tworzy wątku; stare pola ignorowane bez błędu; `resolveUniqueName` ≤ 40 znaków.
- [ ] Rozszerzenie `StatsServiceTest`/`SeasonServiceTableTest`: tabela/statystyki ligi pokazują `leagueAlias`, a inna liga – globalny alias.

**Definition of Done**
- [x] `.\mvnw.cmd test` zielone.
- [x] Istniejący użytkownicy z rozbieżnym `name`/`alias` logują się i widzą profil; edycja nazwy nie rzuca `DuplicateKeyException` (409 z komunikatem).
- [x] Nowy użytkownik nie przechodzi ścieżki „wątek do admina”; stare otwarte wątki nadal rozwiązywalne.
- [x] Scenariusz „Tomek”: claim z zajętym aliasem → nowy globalny alias, w starej lidze nadal „Tomek” (`leagueAlias`).

---

### ETAP 5 – Frontend

**Pliki do utworzenia**
- [x] `FE\core\services\player-claim.service.ts` – serwis HTTP (`inject(HttpClient)`, sygnały: `incoming`, `outgoing`, `managedGuests`), endpointy z Etapów 2–4.
- [ ] `FE\core\models\player-claim.model.ts` – `PlayerClaimRequest`, `ManagedGuest`, `ClaimResolution`.
- [ ] `FE\shared\components\claim-dialog\claim-dialog.component.ts` (standalone, `@if/@for`) – wybór znajomego (PUSH), wybór nowego aliasu przy `ALIAS_TAKEN`, informacja o blokadzie wspólnego meczu (zamiana profilu/odrzucenie).

**Pliki do edycji**
- [ ] `FE\core\models\player.model.ts` – `Player`: `managedByUserId?`, `leagueAlias?`, `claimedAt?`; `League` w `FE\core\models\league.model.ts`: `sportType?`, `maxPlayersPerSide?`.
- [ ] `FE\core\services\admin.service.ts` – zachować `getMyPlayers`/`createMyPlayer`/`updateMyPlayer` (kształt jak dziś), usunąć użycie `unlimited`/wielu graczy.
- [ ] `FE\features\auth\profile\profile.component.ts` – jeden „Mój profil gracza” (bez listy i `canCreateMore`), sekcje: *Zaproszenia do przejęcia* (accept/reject z `chosenAlias`), *Moi goście* (`managedGuests`, licznik `x/10` dla FREE, „Przekaż opiekę”, „Wyślij zaproszenie”), *Cofnij przypisanie* (7 dni).
- [x] `FE\features\auth\welcome\welcome.component.ts` + `FE\core\services\auth.service.ts` (`OnboardingPayload`, `completeOnboarding`) – uproszczony onboarding (potwierdź nazwę profilu = alias), bez `playedBefore`/`requestedPlayerAlias`.
- [x] `FE\features\league-seasons\league-seasons.component.html` (l. 183–222) + `.ts` – edycja `leagueAlias` (sam gracz / zarządca ligi), obsługa 409 `ALIAS_TAKEN`, badge „Ksywka w lidze”. (Akcje „Zaproś”/„Przekaż opiekę” – nieobjęte tym punktem.)
- [ ] `FE\features\friends\friends.component.ts` – skrót „przypisz mojego gościa” przy znajomym (PUSH) i prośba PULL.
- [ ] `FE\features\admin\player-modal\player-modal.component.ts` – usunąć `isAliasUnique` dla gości (zostaje walidacja serwera), pokazać limit 10.
- [ ] `FE\features\season\components\season-match-form-modal.component.ts` (l. 454, 463–479, 487) – limit graczy na stronę z `league.maxPlayersPerSide`; usunąć kontrolę „ten sam `userId`”; zostawić kontrolę duplikatu `playerId`.
- [ ] `FE\core\services\notification.service.ts` + `FE\shared\components\header\header.component.ts` (`notifIconName`) – typy `PLAYER_CLAIM_REQUEST`, `PLAYER_CLAIM_ACCEPTED`, `PLAYER_CLAIM_REJECTED`, `PLAYER_CLAIM_UNDONE`, `PLAYER_TRANSFER` (ikony z `spoda-icon`; `link` prowadzi do `/profile`).
- [ ] `FE\features\admin\admin-users\admin-users.component.ts` + `FE\core\services\support.service.ts` – lista osieroconych gości (`/api/admin/players/orphans`), przypisanie opiekuna, odpięcie po 7 dniach.
- [ ] i18n: `FE\core\services\i18n.service.ts` (`i18n.pick('PL','EN')`) dla wszystkich nowych tekstów.

**Testy**
- [ ] Brak specyfikacji `*.spec.ts` w repo – obowiązuje `cd frontend; npm run build` (zero błędów TS/templates) i scenariusze ręczne: (1) legacy user bez gracza; (2) user z jednym graczem; (3) gość z limitem 10; (4) PUSH i PULL z kolizją aliasu; (5) każda gałąź drzewa scalania; (6) blokada wspólnego meczu; (7) cofnięcie w 7 dni i po 7 dniach (tylko admin); (8) liga z `sportType == null`.

**Definition of Done**
- [x] `npm run build` bez błędów; brak odwołań do `unlimited`/`playedBefore` w nowym kodzie.
- [ ] Pełny scenariusz „kanapa → konto → przejęcie profilu” przechodzi na kopii prod z poprawnymi tabelami, ELO i historią meczów.
- [ ] Stare klienty (cache przeglądarki) nadal działają z API (pola opcjonalne, `MyPlayersOverview` bez zmiany kształtu).

---

## 5. Ryzyka i decyzje do potwierdzenia

1. **Demotacja nadmiarowych profili PRO (K1):** zamiast scalania automatycznie robimy z nich gości zarządzanych przez dawnego właściciela (bezpieczne, odwracalne przez `previousUserId`); scalenie z głównym profilem możliwe później przez Etap 3 (self-claim).
2. **Sync `AppUser.name = Player.alias`** (decyzja z transkrypcji pkt 4): przejęcie profilu z wolnym aliasem zmienia `AppUser.name` na alias gościa. Jeśli niepożądane – ograniczyć sync do zmiany aliasu w profilu.
3. **Goście bez ustalonego opiekuna** (K2c) zostają z `managedByUserId = null` – zarządza nimi owner ligi/ADMIN do czasu ręcznego przypisania.
4. **Rollback kodu** po Etapie 1 wymaga ostrożności z uwagi na stary `migratePlayersToFreeAgents()` (patrz 2.4).
5. Poza zakresem: naprawa `notifyLeagueMilestonesIfReached` (S15), usunięcie pola `Player.leagueId` i `Player.name` (zostają dla zgodności).
