# Transkrypcja rozmowy: Analiza koncepcji Player – User

---

## Użytkownik

Przeanalizuj projekt pod kątem koncepcji player - user. OBecny stan zakłada taką sytuację: 

- zalogowany użytkownik może dodawać graczy (gości), któzy siedzą na kanapie.
- Podczas pierwszego logowania uzytkownik dostaje pytanie czy juz kiedyś grał (domyslnie na kanapie). jesli tak, to admin powiąże jego konto gracza z uzytkownikiem
- Uzytkownik moze grać w jednej lidze tylko jednym graczem ale moze tworzyć ich wielu.

Bądź krytyczny. Weź pod uwagę obecne standardy na rynku, dobre praktyki, bezpieczeństwo, poziom skomplikowania, user expirience. Poniżej jeszcze moje wątpliwości

Pytania i wątpliwosci: 
- czy architekrura jeden uzytkownik - wielu graczy ma sens, czy nie lepiej zmienić ją na USER -> JEDEN GRACZ. Ewentualnie same zmianę samych aliasów (nazw) dla gracza w kazdej lidze. I tak moze dany gracz występować tylko jeden raz. Oczywiscie nikt tego nie sprawdzi czy nie utworzę 5 gosci i nimi będę grał ale wtedy historię mam rozbitą i ogolnie to się nie opłaca.
- Wtedy użytkownik moze tworzyć graczy ale to nie będą gracze podpięci do konta (ten mógłby być jeden) ale gracze-gośćie/guests, których właścicielstwo jest na tworzącym
- Czyli nie będzie mozna powiązać user - player z więcej niż jednym


Plany na przyszłość: 
- Za jakiś czas aplikacja powinna obsługiwać turnieje charytatywne, w których nie gramy 2v2 w fifę ale w rzeczywistą piłkę z drużynami o różnym skladzie (6v6, 5v5 8v8 itp). Wtedy też nie kazdy będzie chcuiał się rejestrować ale mozna to obsłużyć wlasnie tym, że zalogowany user moze tworzyć jakichś graczy (np kapitan zespołu zgłasza tam drużynę i kto chce ten się zaloguje). Potem w profilu widać w co grał (fifa/ piłka / squash itp), w jakich ligach występował w ramach danej kategorii.

---

## Asystent

### 1. Diagnoza obecnego stanu w kodzie (rozjazd między kodem a założeniami)

Analiza repozytorium pokazuje, że projekt przeszedł już częściową, niedokończoną ewolucję w stronę globalnego „wolnego strzelca” (`Player.leagueId = null`), ale utknął w **hybrydowym rozkroku**, który generuje tarcie i luki:

1. **Model `User 1:N Player` nadal żyje w kodzie i monetyzacji:**
   * `PlayerSelfService` pozwala użytkownikowi tworzyć własne profile `Player` (`userId = currentUser.id`) — limit `1` w planie `FREE` i **nielimitowane** w planie `PRO`.
   * Jednocześnie `MatchService.validateUserUniquenessInLeague()` pilnuje, by jeden `User` (nawet mając 5 własnych `Playerów`) nie zagrał w tej samej lidze kilkoma awatarami.
2. **Globalna unikalność aliasów (`player_alias_normalized_idx`) koliduje z koncepcją gości i aliasów per liga:**
   * W `MongoIndexInitializer` oraz `AdminService.assertAliasUniqueGlobally()` wymuszasz **globalną unikalność `aliasNormalized` w całym systemie**.
   * Skutek: jeśli w lidze we Wrocławiu ktoś doda gościa „Kuba”, to w innej lidze w Gdańsku nikt nie użyje aliasu „Kuba” — dostanie błąd kolizji i musi wpisywać „Kuba2”. Przy turniejach charytatywnych (dziesiątki zespołów 6v6/8v8) to natychmiast sparaliżuje formularze.
3. **Goście kanapowi nie mają własności (Ownership), lecz luźne `createdBy` + heurystykę meczową:**
   * W `AdminService.savePlayer()` gość ma `userId = null`, a uprawnienia do jego edycji (`canManageUnlinkedGuest`) wyliczasz przez `existing.getCreatedBy()` (z `BaseDocument`) albo sprawdzając, w jakich ligach ten gość zagrał.
   * Co gorsza: wszyscy goście trafiają do jednego globalnego worka (`getPlayersMap()`), więc każdy zalogowany `ROLE_PLAYER` widzi w wyszukiwarce wszystkich gości utworzonych kiedykolwiek w dowolnej lidze przez innych ludzi.
4. **Onboarding z ręcznym zgłoszeniem do Admina (`SupportThread`) to antywzorzec produktowy:**
   * Nowy użytkownik po pierwszym logowaniu przechodzi przez `OnboardingRequest(playedBefore, ...)` i czeka, aż globalny `ROLE_ADMIN` ręcznie powiąże jego konto z graczem (`linkPlayerAndResolve`). W modelu SaaS/multi-tenant globalny administrator nie ma pojęcia, czy „Marek z Discorda” to ten sam „Marek”, którego utworzył organizator ligi w Krakowie. To wąskie gardło administracyjne i luka w bezpieczeństwie (podszycie się / błędne spięcie przez admina).
5. **Brak warstwy dyscypliny / kategorii sportu (`SportType` / `Discipline`):**
   * Obecnie `Match`, `League`, `Season` i `PlayerRatingHistory` nie rozróżniają dyscypliny (EA FC vs piłka nożna 6v6 vs squash). `StatsService.generatePlayerProfileStats()` agreguje `globalStats` po wszystkich meczach gracza jak leci — wrzucenie do jednego worka bramek z FIFY 2v2 i bramek z orlika 6v6 zniszczy wiarygodność profilu.

