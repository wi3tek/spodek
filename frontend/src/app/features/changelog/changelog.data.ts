export type ReleaseKind = 'major' | 'minor' | 'patch';

export interface ChangelogEntry {
  version: string;
  date: string;
  kind: ReleaseKind;
  titlePl: string;
  titleEn: string;
  itemsPl: string[];
  itemsEn: string[];
}

export const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    version: '4.0.1',
    date: '2026-12-14',
    kind: 'patch',
    titlePl: 'Stabilizacja po wydaniu v4.0.0',
    titleEn: 'Post-v4.0.0 stabilization',
    itemsPl: [
      'Dostrojenie limitów zapytań (RateLimitFilter) i konfiguracji produkcyjnej backendu.',
      'Poprawki stabilności strumienia wyników na żywo (SSE) oraz odświeżania sesji.',
    ],
    itemsEn: [
      'Tuned request rate limits (RateLimitFilter) and production backend configuration.',
      'Improved stability of live score SSE stream and session token refresh.',
    ],
  },
  {
    version: '4.0.0',
    date: '2026-12-14',
    kind: 'major',
    titlePl: 'Nowe modale, katalog drużyn i ulepszony matchmaking',
    titleEn: 'New modals, team catalog & improved matchmaking',
    itemsPl: [
      'Wprowadzono katalog krajów i drużyn (TeamCountryCatalog) oraz dedykowane modale tworzenia sezonu i dodawania graczy.',
      'Dodano modal „Jak działa ELO?” wyjaśniający zasady naliczania punktów.',
      'Usprawniono algorytm matchmakingu (reguły FairnessRule i StreakRule) oraz ujednolicono czyszczenie cache.',
      'Odświeżono UI pucharu, formularza meczu i tabeli wszechczasów.',
    ],
    itemsEn: [
      'Added TeamCountryCatalog and dedicated modals for creating seasons and adding players.',
      'Added "How ELO works?" modal explaining rating calculation.',
      'Enhanced matchmaking (FairnessRule, StreakRule) and unified cache eviction.',
      'Polished cup panels, match form modal, and all-time league standings.',
    ],
  },
  {
    version: '3.5.0',
    date: '2026-12-14',
    kind: 'minor',
    titlePl: 'Losowanie grup pucharu na żywo',
    titleEn: 'Live cup group draw',
    itemsPl: [
      'Dodano moduł losowania grup pucharu na żywo (CupDrawService + panel Live Draw).',
      'Uporządkowano modele ligi, formatów meczowych oraz historii zmian ELO.',
    ],
    itemsEn: [
      'Added live cup group draw module (CupDrawService + Live Draw panel).',
      'Unified league, match format, and ELO rating history models.',
    ],
  },
  {
    version: '3.4.6 – 3.4.7',
    date: '2026-12-13',
    kind: 'patch',
    titlePl: 'Tabela wszechczasów ligi',
    titleEn: 'All-time league table',
    itemsPl: [
      'Dodano tabelę wszechczasów agregującą wyniki i statystyki ze wszystkich sezonów danej ligi.',
    ],
    itemsEn: [
      'Added an all-time league table aggregating results and stats across all seasons.',
    ],
  },
  {
    version: '3.4.5',
    date: '2026-12-11',
    kind: 'patch',
    titlePl: 'Przeliczanie rankingu ELO',
    titleEn: 'ELO recalculation',
    itemsPl: [
      'Wdrożono mechanizm przeliczania historycznych punktów ELO.',
    ],
    itemsEn: [
      'Added historical ELO rating recalculation mechanism.',
    ],
  },
  {
    version: '3.4.2 – 3.4.4',
    date: '2026-12-11',
    kind: 'patch',
    titlePl: 'Poprawki pucharu i podpowiedzi komentarzy',
    titleEn: 'Cup fixes & commentary insights',
    itemsPl: [
      'Poprawiono harmonogram, drabinkę i tabele grupowe w trybie Pucharu.',
      'Dodano podpowiedzi statystyczne do komentarzy meczowych (CommentaryInsightsService) oraz poprawki kamieni milowych.',
    ],
    itemsEn: [
      'Fixed cup schedule, knockout bracket, and group standings.',
      'Added match commentary stat insights (CommentaryInsightsService) and milestone fixes.',
    ],
  },
  {
    version: '3.4.0 – 3.4.1',
    date: '2026-12-10',
    kind: 'minor',
    titlePl: 'Odświeżony formularz pucharu',
    titleEn: 'Refactored cup creation form',
    itemsPl: [
      'Przebudowano formularz tworzenia rozgrywek pucharowych oraz poprawiono ikonografię.',
    ],
    itemsEn: [
      'Refactored cup configuration modal and refined UI icons.',
    ],
  },
  {
    version: '3.3.1 – 3.3.13',
    date: '2026-12-08 – 2026-12-10',
    kind: 'patch',
    titlePl: 'Seria stabilizacji trybu Pucharu',
    titleEn: 'Cup mode stabilization series',
    itemsPl: [
      'Usunięto błędy w drabince, fazie grupowej, formularzu meczu, wyborze graczy i kamieniach milowych.',
      'Poprawiono obsługę cache i odświeżania widoków pucharowych.',
    ],
    itemsEn: [
      'Resolved issues across cup bracket, group phase, match form, player picker, and milestones.',
      'Improved caching headers and cup view refreshes.',
    ],
  },
  {
    version: '3.3.0',
    date: '2026-12-08',
    kind: 'minor',
    titlePl: 'Pełny refaktor Pucharu i koronacja mistrza',
    titleEn: 'Full Cup refactor & champion banner',
    itemsPl: [
      'Wdrożono automatyczny harmonogram fazy grupowej i pucharowej (CupScheduleService).',
      'Dodano baner mistrza pucharu z efektem konfetti oraz pełniejsze wsparcie trybu Live.',
    ],
    itemsEn: [
      'Introduced automatic group and knockout scheduling (CupScheduleService).',
      'Added cup champion celebration banner with confetti and expanded Live mode support.',
    ],
  },
  {
    version: '3.2.0 – 3.2.1',
    date: '2026-12-08',
    kind: 'minor',
    titlePl: 'Tryb Pucharu (Cup)',
    titleEn: 'Cup tournament mode',
    itemsPl: [
      'Wprowadzono rozgrywki pucharowe z fazą grupową, tabelami grup i drabinką pucharową.',
      'Zintegrowano mecze pucharowe z systemem ELO i statystykami.',
    ],
    itemsEn: [
      'Launched cup tournaments with group standings and knockout brackets.',
      'Integrated cup matches into ELO ratings and player stats.',
    ],
  },
  {
    version: '3.1.0 – 3.1.1',
    date: '2026-12-07',
    kind: 'minor',
    titlePl: 'Formaty ligowe, limity i kamienie milowe',
    titleEn: 'League formats, limits & milestones',
    itemsPl: [
      'Dodano wybór formatu ligi (1v1, 2v2, Mixed) i globalne ustawienia limitów kont FREE/PRO.',
      'Wdrożono panel kamieni milowych sezonu z animacją konfetti oraz ochronę SSRF dla proxy logo.',
      'Odświeżono komponent tarcz drużyn.',
    ],
    itemsEn: [
      'Added league match formats (1v1, 2v2, Mixed) and configurable FREE/PRO account limits.',
      'Added season milestones panel with confetti modal and SSRF guard for logo proxy.',
      'Updated team crest shield rendering.',
    ],
  },
  {
    version: '3.0.0 – 3.0.2',
    date: '2026-12-04',
    kind: 'major',
    titlePl: 'Model tożsamości User 1:1 Player i przejmowanie gości',
    titleEn: 'User 1:1 Player identity model & guest claiming',
    itemsPl: [
      'Powiązano konto użytkownika 1:1 z profilem gracza; gracze kanapowi działają jako goście pod opieką (limit 10 dla FREE).',
      'Dodano przejmowanie i scalanie profili gości (PUSH/PULL) z przeliczeniem historii ELO i 7-dniowym oknem cofnięcia zmian.',
      'Wprowadzono indywidualne aliasy graczy per liga oraz uproszczony ekran powitalny.',
    ],
    itemsEn: [
      'Enforced 1:1 User-to-Player identity; couch players act as managed guests (10 guest limit for FREE).',
      'Added PUSH/PULL guest claiming and profile merging with ELO recalculation and 7-day undo.',
      'Added per-league player aliases and simplified onboarding flow.',
    ],
  },
  {
    version: '2.1.6 – 2.1.7',
    date: '2026-12-03 – 2026-12-04',
    kind: 'patch',
    titlePl: 'Własne ikony SVG i szlifowanie UX',
    titleEn: 'Custom SVG icon system & UX polish',
    itemsPl: [
      'Zastąpiono emoji spójnym systemem własnych ikon SVG (SpodaIconComponent).',
      'Dopracowano układ kart na dashboardzie, ekranie sezonów i w formularzu meczu.',
    ],
    itemsEn: [
      'Replaced emojis with a unified custom SVG icon system (SpodaIconComponent).',
      'Refined layout and spacing across dashboard, seasons, and match modal.',
    ],
  },
  {
    version: '2.1.4 – 2.1.5',
    date: '2026-12-02 – 2026-12-03',
    kind: 'patch',
    titlePl: 'Panel użytkowników i usprawnienia meczów',
    titleEn: 'Admin user management & match UX updates',
    itemsPl: [
      'Rozbudowano panel zarządzania użytkownikami oraz usprawniono dodawanie meczów, statystyki i powiadomienia push.',
    ],
    itemsEn: [
      'Expanded admin user management and improved match entry, stats, and push notifications.',
    ],
  },
  {
    version: '2.1.0 – 2.1.3',
    date: '2026-12-02',
    kind: 'minor',
    titlePl: 'Web Push, dwujęzyczność PL/EN i refaktor sezonu',
    titleEn: 'Web Push, PL/EN localization & season split',
    itemsPl: [
      'Wdrożono powiadomienia Web Push oraz przełącznik języka Polski / English (I18nService).',
      'Wydzielono lekkie podkomponenty tabeli, listy meczów oraz modala dodawania meczu.',
    ],
    itemsEn: [
      'Added Web Push notifications and Polish / English language switcher (I18nService).',
      'Split season view into modular table, matches, and match form modal components.',
    ],
  },
  {
    version: '2.0.0 – 2.0.1',
    date: '2026-12-02',
    kind: 'major',
    titlePl: 'Społeczność, Znajomi, Powiadomienia i Statystyki kariery',
    titleEn: 'Community, Friends, Notifications & Career Stats',
    itemsPl: [
      'Dodano sekcję Znajomi (/friends) oraz centrum powiadomień w nagłówku aplikacji.',
      'Uruchomiono stronę statystyk kariery gracza (/players/:id) i macierz ról/uprawnień.',
      'Skonfigurowano automatyczny backup bazy MongoDB w GitHub Actions.',
    ],
    itemsEn: [
      'Added Friends (/friends) and in-app notification center in the header.',
      'Launched player career stats page (/players/:id) and permissions matrix.',
      'Configured automated MongoDB backups via GitHub Actions.',
    ],
  },
  {
    version: '1.0.0 – 1.0.4',
    date: '2026-12-01 – 2026-12-02',
    kind: 'major',
    titlePl: 'Premiera v1.0: nowy wygląd, motyw i aliasy drużyn',
    titleEn: 'v1.0 Release: redesigned UI, dark mode & team aliases',
    itemsPl: [
      'Nowa oprawa wizualna z przełącznikiem motywu jasny/ciemny, banerem meczowym i dialogami potwierdzeń.',
      'Dodano lokalne aliasy drużyn w lidze (LeagueTeamAlias), szybkie dodawanie drużyn oraz sanityzację danych wejściowych.',
      'Poprawiono wyświetlanie przycisków, etykiet, loadera oraz responsywność mobilną.',
    ],
    itemsEn: [
      'Redesigned UI with light/dark theme toggle, match banner, and confirm dialogs.',
      'Added per-league team aliases (LeagueTeamAlias), quick team modal, and input sanitization.',
      'Fixed button/label visibility, loading indicator, and mobile responsiveness.',
    ],
  },
  {
    version: '0.4.4 – 0.4.7',
    date: '2026-11-30',
    kind: 'patch',
    titlePl: 'Udostępnianie lig i wzmocnienie bezpieczeństwa',
    titleEn: 'League sharing & security hardening',
    itemsPl: [
      'Wdrożono udostępnianie lig kodem/linkiem (/league/share/:code).',
      'Uszczelniono autoryzację, obsługę refresh tokenów oraz kontrolę dostępu do lig.',
    ],
    itemsEn: [
      'Added shareable league invite links and codes (/league/share/:code).',
      'Hardened authentication, refresh token flow, and league access checks.',
    ],
  },
  {
    version: '0.4.1 – 0.4.3',
    date: '2026-11-27',
    kind: 'patch',
    titlePl: 'Uprawnienia ligowe, Profil, Instrukcja i Wiadomości',
    titleEn: 'League roles, Profile, Guide & Support messages',
    itemsPl: [
      'Wprowadzono role w lidze (Owner / Edytor / Gracz), ekran powitalny (/welcome) i instrukcję (/guide).',
      'Dodano profil użytkownika (/profile), powiadomienia Toast, komentarze pod meczami oraz system wiadomości/zgłoszeń (/messages).',
    ],
    itemsEn: [
      'Introduced league RBAC roles, onboarding welcome screen (/welcome), and user guide (/guide).',
      'Added user profile (/profile), Toast alerts, match comments, and support messaging (/messages).',
    ],
  },
  {
    version: '0.4.0',
    date: '2026-11-27',
    kind: 'minor',
    titlePl: 'Stabilizacja PWA, SSE i wykresu pozycji',
    titleEn: 'PWA session, SSE reconnect & bump chart fixes',
    itemsPl: [
      'Poprawiono odnawianie wygasłej sesji PWA, zachęty instalacji i automatyczne wznawianie SSE.',
      'Naprawiono przycinanie wykresu pozycji (bump chart), pola drużyn oraz daty końca sezonu.',
    ],
    itemsEn: [
      'Fixed PWA session expiry handling, install prompt, and SSE reconnect.',
      'Fixed bump chart clipping, team fields, and season endDate handling.',
    ],
  },
  {
    version: '0.3.70 – 0.3.76',
    date: '2026-11-27',
    kind: 'patch',
    titlePl: 'Logowanie Google OAuth2, Java 25 i zabezpieczenia',
    titleEn: 'Google OAuth2 login, Java 25 & security',
    itemsPl: [
      'Dodano logowanie przez Google (OAuth2), refresh tokeny oraz stronę Polityki prywatności (/privacy).',
      'Zaktualizowano backend do Java 25, dodano proxy logo drużyn, RateLimitFilter, nagłówki _headers i endpoint /health.',
    ],
    itemsEn: [
      'Added Google Sign-In (OAuth2), refresh tokens, and Privacy Policy page (/privacy).',
      'Upgraded backend to Java 25, added team logo proxy, RateLimitFilter, _headers, and /health endpoint.',
    ],
  },
  {
    version: '0.3.65 – 0.3.69',
    date: '2026-07-30 – 2026-11-26',
    kind: 'patch',
    titlePl: 'Nowe logo, herby drużyn i rozbudowa panelu admina',
    titleEn: 'New logo, team shields & admin panel split',
    itemsPl: [
      'Odświeżono logo ŚPODA•FC, dodano komponent tarcz/herbów drużyn (team-shield) i skaner logo.',
      'Przebudowano panel admina na osobne widoki i modale graczy oraz drużyn.',
    ],
    itemsEn: [
      'Updated ŚPODA•FC branding, added team-shield component and logo scanner.',
      'Split admin panel into dedicated player and team views with modals.',
    ],
  },
  {
    version: '0.3.0 – 0.3.64',
    date: '2026-07-21 – 2026-07-24',
    kind: 'minor',
    titlePl: 'Strona 404, pełne ikony PWA i automatyzacja CI/CD',
    titleEn: '404 page, full PWA icons & CI/CD automation',
    itemsPl: [
      'Dodano stronę 404, komplet ikon PWA (Android, iOS, Windows) oraz datę startu sezonu.',
      'Skonfigurowano i dopracowano automatyczne wydania produkcyjne (w tym serię buildów technicznych v0.3.7–v0.3.61).',
    ],
    itemsEn: [
      'Added 404 page, full PWA launcher icon set (Android/iOS/Windows), and seasonStartDate support.',
      'Configured and stabilized automated CI/CD release pipelines (including CI iteration builds v0.3.7–v0.3.61).',
    ],
  },
  {
    version: '0.2.0 – 0.2.4',
    date: '2026-07-21',
    kind: 'minor',
    titlePl: 'Nowy widok sezonu i ciekawostki statystyczne (FunFacts)',
    titleEn: 'Season view overhaul & FunFacts',
    itemsPl: [
      'Przebudowano widok sezonu i listy sezonów ligi.',
      'Dodano nowe ciekawostki meczowe (m.in. David & Goliath, Favorite Pair, Bad Luck Partner).',
    ],
    itemsEn: [
      'Redesigned season and league-seasons views.',
      'Added new match FunFacts (including David & Goliath, Favorite Pair, Bad Luck Partner).',
    ],
  },
  {
    version: '0.1.0 – 0.1.4',
    date: '2026-07-20',
    kind: 'minor',
    titlePl: 'Wykres ELO i odświeżanie na żywo (Live SSE)',
    titleEn: 'ELO chart & Live SSE updates',
    itemsPl: [
      'Dodano wykres zmian rankingu ELO oraz strumień zdarzeń Live aktualizujący wyniki bez przeładowania strony.',
    ],
    itemsEn: [
      'Added ELO progression chart and real-time SSE live score updates.',
    ],
  },
  {
    version: '0.0.1 – 0.0.22',
    date: '2026-04-07 – 2026-07-20',
    kind: 'minor',
    titlePl: 'Pierwsze wdrożenie MVP aplikacji ŚPODA•FC',
    titleEn: 'Initial ŚPODA•FC MVP launch',
    itemsPl: [
      'Uruchomiono podstawę aplikacji (Spring Boot + MongoDB + Angular): logowanie JWT, ligi, sezony, drużyny, gracze, tabela i mecze.',
      'Wdrożono ranking ELO, kolejki i frekwencję (Matchweek), system matchmakingu, statystyki z FunFacts, awatary, tryb PWA, widok Live Read-Only oraz kody QR.',
      'Skonfigurowano automatyczne wdrożenia na Railway (backend) i Cloudflare (frontend).',
    ],
    itemsEn: [
      'Built core MVP (Spring Boot + MongoDB + Angular): JWT auth, leagues, seasons, teams, players, standings, and matches.',
      'Added ELO ratings, matchweek attendance, matchmaking engine, stats & FunFacts, avatars, PWA, read-only Live view, and QR codes.',
      'Set up automated deployments to Railway (backend) and Cloudflare (frontend).',
    ],
  },
];
