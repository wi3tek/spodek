# KONTEKST PROJEKTU: ŚPODA•FC (Micro-SaaS)
Odpowiadaj krótko, technicznie i od razu przechodź do konkretów. Brak tłumaczenia podstaw.

## 0. Złota Zasada: LEKKOŚĆ
Priorytet: szybkość działania i UX. Odrzucamy over-engineering.

## 1. Stack i Zasady Kodowania
**Backend (`backend/` – Java 25, Spring Boot 4.2.0, MongoDB):**
- DTOs jako Java `record`. Mapowanie wyłącznie przez `MapStruct` (`mapper/`).
- Wstrzykiwanie wyłącznie przez konstruktor (`@RequiredArgsConstructor` z Lomboka).
- Walidacja przez `jakarta.validation` (`@Valid`, `@NotBlank`, `@NotNull`), błędy globalnie w `GlobalExceptionHandler`.
- Bezpieczeństwo: bezstanowe JWT (`jjwt` + OAuth2).
- Architektura warstwowa: `web/` -> `service/` (oraz `rating/service/`, `matchmaking/`) -> `repository/`.

**Frontend (`frontend/` – Angular 22.3, TypeScript 6, SCSS):**
- Wyłącznie Standalone Components, `inject()`, nowa składnia Control Flow (`@if`, `@for`, `@switch`).
- Stan lekko w serwisach przez Signals (`signal`, `computed`, `effect`). RxJS tylko tam, gdzie wymagany.
- Style: czysty SCSS bez zewnętrznych frameworków UI.

**Testy (Faza MVP):**
- NIE generuj testów jednostkowych (JUnit/Mockito/Vitest), chyba że wyraźnie o to poproszę.

## 2. Domena Biznesowa (Aktualny model po migracji player-user)
- **Liga & Sezon:** Kontener rozgrywek (`SportType` określa m.in. `maxPlayersPerSide`). Udostępnianie zewnętrzne 8-znakowym kodem (Kiosk Mode).
- **Tożsamość (`User 1:1 Player`):**
  - `User` (`AppUser`): Globalne konto OAuth2, powiązane 1:1 z głównym profilem `Player`.
  - `Guest Player`: Gracz bez konta (`userId = null`), posiada opiekuna (`managedByUserId`, limit 10 gości dla konta FREE).
  - **Claim & Merge (`PlayerClaimService`, `PlayerMergeService`):** Gość może zostać przejęty (PUSH/PULL) i scalony z kontem gracza (przeliczenie historii/ELO; cofnięcie możliwe przez 7 dni tylko dla nieusuniętych profili).
  - **Aliasy:** Globalny alias zmieniany wyłącznie przez `AliasPolicyService` (sync `Player.alias` + `AppUser.name`, ≤40 znaków). Nadpisania per liga w kolekcji `league_player_aliases` (`LeaguePlayerAliasService`).
- **RBAC w ramach Ligi:** `OWNER`, `SCORER`, `PLAYER`.

## 3. Workflow & Handoff
- Podawaj wyłącznie zmienione fragmenty/metody kodu (nie przepisuj całych plików).
- Na wyraźne polecenie dopisz 5–8 linii podsumowania na końcu sekcji `## Ostatnie zmiany` w `CODE_PLAN.md` (bez przepisywania całego pliku).
- **Wersjonowanie i Changelog:** Wersje są rozdzielane wdrożeniami (rozpoznawalnymi po commitach podbijających wersję). Nie aktualizuj changeloga po każdym zwykłym commicie — **po każdym wdrożeniu / podbiciu wersji** dopilnuj aktualizacji wpisu tej wersji w `frontend/src/app/features/changelog/changelog.data.ts` (zmiany między poprzednim a nowym commitem wersji).