---

### 2. Ocena krytyczna: `User 1:N Player` vs `User 1:1 Player` (+ Goście)

Twoja intuicja jest **w 100% słuszna**. Model `User 1:N Player` w obecnym kształcie nie daje żadnej realnej wartości biznesowej, a komplikuje autoryzację, zapytania i UX:

| Kryterium | Obecny model (`User 1:N Player`) | Docelowy model (`User 1:1 Player` + `Guest`) |
| :--- | :--- | :--- |
| **Spójność tożsamości** | Rozmyta. Użytkownik ma 3 profile, admin nie wie który spiąć, statystyki życiowe (`GlobalProfileStats`) są rozbite. | **1 człowiek = 1 główne konto (`User`) = 1 globalny profil zawodnika (`Player`).** Tak działają Faceit, Playtomic, Strava, Zwift czy Chess.com. |
| **Bezpieczeństwo i RODO** | Trudne zarządzanie danymi osobowymi, gdy profil jest „współdzielony” lub multiplikowany. | Jasny właściciel danych. Usunięcie konta anonimizuje profil (`userId = null`, zmiana nazwy na „Usunięty gracz”) bez psucia historii meczów i ELO. |
| **Monetyzacja (`PRO`)** | Sprzedawanie „wielu własnych graczy” w `PRO` zachęca do śmiecenia w bazie i smurfowania. | W `PRO` monetyzujesz **zaawansowane statystyki, wiele lig/turniejów, eksporty, zarządzanie drużynami/turniejami**, a nie klonowanie własnej osoby. |
| **UX i prostota kodu** | `LeagueAccessService` musi robić skany po meczach wszystkich `Playerów` usera, żeby ustalić jego ligi. | Zapytania O(1): `playerRepository.findByUserId(userId)` zwraca `Optional<Player>`. Koniec z listami `userPlayers`. |

**Czy potrzebujesz osobnych aliasów per liga?**
* **Nie jako osobnych bytów `Player`.** Globalny `Player` powinien mieć globalny `displayName` / `alias` (niekoniecznie unikalny na cały świat — od tego jest unikalny `@handle` lub wewnętrzne `id`).
* Jeśli w danej lidze/turnieju gracz chce występować pod ksywką (np. „CR7 z Mokotowa”), przechowujesz to jako lekkie pole opcjonalne w członkostwie ligowym (`LeagueMember.leagueAlias`), a **nie** tworząc nowego obiektu `Player` z osobną historią.

---

### 3. Jak zaprojektować architekturę pod obecny stan i przyszłe turnieje (6v6 / 8v8 / różne sporty)?

Aby uniknąć kolejnej migracji za kilka miesięcy (gdy wejdą turnieje charytatywne 6v6, squash i orliki), rozdziel **3 pojęcia**, które dziś są sklejone w encji `Player`:

#### A. Warstwa Tożsamości: `User` oraz `Player` (1:1) + `Guest` (zarządzany)
Zamiast trzymać w kolekcji `players` jednocześnie prawdziwych użytkowników i „ziomków z kanapy” jako równorzędne byty globalne, wprowadź jawne rozróżnienie:

1. **Zarejestrowany zawodnik (`User` <-> `Player` w relacji `1:1`):**
   * Rejestracja przez Google/Discord automatycznie tworzy (lub od razu proponuje utworzenie) jego **jedyny** profil `Player`.
   * Zero pytania „czy grałeś kiedyś?” kierowanego do globalnego Admina.
2. **Gracz tymczasowy / Gość (`Player` z `userId = null`, ale z jawnym zakresem i właścicielem):**
   * Ma pole `managedByUserId` (kto go utworzył — np. host kanapy albo kapitan drużyny na turniej charytatywny) oraz `scopeLeagueId` / `scopeTournamentId` (opcjonalnie, żeby goście z jednego turnieju nie zaśmiecali globalnej wyszukiwarki wszystkim użytkownikom aplikacji).
   * **Unikalność aliasu:** Usuń globalny unikalny indeks na `aliasNormalized` dla gości! Unikalność nazwy/aliasu ma sens **wyłącznie w obrębie jednej ligi/turnieju** (żeby w jednym meczu nie było dwóch „Kubów” bez rozróżnienia), a nie w całym systemie.

#### B. Self-Service Claiming (przejmowanie profilu gościa bez udziału Admina)
Zastąp ręczne zgłoszenia do Admina standardem rynkowym (**Invite / Claim Link** — dokładnie tym, co masz już zapisane jako cel w `AGENTS.md`, a czego nie ma w kodzie):
* Twórca gościa (host ligi lub kapitan drużyny na turnieju) klika przy gościu **„Udostępnij link do przejęcia profilu”** -> generuje się jednorazowy, wygasający token (`claimToken`, np. ważny 7 dni).
* Kolega z kanapy lub zawodnik z turnieju 6v6 klika link, loguje się przez Google i **sam** podpina swój jedyny `User` pod ten profil `Player` (`player.userId = currentUser.id`, `player.managedByUserId = null`).
* **Zabezpieczenie:** Jeśli ten `User` ma już przypisany swój główny profil `Player`, system blokuje podpięcie drugiego (albo pozwala przejąć gościa tylko wtedy, gdy `User` jest świeży i nie ma jeszcze własnego `Playera` — unikasz dzięki temu problemu scalania dwóch historii ELO).

#### C. Przygotowanie pod turnieje 6v6/8v8 i wiele dyscyplin (FIFA / Piłka / Squash)
Twój scenariusz z kapitanem zgłaszającym drużynę 8-osobową na turniej charytatywny jest bardzo naturalny, jeśli dodasz **2 lekkie brakujące elementy**:

