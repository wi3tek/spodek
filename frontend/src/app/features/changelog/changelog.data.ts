export type ReleaseKind = 'major' | 'minor';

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
    version: '4.2',
    date: '2026-12-15 – 2026-12-16',
    kind: 'minor',
    titlePl: 'Świąteczny klimat, odświeżony dashboard i dopracowany profil',
    titleEn: 'Holiday theme, refreshed dashboard & profile improvements',
    itemsPl: [
      'Dodano świąteczne dekoracje w aplikacji oraz odświeżono wygląd awatarów graczy.',
      'Przeprojektowano ekran główny (dashboard), widok sezonów, panel meczów, wybór graczy oraz powiadomienia.',
      'Usprawniono zarządzanie profilem, znajomymi, gośćmi i przejmowaniem kont graczy.',
      'Poprawiono szybkość ładowania awatarów, herbów drużyn oraz stabilność widoków pucharowych.',
    ],
    itemsEn: [
      'Added festive holiday decorations and refreshed player avatar styling.',
      'Redesigned the dashboard, seasons list, matches panel, player picker, and toast notifications.',
      'Improved profile management, friends, managed guests, and account claiming flows.',
      'Enhanced loading of avatars and team crests, plus cup view stability fixes.',
    ],
  },
  {
    version: '4.1',
    date: '2026-12-15',
    kind: 'minor',
    titlePl: 'Rozbudowane statystyki kariery i nowy profil gracza',
    titleEn: 'Expanded career stats & redesigned player profile',
    itemsPl: [
      'Mocno rozbudowano statystyki kariery, profil gracza oraz tabele sezonu i wszechczasów.',
      'Odświeżono ekran profilu użytkownika, ekran powitalny oraz okna tworzenia pucharu i przejmowania gości.',
      'Ulepszono dobór par meczowych, lepiej uwzględniając historię wspólnych spotkań i balans sił.',
    ],
    itemsEn: [
      'Significantly expanded career stats, player profiles, season standings, and the all-time table.',
      'Refreshed the user profile, welcome screen, cup creation modal, and guest claiming dialogs.',
      'Improved matchmaking to better factor in match history and team balance.',
    ],
  },
  {
    version: '4.0',
    date: '2026-12-14',
    kind: 'major',
    titlePl: 'Katalog drużyn, nowe modale i Historia wersji',
    titleEn: 'Team catalog, new modals & Version History',
    itemsPl: [
      'Wprowadzono katalog krajów i drużyn oraz wygodniejsze okna tworzenia sezonu i dodawania graczy.',
      'Dodano poradnik „Jak działa ELO?” wyjaśniający zasady naliczania punktów rankingowych.',
      'Uruchomiono stronę Historii wersji (Changelog) dostępną z poziomu aplikacji.',
      'Usprawniono dobór par meczowych, losowanie grup na żywo oraz stabilność odświeżania wyników.',
    ],
    itemsEn: [
      'Introduced a country and team catalog along with dedicated modals for creating seasons and adding players.',
      'Added a "How ELO works?" guide explaining how rating points are calculated.',
      'Launched the in-app Version History (Changelog) page.',
      'Improved matchmaking fairness, live cup group draws, and real-time score stability.',
    ],
  },
  {
    version: '3.5',
    date: '2026-12-14',
    kind: 'minor',
    titlePl: 'Losowanie grup pucharu na żywo',
    titleEn: 'Live cup group draw',
    itemsPl: [
      'Dodano panel losowania grup pucharu na żywo, pozwalający śledzić podział drużyn w czasie rzeczywistym.',
      'Uporządkowano widok historii zmian rankingu ELO oraz ustawień ligi.',
    ],
    itemsEn: [
      'Added a live cup group draw panel to follow group assignments in real time.',
      'Streamlined ELO rating history and league format settings.',
    ],
  },
  {
    version: '3.4',
    date: '2026-12-10 – 2026-12-13',
    kind: 'minor',
    titlePl: 'Tabela wszechczasów i podpowiedzi do komentarzy',
    titleEn: 'All-time league table & commentary insights',
    itemsPl: [
      'Dodano tabelę wszechczasów zbierającą wyniki i statystyki ze wszystkich sezonów w lidze.',
      'Wprowadzono podpowiedzi statystyczne przy dodawaniu komentarzy meczowych oraz możliwość przeliczania historycznego ELO.',
      'Przebudowano formularz tworzenia pucharu i poprawiono wyświetlanie harmonogramu oraz drabinki.',
    ],
    itemsEn: [
      'Added an all-time league table aggregating results and stats across every season.',
      'Introduced stat insights for match comments and historical ELO recalculation.',
      'Refactored the cup creation form and fixed schedule and knockout bracket display.',
    ],
  },
  {
    version: '3.3',
    date: '2026-12-08 – 2026-12-10',
    kind: 'minor',
    titlePl: 'Automatyczny terminarz Pucharu i koronacja mistrza',
    titleEn: 'Automatic Cup schedule & champion celebration',
    itemsPl: [
      'Wdrożono automatyczne generowanie terminarza fazy grupowej i pucharowej.',
      'Dodano baner mistrza pucharu z animacją konfetti oraz lepsze wsparcie podglądu na żywo.',
      'Wprowadzono serię poprawek stabilności w drabince, fazie grupowej, wyborze graczy i kamieniach milowych.',
    ],
    itemsEn: [
      'Added automatic scheduling for both group and knockout stages.',
      'Introduced a cup champion celebration banner with confetti and improved Live view support.',
      'Delivered a series of stability fixes across brackets, group tables, player selection, and milestones.',
    ],
  },
  {
    version: '3.2',
    date: '2026-12-08',
    kind: 'minor',
    titlePl: 'Tryb Pucharu',
    titleEn: 'Cup tournament mode',
    itemsPl: [
      'Wprowadzono rozgrywki pucharowe z fazą grupową, tabelami grup oraz drabinką pucharową.',
      'Zintegrowano mecze pucharowe z rankingiem ELO i statystykami graczy.',
    ],
    itemsEn: [
      'Launched cup tournaments featuring group stages, group standings, and knockout brackets.',
      'Integrated cup matches with ELO ratings and player statistics.',
    ],
  },
  {
    version: '3.1',
    date: '2026-12-07',
    kind: 'minor',
    titlePl: 'Formaty ligowe i kamienie milowe sezonu',
    titleEn: 'League formats & season milestones',
    itemsPl: [
      'Dodano wybór formatu rozgrywek w lidze (1v1, 2v2, Mieszany) oraz przejrzyste limity kont FREE i PRO.',
      'Wdrożono panel kamieni milowych sezonu z animacją konfetti po osiągnięciu ważnych wyników.',
      'Odświeżono wygląd tarcz i herbów drużyn.',
    ],
    itemsEn: [
      'Added league match formats (1v1, 2v2, Mixed) and clear FREE/PRO account limits.',
      'Introduced a season milestones panel with confetti celebrations for key achievements.',
      'Refreshed team crest and shield visuals.',
    ],
  },
  {
    version: '3.0',
    date: '2026-12-04',
    kind: 'major',
    titlePl: 'Nowy system kont graczy i przejmowanie gości',
    titleEn: 'Unified player accounts & guest claiming',
    itemsPl: [
      'Każde konto użytkownika jest teraz bezpośrednio powiązane z jednym profilem gracza, a gracze kanapowi działają jako goście pod opieką.',
      'Dodano możliwość przejmowania i łączenia profili gości z pełnym przeliczeniem historii ELO oraz 7-dniowym oknem na cofnięcie zmian.',
      'Wprowadzono indywidualne ksywki (aliasy) graczy w ramach konkretnych lig oraz prostszy ekran powitalny.',
    ],
    itemsEn: [
      'Each user account is now linked 1:1 with a player profile, while couch players work as managed guests.',
      'Added guest profile claiming and merging with full ELO history recalculation and a 7-day undo window.',
      'Introduced per-league player aliases and a streamlined onboarding experience.',
    ],
  },
  {
    version: '2.1',
    date: '2026-12-02 – 2026-12-04',
    kind: 'minor',
    titlePl: 'Powiadomienia Push, wersja angielska i nowe ikony',
    titleEn: 'Push notifications, English language & custom icons',
    itemsPl: [
      'Wdrożono powiadomienia Push w przeglądarce oraz przełącznik języka Polski / English.',
      'Zastąpiono systemowe emoji spójnym zestawem własnych ikon w całej aplikacji.',
      'Dopracowano układ kart na dashboardzie, ekranie sezonów oraz w formularzu dodawania meczu.',
    ],
    itemsEn: [
      'Launched browser Push notifications and a Polish / English language switcher.',
      'Replaced system emojis with a unified custom icon set across the app.',
      'Polished layouts across the dashboard, seasons view, and match entry form.',
    ],
  },
  {
    version: '2.0',
    date: '2026-12-02',
    kind: 'major',
    titlePl: 'Znajomi, centrum powiadomień i statystyki kariery',
    titleEn: 'Friends, notification center & career stats',
    itemsPl: [
      'Dodano sekcję Znajomi oraz centrum powiadomień w górnym pasku aplikacji.',
      'Uruchomiono stronę statystyk kariery gracza podsumowującą występy we wszystkich rozgrywkach.',
      'Wprowadzono czytelny system ról i uprawnień w lidze oraz automatyczne kopie zapasowe danych.',
    ],
    itemsEn: [
      'Added the Friends section and an in-app notification center in the header.',
      'Launched the player career stats page summarizing performance across all competitions.',
      'Introduced a clear league roles and permissions system along with automated data backups.',
    ],
  },
  {
    version: '1.0',
    date: '2026-12-01 – 2026-12-02',
    kind: 'major',
    titlePl: 'Premiera v1.0: nowy wygląd, tryb ciemny i aliasy drużyn',
    titleEn: 'v1.0 Launch: redesigned UI, dark mode & team aliases',
    itemsPl: [
      'Odświeżono całą oprawę wizualną aplikacji i dodano przełącznik motywu jasny / ciemny.',
      'Wprowadzono baner meczowy, własne nazwy drużyn w obrębie ligi oraz szybkie dodawanie nowych zespołów.',
      'Poprawiono czytelność przycisków, etykiet oraz wygodę korzystania na telefonach.',
    ],
    itemsEn: [
      'Completely refreshed the visual design and added a light / dark theme toggle.',
      'Introduced the match banner, custom per-league team names, and quick team creation.',
      'Improved button readability, labels, and mobile responsiveness.',
    ],
  },
  {
    version: '0.4',
    date: '2026-11-27 – 2026-11-30',
    kind: 'minor',
    titlePl: 'Udostępnianie lig, role, profil i komentarze',
    titleEn: 'League sharing, roles, profile & comments',
    itemsPl: [
      'Wdrożono zapraszanie do lig za pomocą krótkiego kodu lub linku.',
      'Dodano role w lidze (Właściciel / Edytor / Gracz), profil użytkownika, instrukcję obsługi, komentarze pod meczami i formularz zgłoszeń.',
      'Poprawiono działanie aplikacji zainstalowanej na telefonie (PWA), wykres pozycji oraz automatyczne wznawianie połączenia na żywo.',
    ],
    itemsEn: [
      'Added league invitations via shareable links and short codes.',
      'Introduced league roles (Owner / Editor / Player), user profiles, a user guide, match comments, and support messaging.',
      'Improved installed app (PWA) session handling, position charts, and automatic live-view reconnection.',
    ],
  },
  {
    version: '0.3',
    date: '2026-07-21 – 2026-11-27',
    kind: 'minor',
    titlePl: 'Logowanie Google, nowe logo i herby drużyn',
    titleEn: 'Google Sign-In, new branding & team shields',
    itemsPl: [
      'Dodano szybkie logowanie przez konto Google oraz stronę Polityki prywatności.',
      'Odświeżono logo ŚPODA•FC, wprowadzono herby drużyn oraz komplet ikon aplikacji na Androida, iOS i Windows.',
      'Dodano stronę 404, obsługę daty startu sezonu oraz wygodniejsze zarządzanie graczami i drużynami.',
    ],
    itemsEn: [
      'Added one-click Google Sign-In and a Privacy Policy page.',
      'Updated ŚPODA•FC branding, introduced team crests, and added full app icons for Android, iOS, and Windows.',
      'Added a 404 page, season start dates, and improved player and team management.',
    ],
  },
  {
    version: '0.2',
    date: '2026-07-21',
    kind: 'minor',
    titlePl: 'Nowy widok sezonu i ciekawostki meczowe',
    titleEn: 'Season view overhaul & match FunFacts',
    itemsPl: [
      'Przebudowano widok sezonu oraz listę sezonów w lidze.',
      'Dodano ciekawostki statystyczne po meczach (m.in. Dawid i Goliat, Ulubiona para, Pechowy partner).',
    ],
    itemsEn: [
      'Redesigned the season view and league seasons list.',
      'Added post-match FunFacts (including David & Goliath, Favorite Pair, and Bad Luck Partner).',
    ],
  },
  {
    version: '0.1',
    date: '2026-07-20',
    kind: 'minor',
    titlePl: 'Wykres ELO i wyniki na żywo',
    titleEn: 'ELO chart & live score updates',
    itemsPl: [
      'Dodano wykres zmian rankingu ELO w trakcie sezonu.',
      'Wprowadzono odświeżanie wyników na żywo bez konieczności przeładowywania strony.',
    ],
    itemsEn: [
      'Added an ELO rating progression chart throughout the season.',
      'Introduced real-time live score updates without needing to refresh the page.',
    ],
  },
  {
    version: '0.0',
    date: '2026-04-07 – 2026-07-20',
    kind: 'minor',
    titlePl: 'Start aplikacji ŚPODA•FC',
    titleEn: 'Initial ŚPODA•FC launch',
    itemsPl: [
      'Uruchomiono pierwszą wersję aplikacji: ligi, sezony, drużyny, graczy, tabelę i zapisywanie meczów.',
      'Wdrożono ranking ELO, frekwencję w kolejkach, dobieranie par meczowych, statystyki, awatary, kody QR oraz tryb podglądu na żywo.',
    ],
    itemsEn: [
      'Launched the first version of the app: leagues, seasons, teams, players, standings, and match tracking.',
      'Included ELO ratings, matchweek attendance, matchmaking, stats, avatars, QR codes, and read-only Live view.',
    ],
  },
];