1. **Dyscyplina (`SportDiscipline`) na poziomie `League` / `Season`:**
   * Dodaj enum `discipline` (`EA_FC`, `FOOTBALL`, `SQUASH`, `OTHER`) do `League` (lub `Season`).
   * W `PlayerRatingHistory` oraz `StatsService` filtruj i grupuj statystyki **per dyscyplina**. Dzięki temu na profilu gracza wyświetlisz sekcje:
     * *EA FC*: 120 meczów, ELO 1340, 210 goli
     * *Piłka nożna (6v6/8v8)*: 14 meczów, 6 goli, 4 asysty
     * *Squash*: 8 meczów, ELO 1080
2. **Encja zgłoszeniowa drużyny turniejowej (`TournamentRoster` / `Squad`) dla sportów zespołowych:**
   * W FIFIE 2v2 składy zmieniają się co mecz na kanapie. W turnieju piłkarskim 6v6/8v8 zespół („FC Orły”) ma stałą kadrę na cały turniej.
   * Kapitan tworzy `Squad` w ramach turnieju (`Season`) i dodaje do niego zawodników:
     * wyszukując istniejących zarejestrowanych graczy (`Player` z `userId != null`), **lub**
     * wpisując z ręki zawodników bez konta (tworzą się jako `Guest` przypisani do tego turnieju i `managedByUserId = kapitan`).
   * Każdemu niezweryfikowanemu zawodnikowi ze składu kapitan może wysłać link (`claimToken`) na Messengera/WhatsAppa — kto chce, ten kliknie i podepnie mecz pod swój profil. Kto nie chce, zostaje w protokole jako gość, a turniej odbywa się bez blokowania kogokolwiek rejestracją.

---

### Podsumowanie rekomendowanych kroków (kolejność wdrożenia)

1. **Uprość relację do `User 1:1 Player`:** Zablokuj tworzenie wielu własnych profili `Player` na jednym koncie (wycofaj limit „wielu graczy w PRO” z `PlayerSelfService`, zostawiając użytkownikowi 1 główny profil zawodnika).
2. **Rozdziel `Player` (konto) od `Guest` (gracz lokalny/turniejowy):** Zdejmij globalny `unique` z `aliasNormalized` dla gości, dodaj `managedByUserId` oraz widoczność ograniczoną do ligi/turnieju (zamiast globalnej listy wszystkich gości świata w `AdminService.getPlayersMap()`).
3. **Wdróż `claimToken` i usuń ręczne linkowanie z Onboardingu:** Pozwól hostom i kapitanom generować linki do przejęcia profilu gościa przez nowego użytkownika.
4. **Dodaj `discipline` (`SportDiscipline`) do `League`/`Season`:** Oddziel statystyki i ranking ELO między e-sportem (EA FC) a sportami rzeczywistymi, zanim dodasz moduł turniejów 6v6/8v8 i stałych składów (`Squad`).

---

## Użytkownik

Odpowiedzi: 
- chcialbym dodać pole owner aby wyświetlało się id usera, którzy tworzył. Przy pierwszym logowaniu i spięciu profilu gracza nastąpi modyfikacja ownera, createdBy zostanie takie jakie jest.Oczywiscie należy dodać odpowiednie powiadomienia. Zawsze będzie można też oddać userów w zarządzanie komuś innemu.  
- Mówisz, że zatwierdzanie rpzez admina to antywzorzec. W porządku ale w takim razie jak to rozwiazać? 
  - może niech inicjatywa wychodzi od obecnego wlaasiciela goscia i to on przekazuje userowi dane gracza (tam będzie tylko alias, nic więcej), albo:
  - Może  niech nowy user doda do znajomych usera, którego zna (np będzie go miał znajomych). Wtedy będzie mógł u niego zawsnioskować o konkretnego gracza, którego właścicielstwo ma na sobie ten user. 
- Obecnie nie ma warstwy dyscypliky, pisałem, żę to plany na przyszłość. Miałeś to uwzględnić w zastanowieniu się aby być otwartym na rozszerzenie fuynkcjonalnosci i nie robić długów technologicznych
- MONETYZACJA, czy w FREE / PRO warto też limitować ilość tworzonych podpiętych graczy- gości?

Czy potrzebujesz osobnych aliasów per liga? alias mialem na mysli wlasnie takie lekkei pole. czyli alias to będzie tak naprawdę alias, a leagueAlias to będzie specjalnie zmieniona nazwa do ligi. aliast będzie globalnie unikalny, a legaue aliasOczywiscie nie. Czyli znika też sztuczny podział userName i alias. Po prostu dany uzytkownik będzie miał nazwę profilu i to będzie jego alias. deduplikujemy niepotrzebne dane

- Czy będzie mozliwosc zgłoszenia się po innego playera, jesli wygenerowałem zły link? albo ktoś przejmie link, wyslę do gracza-goscia 'ANdrzyj' i ANdrzyjem zaloguje się ktos inny. potem ANdrzyj mi udowodni, ze to nie on, co wtedy?

---

## Asystent

Twoje pomysły świetnie porządkują domenę i eliminują większość sztucznych podziałów. Poniżej krytyczna analiza każdego z punktów w odniesieniu do obecnego kodu (`AppUser`, `Player`, `Friendship`, `NotificationService`, `SupportService`), wraz z konkretnymi pułapkami do uniknięcia.

---

### 1. Pole `ownerId` vs `userId` vs `createdBy` + przekazywanie zarządzania

Rozdzielenie tych ról w encji `Player` ma duży sens, ale **nazewnictwo musi być precyzyjne**, żeby nie pomylić właściciela konta z opiekunem gościa:

* **`createdBy`** (niemutowalne, z `BaseDocument`): ID `AppUser`, który fizycznie kliknął „Dodaj gracza”. Zostaje na zawsze jako ślad audytowy.
* **`userId`** (relacja `1:1` z `AppUser`, `@Indexed(unique = true, sparse = true)`): Tożsamość zarejestrowanego gracza. Jeśli `userId != null`, gracz jest **zweryfikowanym zawodnikiem** i sam zarządza swoim profilem.
* **`managedByUserId`** (lub `ownerId` — **tylko dla gości**, gdy `userId == null`): Wskazuje, który zalogowany `AppUser` obecnie opiekuje się tym gościem.
  * Przy tworzeniu gościa: `createdBy = creator.id`, `managedByUserId = creator.id`, `userId = null`.
  * Gdy opiekun przekazuje zarządzanie gościem innemu userowi (np. współorganizatorowi ligi lub kapitanowi): zmienia się `managedByUserId = newManager.id` (a `createdBy` zostaje bez zmian).
  * Gdy gość zakłada konto i zostaje spięty z `AppUser`: ustawiasz `userId = claimedUser.id`, a `managedByUserId = null` (od tego momentu nikt inny nie może edytować jego profilu ani przekazywać go dalej).

**Powiadomienia (masz już gotowy `NotificationService` i `AppNotification`):**
* Przekazanie opieki nad gościem (`managedByUserId` -> `newManager`): powiadomienie `PLAYER_TRANSFER` do `newManager`.
* Przejęcie profilu przez samego zainteresowanego (`userId` ustawione): powiadomienie do poprzedniego `managedByUserId` („Gracz *Andrzej* przejął swój profil jako zarejestrowany użytkownik”).

---

### 2. Przejmowanie profilu gościa (bez udziału globalnego Admina)

Masz już w projekcie kompletny moduł znajomych (`Friendship` ze statusami `PENDING` / `ACCEPTED` w `FriendService`). Połączenie **dwóch ścieżek** (inicjatywa opiekuna + wniosek od znajomego) to najlepsze rozwiązanie na rynku — jest jednocześnie bezobsługowe i odporne na pomyłki:

#### Ścieżka A: Inicjatywa obecnego opiekuna (`managedByUserId`) — *Push*
1. Opiekun gościa wybiera gościa z listy swoich podopiecznych i klika **„Przekaż profil”**.
2. Wybiera odbiorcę z listy swoich **znajomych (`Friendship.STATUS_ACCEPTED`)** (lub wyszukuje po globalnym `alias`/`name` usera, który nie ma jeszcze powiązanego `Playera`).
3. Do odbiorcy leci powiadomienie + zaproszenie w aplikacji (np. kolekcja `PlayerClaimRequest`, status `PENDING`, wygasa po 7 dniach): *„Użytkownik X chce przypisać Ci historię gracza kanapowego: Andrzej (14 meczów w lidze Y)”*.
4. Odbiorca klika **„Akceptuj”** -> system w jednej operacji:
   * sprawdza, czy odbiorca nie ma już swojego `Playera` (`playerRepository.findByUserId(userId).isEmpty()`),
   * podpina `player.userId = odbiorca.id`, czyści `managedByUserId = null`,
   * aktualizuje nazwę/alias profilu (patrz pkt 4).

#### Ścieżka B: Inicjatywa nowego użytkownika przez Znajomych — *Pull*
1. Nowy użytkownik rejestruje się przez Google, dodaje kolegę (hosta kanapy / kapitana drużyny) do znajomych (w projekcie jest już `FriendController` / `FriendService`).
2. Wchodząc na profil znajomego (lub w ekranie „Znajdź swój profil”), widzi listę **nieprzypisanych gości (`userId == null`)**, których `managedByUserId == znajomy.id` (tylko ich aliasy i ligi, w których grali — zero wrażliwych danych).
3. Klika **„To ja — poproś o przypisanie”** -> tworzy się `PlayerClaimRequest` do `managedByUserId`.
4. Opiekun dostaje powiadomienie i klika **„Zatwierdź”**.

**Dlaczego to bije na głowę sam link z tokenem?**
* Nie ma ryzyka, że link wycieknie na grupowym czacie i kliknie go niewłaściwa osoba (bo potwierdza to relacja znajomości lub jawny wybór usera docelowego).
* Globalny `ROLE_ADMIN` nie musi kiwnąć palcem — delegujesz weryfikację na ludzi, którzy faktycznie siedzieli razem na kanapie lub grali na jednym boisku.
* Jeśli ktoś jest zupełnie nowy i nie ma jeszcze nikogo w znajomych, nadal możesz zostawić opcję wygenerowania **jednorazowego linku zaproszeniowego**, który przy rejestracji automatycznie dodaje twórcę do znajomych i wysyła `PlayerClaimRequest` do akceptacji przez twórcę (a nie spina w ciemno!).

---

### 3. Co jeśli ktoś przejmie złego gracza („Andrzej” podpięty pod złego usera)?

To klasyczny przypadek brzegowy, który **musisz przewidzieć w modelu danych**, żeby nie ratować bazy ręcznie w MongoDB.

#### Jak się zabezpieczyć przed samym błędem:
* **Nigdy nie spinaj konta automatycznie samym kliknięciem w URL.** Link tylko otwiera ekran prośby o przypisanie, a finalne spięcie wymaga potwierdzenia przez `managedByUserId` (lub dwustronnej akceptacji przy transferze).
* **Log audytowy (`PlayerAuditLog` / historia zmian w `Player`):** Zapisuj `previousUserId`, `previousManagedByUserId`, `claimedAt`, `approvedByUserId`.

#### Procedura ratunkowa („Cofnij przejęcie / Odepnij”):
1. **Okno cofnięcia przez byłego opiekuna (np. 48h–7 dni) lub interwencja Admina:**
   * Przez np. 7 dni od spięcia były opiekun (`previousManagedByUserId`) widzi w historii przekazanych graczy przycisk **„Cofnij przypisanie (pomyłka)”** — cofa `player.userId = null` i przywraca `player.managedByUserId = previousManagedByUserId`, a błędnemu użytkownikowi przywraca stan sprzed spięcia (lub czysty profil bez historii tego gościa).
   * Po upływie 7 dni (gdy gracz rozegrał już kolejne mecze na własnym koncie) odpięcie blokujesz dla zwykłego usera i zostawiasz wyłącznie dla `ROLE_ADMIN` (w `AdminUserController` masz już endpoint `DELETE /api/admin/users/unlink-player/{playerId}`, który dokładnie to robi — odpina `userId = null` bez usuwania meczów i ELO).
2. **Co z meczami rozegranymi w międzyczasie?**
   * Ponieważ `Match` i `PlayerRatingHistory` wskazują na `player.id` (a nie `user.id`), odpięcie `userId` od `Player` **nie psuje tabel ligowych ani przeliczeń ELO**. Przywracasz po prostu `managedByUserId` właściwemu opiekunowi, a prawdziwy Andrzej podpina się pod ten sam `player.id`.

---

### 4. Unifikacja `AppUser.name` + `Player.alias` oraz `leagueAlias`

Tutaj **uważaj na jeden bardzo ważny detal**, żeby nie wpaść w pułapkę przy gościach:

#### Co zyskujesz łącząc `User.name` i `Player.alias`:
* Obecnie w `AppUser` masz `@Indexed(unique = true) private String name;` (pobierane z Google przy pierwszym logowaniu), a w `Player` masz osobne `name` (imię) i `alias` (ksywka). To faktycznie zbędna duplikacja.
* Dla zarejestrowanego użytkownika **jedna globalna nazwa (`alias` / `displayName`)** wspólna dla `AppUser` i jego `Playera` (synchronizowana przy edycji profilu) upraszcza UI i bazę.

#### Krytyczna pułapka przy globalnej unikalności `alias`:
* **Dla zarejestrowanych użytkowników (`userId != null`):** globalna unikalność `aliasNormalized` jest super (działa jak `@username` na Discordzie/X — łatwo wyszukać znajomego i zaprosić go do ligi czy turnieju).
* **Dla gości (`userId == null`):** **NIE wymuszaj globalnej unikalności `aliasNormalized`!**
  * Wyobraź sobie 50 różnych lig w Polsce. W 30 z nich na kanapie siedzi kolega „Tomek” albo „Mati”. Jeśli indeks `unique` na `aliasNormalized` obejmie też gości, to tylko pierwsza liga w kraju nazwie gościa „Tomek”, a pozostałe 29 dostanie błąd `409 Conflict` i będzie musiało wpisywać `Tomek_Waw_2026`.
  * **Rozwiązanie (Partial Unique Index w MongoDB):**
    * Załóż unikalny indeks na `aliasNormalized` **tylko dla dokumentów, gdzie `userId != null`** (`PartialIndexFilter.of(Criteria.where("userId").type(2))` / `$exists: true, $ne: null`), a dla gości pilnuj unikalności wyłącznie w ramach `managedByUserId` lub danej ligi.
    * Gdy gość „Tomek” zakłada konto i chce przejąć profil: jeśli globalny alias „Tomek” jest już zajęty przez innego zarejestrowanego usera, system prosi go przy rejestracji o wybranie wolnego globalnego nicku (np. „Tomek_KRK”), zachowując jego historyczne mecze!

#### `leagueAlias` (ksywka per liga):
* Zamiast tworzyć osobne dokumenty `Player` per liga, trzymasz lekką mapę lub kolekcję członkostwa (`LeagueMembership`: `{ leagueId, playerId, leagueAlias, role, joinedAt }`).
* Przy renderowaniu tabeli, meczu czy statystyk w kontekście `leagueId` stosujesz prosty fallback:
  `effectiveName = membership.leagueAlias != null ? membership.leagueAlias : player.alias`.
* W profilu globalnym gracza wyświetlasz jego główny `player.alias`, a obok listy lig możesz pokazać w nawiasie, pod jaką ksywką tam występował (np. *Liga Mokotów (jako „El Pistolero”)*).

---

### 5. Monetyzacja (`FREE` vs `PRO`) — czy limitować tworzenie gości?

**Nie limituj podstawowego dodawania gości w `FREE` zbyt agresywnie — to zabiłoby wirusowość aplikacji.**

Mechanizm wzrostu (Product-Led Growth) w tego typu aplikacjach działa tak:
1. Jeden darmowy użytkownik (`FREE`) zakłada ligę na kanapie lub zgłasza 8-osobową drużynę na turniej charytatywny.
2. Dodaje 7 gości bez konta.
3. Część z tych 7 gości zakłada darmowe konta, żeby podejrzeć swoje statystyki -> jeden z nich zakłada własną ligę -> koło się zamyka.

Jeśli zablokujesz użytkownikowi `FREE` dodanie więcej niż 2 gości, to nie zagra nawet meczu **2v2** (potrzebuje siebie + 3 gości), nie mówiąc o turnieju **6v6 / 8v8**.

#### Gdzie postawić granicę `FREE` vs `PRO` zamiast limitowania gości:

| Obszar | Plan `FREE` | Plan `PRO` |
| :--- | :--- | :--- |
| **Własny profil `Player`** | `1` (relacja 1:1 dla każdego) | `1` (relacja 1:1 dla każdego) |
| **Tworzenie gości (`managedByUserId`)** | Rozsądny bezpiecznik antyspamowy (np. **do 15–20 gości** — wystarczy na kanapę 2v2 i jedną pełną kadrę 8v8 na turniej) | **Bez limitu** (lub wysoki limit np. 200 — dla organizatorów dużych turniejów i wielu ekip) |
| **Własne ligi / turnieje** | **1 aktywna liga** (tak jak masz teraz w `LeagueService`) | **Nielimitowane ligi i turnieje** |
| **Rozmiar składu / format rozgrywek** | Mecze 1v1, 2v2 (kanapa / mała liga) | Duże formaty zespołowe (5v5, 6v6, 8v8, turnieje wielodrużynowe, eksport CSV/PDF, zaawansowane statystyki i predykcje ELO) |
| **Współorganizatorzy (`editorUserIds`)** | 1 edytor na sezon | Nielimitowani edytorzy i przekazywanie zarządzania |

Dzięki temu zwykły użytkownik nie odbija się od paywalla na pierwszym spotkaniu ze znajomymi, a organizatorzy regularnych rozgrywek i turniejów naturalnie przechodzą na `PRO`.

---

### 6. Czystość pod przyszłe dyscypliny i turnieje (bez długu technologicznego)

Nie musisz dziś pisać logiki pod squash czy turnieje 8v8, ale wprowadzając teraz porządek w `Player`, zadbaj o **3 drobiazgi w schemacie**, które zaoszczędzą Ci migracji w przyszłości:

1. **`League.sportType` (domyślnie `"EA_FC"`):** Dodaj pole `String sportType` z wartością domyślną `"EA_FC"` już teraz przy przebudowie modelu. Nie musisz jeszcze robić UI wyboru dyscypliny, ale wszystkie nowe ligi i zapytania będą od startu gotowe na filtrowanie po dyscyplinie.
2. **Nie zaszywaj limitu `2` graczy na stronę (`MatchSide.players`):** W `Match.java` masz już `List<PlayerStats> players` (tablicę, a nie `player1Id`, `player2Id`), co jest świetne. Upewnij się tylko w walidacji (`MatchService.validateMatchStructure`), że maksymalna liczba graczy na stronę nie jest zahardkodowana na `2`, lecz wynika z konfiguracji sezonu/ligi (np. `maxPlayersPerSide = 2` dla FIFY, `11` dla piłki nożnej).
3. **`Player` jako czysta tożsamość, bez statystyk w dokumencie:** Trzymaj statystyki i ELO wyłącznie w `PlayerRatingHistory` i agregacjach po `Match` (tak jak robisz teraz), nigdy jako pola `totalGoals` czy `elo` bezpośrednio na dokumencie `Player`. Wtedy dodanie nowej dyscypliny czy nowego trybu turniejowego nie wymaga zmiany schematu `Player`.

---

## Użytkownik

Scieżka A uwagi - a co jeśli użytkownik się zaloguje, po czym utworzy gracza. A dopiero pozniej ja mu wyslę jako owner jego gracza-goscia zaproszenie? Warto się zabezpieczyc na taką sytuację? 



czyli w obu opcjach rezygnujemy z tokenu i wszystko odbywa się w aplikcji?

Napisałeś:
"Gdy gość „Tomek” zakłada konto i chce przejąć profil: jeśli globalny alias „Tomek” jest już zajęty przez innego zarejestrowanego usera, system prosi go przy rejestracji o wybranie wolnego globalnego nicku (np. „Tomek_KRK”), zachowując jego historyczne mecze!"  - I rozumiem, że w lidze w której grał TOmek będzie miał leagueAlias "Tomek", a Tomek_KRK to będzie po prostu jego nazwa usera? 

Jesli chodzi o ilośc gosci to ja bym celował bardziej w limit 10 dla FREE.

---

## Asystent

### 1. Co jeśli użytkownik zdążył już utworzyć własnego gracza przed otrzymaniem zaproszenia? (Krytyczny przypadek brzegowy)

**Tak, zdecydowanie musisz się na to zabezpieczyć — to zdarzy się bardzo często.**
Typowy scenariusz: kolega rejestruje się w aplikacji, widzi kreator „Utwórz swój profil gracza”, klika „Zapisz” (powstaje `Player_B` bez meczów), a dopiero 10 minut później dodaje Cię do znajomych i Ty wysyłasz mu zaproszenie do przejęcia historycznego `Player_A` (z 40 meczami na kanapie).

Gdybyś na sztywno blokował przejęcie warunkiem `playerRepository.findByUserId(userId).isEmpty()`, kolega wpadłby w ślepą uliczkę (nie mógłby przejąć swojej historii, bo ma już pustego gracza).

#### Rozwiązanie: 2-stopniowa obsługa konfliktu przy akceptacji `PlayerClaimRequest`

1. **Przypadek 1: Nowy `Player_B` użytkownika ma `0` rozegranych meczów (najczęstszy):**
   * Przy akceptacji przejęcia `Player_A` system wykonuje automatyczną **podmianę (replace)**:
     * usuwa pustego `Player_B` (przenosząc z niego ewentualnie wybrany przez usera avatar `imageUrl` i unikalny `alias`, jeśli `Player_A` miał duplikat),
     * podpina `Player_A.userId = user.id`,
     * zeruje `Player_A.managedByUserId = null`.
   * Zero straty danych, zero psucia ELO (bo `Player_B` nie miał meczów).

2. **Przypadek 2: Nowy `Player_B` użytkownika zdążył już zagrać mecze (np. w innej lidze):**
   * **Nie scalasz automatycznie dwóch historii ELO** (to dokładnie reguła z Twojego `AGENTS.md`: *„nigdy nie scalamy profili historycznie, by nie psuć ELO”*).
   * Masz wtedy dwie czyste opcje do wyboru w UI przy akceptacji:
     * **Opcja A (Rekomendowana — przepisanie referencji `playerId` z przeliczeniem ELO, jeśli ligi są rozłączne):** Jeśli `Player_A` grał wyłącznie w Lidze X, a `Player_B` wyłącznie w Lidze Y (brak wspólnych meczów ani wspólnej ligi), możesz bezpiecznie przepisać `playerId` w meczach z `Player_A` na `Player_B` i usunąć `Player_A` — historie rankingowe ELO w Lidze X i Lidze Y są od siebie całkowicie niezależne.
     * **Opcja B (Najprostsza na start — wybór profilu):** Użytkownik widzi komunikat: *„Masz już profil z rozegranymi meczami. Aby przejąć profil kanapowy, musisz odpiąć obecny profil (zostanie jako gość w tamtej lidze)”*. Wtedy `Player_B` wraca do puli gości (`userId = null`), a `Player_A` staje się głównym profilem usera.

---

### 2. Rezygnacja z tokenów — czy wszystko w 100% wewnątrz aplikacji?

**Tak, całkowita rezygnacja z `claimToken` na rzecz przepływu wewnątrz aplikacji (Friends + Notifications) jest czystsza, bezpieczniejsza i prostsza w utrzymaniu.**

* **Zero dodatkowej infrastruktury:** Nie potrzebujesz osobnej kolekcji tokenów, crona do czyszczenia wygasłych linków, walidacji URL-i ani ekranów dla niezalogowanych odbiorców linku.
* **Naturalny mechanizm anty-spoofingowy:** Aby wysłać lub odebrać prośbę o profil gracza, obie strony muszą być znajomymi (`Friendship.STATUS_ACCEPTED`). Obca osoba z zewnątrz nie jest w stanie „strzelać” prośbami o cudzych gości.
* **Spójny UX:** Zarówno Ścieżka A (*Push* od opiekuna gościa do znajomego), jak i Ścieżka B (*Pull* od znajomego do opiekuna gościa) korzystają z dokładnie tej samej encji `PlayerClaimRequest` i tego samego systemu powiadomień (`AppNotification`).
* **Co z kapitanem turnieju charytatywnego 8v8?** Zawodnicy z jego drużyny zakładają konto (Google OAuth — 1 kliknięcie), dodają kapitana do znajomych (lub kapitan wyszukuje ich po globalnym aliasie i wysyła zaproszenie do znajomych), a kapitan klika przy każdym z nich „Przekaż profil”.

---

### 3. Globalny `alias` vs `leagueAlias` — dokładny przepływ dla „Tomka”

**Tak, dokładnie tak jak napisałeś — i daje to świetny UX:**

1. Przed rejestracją istnieje tylko gość:
   * `Player`: `{ id: "p1", alias: "Tomek", userId: null, managedByUserId: "hostId" }`
   * W bazie jest już inny zarejestrowany użytkownik o globalnym aliasie `"Tomek"`.
2. Gość rejestruje się w aplikacji, dodaje hosta do znajomych i akceptuje przejęcie profilu `p1`.
3. System sprawdza dostępność globalnego aliasu `"Tomek"` wśród zarejestrowanych kont (`userId != null`). Ponieważ `"Tomek"` jest zajęty:
   * System prosi nowego usera o wybranie unikalnego globalnego nicku, np. **`"Tomek_KRK"`**.
   * Przed nadpisaniem `p1.alias = "Tomek_KRK"`, system automatycznie zapisuje dotychczasową ksywkę gościa jako **`leagueAlias = "Tomek"`** we wszystkich ligach, w których `p1` wcześniej występował.
4. **Efekt końcowy:**
   * **Globalnie (konto `AppUser` i profil `Player`):** użytkownik występuje jako **`Tomek_KRK`** (unikalny identyfikator w wyszukiwarce, znajomych i profilach).
   * **W jego starej lidze kanapowej:** w tabelach, składach i historii meczów nadal wyświetla się jako **`Tomek`** (dzięki `leagueAlias = "Tomek"`), więc koledzy z ligi nie widzą nagle dziwnego sufiksu `_KRK`.
   * Gdy dołączy do nowej ligi (np. turnieju 6v6), domyślnie wyświetli się tam jako **`Tomek_KRK`**, ale w ustawieniach tej ligi może ustawić sobie dowolny inny `leagueAlias` (np. `"Tomek (BR)"`).

---

### 4. Limit 10 gości w planie `FREE`

**Limit `10` gości (`managedByUserId`) w planie `FREE` to bardzo dobrze trafiona wartość:**

* **Wystarcza na start bez tarcia:** Pokrywa pełną domówkę na kanapie (np. 6–8 znajomych grających w FIFE 2v2) oraz zgłoszenie jednej standardowej drużyny na turniej halowy/orlikowy (np. 6v6 + 3 rezerwowych = 9 gości + kapitan = 10-osobowa kadra).
* **Naturalny próg konwersji na `PRO`:** Ktoś, kto organizuje większe wydarzenie, turniej wielodrużynowy albo prowadzi kilka ekip jednocześnie, szybko dobije do 10 gości i ma realny powód do przejścia na `PRO`.
* **Ważny detal techniczny przy liczeniu limitu:**
  * Limit `10` powinien dotyczyć **aktywnie zarządzanych nieprzypisanych gości**, czyli:
    `countByManagedByUserIdAndUserIdIsNull(userId) < 10`.
  * Jeśli kolega (gość) założy konto i przejmie swój profil (`userId` zostaje ustawione, `managedByUserId` zmienia się na `null`), **zwalnia slot w limicie `10` gości** jego dotychczasowego opiekuna. To dodatkowo motywuje organizatorów lig i kapitanów drużyn, żeby zachęcali swoich gości do zakładania kont w aplikacji!

---

## Użytkownik

1. Opcja A (Rekomendowana — przepisanie referencji playerId z przeliczeniem ELO, jeśli ligi są rozłączne): Jeśli Player_A grał wyłącznie w Lidze X, a Player_B wyłącznie w Lidze Y (brak wspólnych meczów ani wspólnej ligi), możesz bezpiecznie przepisać playerId w meczach z Player_A na Player_B i usunąć Player_A — historie rankingowe ELO w Lidze X i Lidze Y są od siebie całkowicie niezależne!    - super pomysł, jeśli natomiast gracz byłw tej samej lidze, co wtedy? 
2. OK
3. OK
4. OK

---

## Asystent

Jeśli `Player_A` (gość) i `Player_B` (nowy profil użytkownika) wystąpili **w tej samej lidze**, mogą zajść dwa podprzypadki — obsłużysz je deterministycznie w zależności od tego, czy zagrali razem w tym samym meczu.

### Przypadek 1: Grali w tej samej lidze, ale NIGDY w tym samym meczu (np. kolega wpadł na jedną kolejkę jako nowy profil, bo host nie kliknął starego gościa)
Tutaj również możesz bezpiecznie połączyć oba profile w jeden (`Player_B`) **z pełnym przeliczeniem ELO** (masz już do tego gotową metodę `RatingHistoryService.recalculateHistoryFromMatch(leagueId, changeTime)`):

* **Warunek sprawdzenia:** Żaden mecz w tej lidze nie zawiera jednocześnie `Player_A` i `Player_B`.
* **Przebieg operacji:**
  1. Znajdujesz najwcześniejszy mecz `Player_A` w tej lidze (`earliestMatchTime`).
  2. Przepisujesz wszystkie wystąpienia `Player_A` na `Player_B` w `matches` (oraz ewentualnie w `matchweeks.presentPlayerIds` i `player_rating_history`).
  3. Uruchamiasz `ratingHistoryService.recalculateHistoryFromMatch(leagueId, earliestMatchTime)` — silnik przeliczy ELO wszystkich graczy w tej lidze chronologicznie od tamtego momentu, traktując `Player_A` i `Player_B` jako jedną osobę.
  4. Usuwasz pustego już `Player_A`.

### Przypadek 2: Grali w tej samej lidze I wystąpili w tym samym meczu (np. przeciwko sobie lub w jednej drużynie)
To jedyny przypadek **niemożliwy fizycznie do scalenia** — jeden człowiek nie mógł grać jednocześnie sam przeciwko sobie (albo na dwóch padach naraz w jednym meczu). Tutaj system **twardo blokuje automatyczne scalanie** i daje użytkownikowi świadomy wybór w UI:

* **Komunikat walidacji:** *„Profil gościa oraz Twój obecny profil wystąpiły w tym samym meczu (data / mecz) w lidze X, więc nie można ich połączyć w jedną historię.”*
* **Dostępne akcje dla użytkownika:**
  * **Akcja A (Przełącz główny profil):** Użytkownik decyduje, który profil ma być jego głównym (`userId = currentUser.id`). Jeśli wybierze historycznego `Player_A`, to dotychczasowy `Player_B` zostaje odpięty (`userId = null`) i wraca pod opiekę właściciela ligi jako gość (lub zostaje oznaczony jako archiwalny profil gościa), a `Player_A` staje się głównym profilem konta.
  * **Akcja B (Odrzuć zaproszenie):** Użytkownik zostaje przy swoim nowym profilu `Player_B`, a `Player_A` pozostaje gościem w tamtej lidze (np. jeśli zaproszenie było pomyłką albo grali na jednym koncie).

---

### Podsumowanie drzewa decyzyjnego przy akceptacji `PlayerClaimRequest`

```
Użytkownik akceptuje przejęcie Player_A (gościa)
 ├── Nie ma jeszcze własnego Player_B
 │    └──► Przypisz Player_A.userId = user.id, wyczyść managedByUserId
 │
 └── Ma już własny Player_B
      ├── Player_B ma 0 meczów
      │    └──► Usuń Player_B (przenieś avatar/alias), podepnij Player_A pod user.id
      │
      └── Player_B ma >= 1 mecz
           ├── Brak wspólnych lig (ligi rozłączne)
           │    └──► Przepisz mecze Player_A -> Player_B (bez przeliczania ELO), usuń Player_A
           │
           ├── Wspólna liga, ALE brak wspólnego meczu
           │    └──► Przepisz mecze Player_A -> Player_B + recalculateHistoryFromMatch(), usuń Player_A
           │
           └── Wspólna liga I co najmniej 1 wspólny mecz
                └──► Blokada scalania -> Użytkownik wybiera:
                      1) Zamień profil (Player_B odpina się jako gość, Player_A przejmuje userId)
                      2) Anuluj / zostaw obecny profil
```

Dzięki takiemu drzewu żaden użytkownik nigdy nie utknie, nie straci historii meczów, a integralność matematyczna ELO w każdej lidze pozostanie w 100% nienaruszona.