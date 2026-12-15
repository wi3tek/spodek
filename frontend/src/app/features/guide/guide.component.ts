import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { HeaderService } from '../../core/services/header.service';
import { AuthService } from '../../core/services/auth.service';
import { I18nService } from '../../core/services/i18n.service';
import { PermissionsMatrixComponent } from '../../shared/components/permissions-matrix/permissions-matrix.component';
import { SpodaIconComponent } from '../../shared/components/spoda-icon/spoda-icon.component';
import { APP_VERSION } from '../../core/constants/app-version';

@Component({
  selector: 'app-guide',
  standalone: true,
  imports: [CommonModule, RouterLink, PermissionsMatrixComponent, SpodaIconComponent],
  template: `
    <div class="guide-page" [class.no-header]="!authService.isTokenValid()">
      <div class="guide-card">
        <div class="guide-header">
          <div>
            <h1>
              <app-spoda-icon name="book" [size]="22" /> {{ i18n.pick('Jak korzystać ze ŚPODA•FC', 'How to use ŚPODA•FC') }}
              <a
                class="guide-version"
                routerLink="/changelog"
                [title]="i18n.pick('Zobacz historię wersji', 'View version history')"
              >
                v{{ appVersion }}
                <app-spoda-icon name="info" [size]="12" />
              </a>
            </h1>
            <p class="lead">
              {{ i18n.pick(
                'Śpodowski przewodnik po wirtualnej murawie — od szybkiego meczu na kanapie po własne ligi, ELO i statystyki.',
                'A short, simple guide to app features — from a quick couch match to custom leagues and stats.'
              ) }}
            </p>
          </div>
          <a class="btn btn--secondary btn--sm" [routerLink]="authService.isTokenValid() ? '/dashboard' : '/login'">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M15 18l-6-6 6-6"/>
            </svg>
            {{ i18n.t('common.back') }}
          </a>
        </div>

        @if (i18n.lang() === 'en') {
          <div class="guide-grid">
            <section class="guide-block">
              <h2>1. First sign-in &amp; claiming a guest profile</h2>
              <p>
                Not every couch player needs an account right away — matches can be recorded for
                <strong>guests</strong> managed by a league host. When a friend signs in with Google:
              </p>
              <ul>
                <li>
                  <strong>New account:</strong> after completing the welcome screen, your account is
                  ready right away. Your own 1:1 player profile is created when you join a league,
                  enter a match, or set up your profile in <strong><app-spoda-icon name="user" [size]="14" /> Profile</strong>.
                </li>
                <li>
                  <strong>Played as a guest before?</strong> Add the friend who manages your guest
                  profile in <strong><app-spoda-icon name="users" [size]="14" /> Friends</strong>.
                  Either your friend can hand the profile over (<strong>Assign user</strong>), or you
                  can request to claim it from their guest list in <strong>Profile</strong> — your
                  historical matches and ELO will link to your account.
                </li>
                <li>
                  <strong>Undo window (7 days):</strong> if a wrong profile was claimed, the merge can be
                  undone within <strong>7 days</strong> from the profile/claims view.
                </li>
              </ul>
            </section>

            <section class="guide-block">
              <h2>2. Roles &amp; account plans</h2>
              <ul>
                <li>
                  <strong>Pending</strong> — a brand-new account before finishing the welcome screen;
                  confirming unlocks full user access right away.
                </li>
                <li>
                  <strong>User (FREE / PRO)</strong> — can organize leagues and seasons, invite
                  friends, comment on active matches, and optionally link <strong>1 own 1:1 player profile</strong>
                  (you can also run leagues solely for guests without playing yourself). Limits on
                  owned leagues, seasons, squad size, managed guests, editors, and daily matches
                  depend on your plan (see the table below).
                </li>
                <li>
                  <strong>League Owner &amp; Season Editor</strong> — the League Owner manages league
                  settings (name, logo, privacy, format: <code>1v1</code>, <code>2v2</code>, or <code>Mixed</code>)
                  and seasons. In season settings, they can assign <strong>Season Editors</strong> to
                  enter and edit couch matches.
                </li>
                <li>
                  <strong>Administrator</strong> — a purely technical moderation role separated from
                  gameplay and private leagues.
                </li>
              </ul>
            </section>

            <section class="guide-block">
              <h2>3. Privacy, squads &amp; following leagues</h2>
              <p>
                Every league can be <strong>Private</strong> (visible only to the owner, editors,
                squad members, and invited viewers) or <strong>Public</strong>. Public leagues appear
                on every signed-in user's Dashboard — click <strong><app-spoda-icon name="star" [size]="14" /> Follow</strong>
                or join via an 8-character share code to keep them handy.
              </p>
              <p>
                Each league maintains its own <strong>squad list</strong> — match selectors show league
                participants and your own guests, and registered friends can be added straight from a
                league or match modal.
              </p>
            </section>

            <section class="guide-block">
              <h2>4. Running a season, safe match edits &amp; Live mode</h2>
              <ul>
                <li>
                  <strong>Matchweeks, formats &amp; draw</strong> — select present players before
                  drawing lineups (<code>1v1</code> enforces 1v1, <code>2v2</code> enforces 2v2, and
                  <code>Mixed</code> allows flexible formats). The matchmaking helper balances pairs.
                </li>
                <li>
                  <strong>Safe match editing</strong> — changes to scores, assists, cards, and lineups
                  are saved explicitly with the <strong>Save</strong> button (with a warning before
                  leaving unsaved changes). You can use <strong>Swap player</strong> to replace someone
                  while keeping their goals and cards, and deleting a player with recorded stats asks
                  for confirmation.
                </li>
                <li>
                  <strong>Live Mode (Kiosk Mode)</strong> — every season has an 8-character live code
                  and QR code. Anyone without signing in can follow matches, standings, stats, and
                  <strong>Milestones</strong> live under <em>Follow Live</em>.
                </li>
              </ul>
            </section>

            <section class="guide-block">
              <h2>5. ELO ranking, standings, trophies &amp; Milestones</h2>
              <ul>
                <li>
                  <strong>League ELO &amp; Mixed note:</strong> ELO is calculated independently inside
                  each league. In <code>Mixed</code> leagues (mixing <code>1v1</code> and <code>2v2</code>),
                  ELO is marked with <code>*</code> to note higher rating volatility.
                </li>
                <li>
                  <strong>Minimum matches &amp; trophies:</strong> when a season sets a minimum match
                  count, players below the threshold are marked with <code>(!)</code> (and grouped
                  grayed out at the bottom once the season finishes). Finished season titles (🏆) and
                  placements appear on each player's career page.
                </li>
                <li>
                  <strong>Milestones &amp; Live Confetti:</strong> the <strong>Milestones</strong> tab
                  tracks approaching round thresholds (10–1000 matches, wins, goals, assists),
                  active streaks, and debut anniversaries — hitting a milestone triggers a celebratory
                  confetti popup both in the season view and in Live Mode.
                </li>
                <li>
                  <strong>Individual stats date:</strong> all detailed individual player statistics
                  (goals, assists, cards, streaks) are tracked from the configured start date noted on
                  player career views.
                </li>
              </ul>
            </section>

            <section class="guide-block">
              <h2>6. Player identity (1:1), guests &amp; friends</h2>
              <ul>
                <li>
                  <strong>One account = one player:</strong> your account links 1:1 to a single
                  player profile (synchronized with your unique account name), and you can set a custom
                  <strong>league nickname</strong> (<code>leagueAlias</code>) per league. Player
                  entities are never deleted so historical matches and ELO remain intact — if an
                  account is deleted, its profile becomes a guest again.
                </li>
                <li>
                  <strong>Managing guests:</strong> in <strong><app-spoda-icon name="user" [size]="14" /> Profile</strong>
                  you manage couch guests within your plan limit (inherited guests from deleted
                  accounts do not count toward your limit). Use <strong>Assign user</strong> to hand a
                  guest over to a friend's account, or <strong>Manager</strong> to transfer guest
                  management to another friend.
                </li>
                <li>
                  <strong>Friends &amp; notifications:</strong> invite league players as friends in
                  <strong><app-spoda-icon name="users" [size]="14" /> Friends</strong>. The bell
                  <app-spoda-icon name="bell" [size]="14" /> (and optional Push notifications) informs
                  you about invites, matches, guest transfers, and league milestones.
                </li>
              </ul>
            </section>
          </div>
        } @else {
          <div class="guide-grid">
            <section class="guide-block">
              <h2>1. Pierwsze logowanie i przejęcie profilu</h2>
              <p>
                Nie każdy gracz na kanapie musi od razu zakładać konto — mecze można zapisywać na
                <strong>gości</strong> zarządzanych przez gospodarza ligi. Kiedy znajomy zaloguje się przez Google:
              </p>
              <ul>
                <li>
                  <strong>Nowe konto:</strong> po przejściu ekranu powitalnego konto jest od razu
                  aktywne. Twój własny profil gracza 1:1 utworzy się w momencie dołączenia do ligi,
                  pierwszego meczu lub w zakładce <strong><app-spoda-icon name="user" [size]="14" /> Profil</strong>.
                </li>
                <li>
                  <strong>Grałeś wcześniej jako gość?</strong> Dodaj do znajomych osobę, która opiekuje
                  się Twoim profilem gościa w zakładce <strong><app-spoda-icon name="users" [size]="14" /> Znajomi</strong>.
                  Opiekun może przekazać Ci profil przyciskiem <strong>Oddaj graczowi</strong> albo sam
                  możesz wysłać prośbę o przejęcie z listy jego gości w <strong>Profilu</strong> —
                  historia meczów i ELO zostaną scalone z Twoim kontem.
                </li>
                <li>
                  <strong>Okno cofnięcia (7 dni):</strong> w razie pomyłki przejęcie i scalenie profilu
                  można cofnąć przez <strong>7 dni</strong> w widoku profilu / przejęć.
                </li>
              </ul>
            </section>

            <section class="guide-block">
              <h2>2. Role i plany konta</h2>
              <ul>
                <li>
                  <strong>Oczekujący</strong> — świeże konto tuż przed zatwierdzeniem ekranu
                  powitalnego; po kliknięciu startu od razu staje się pełnym Użytkownikiem.
                </li>
                <li>
                  <strong>Użytkownik (FREE / PRO)</strong> — może zakładać własne ligi i sezony,
                  komentować aktywne mecze, zapraszać znajomych oraz opcjonalnie posiadać
                  <strong>1 własny profil gracza (1:1)</strong> (możesz też być wyłącznie organizatorem
                  dla gości i nie psuć sobie statystyk). Limity lig, sezonów, składu, gości, edytorów i
                  dziennej liczby meczów zależą od planu (tabela poniżej).
                </li>
                <li>
                  <strong>Właściciel ligi &amp; Edytor sezonu</strong> — właściciel ligi zarządza nią
                  w pełni (nazwa, logo, prywatność, format <code>1v1</code> / <code>2v2</code> / <code>Mieszany</code>,
                  sezony). W ustawieniach sezonu może też wskazać <strong>Edytorów sezonu</strong>,
                  którzy dodają i edytują mecze z kanapy.
                </li>
                <li>
                  <strong>Administrator</strong> — rola czysto techniczna (moderacja, słownik drużyn,
                  zgłoszenia), odseparowana od rozgrywki i prywatnych lig.
                </li>
              </ul>
            </section>

            <section class="guide-block">
              <h2>3. Prywatność, składy ligi i obserwowanie</h2>
              <p>
                Każda liga może być <strong>Prywatna</strong> (widoczna wyłącznie dla właściciela,
                edytorów, uczestników i osób z zaproszeniem — pełna konspiracja) albo <strong>Publiczna</strong>. Ligi
                publiczne pojawiają się na Dashboardzie każdego zalogowanego użytkownika — kliknij
                <strong><app-spoda-icon name="star" [size]="14" /> Obserwuj</strong> lub dołącz
                8-znakowym kodem, aby mieć je pod ręką.
              </p>
              <p>
                Każda liga korzysta z własnego składu uczestników — w meczach widzisz graczy danej
                ligi oraz swoich gości, a zarejestrowanego znajomego możesz dopisać bezpośrednio w
                widoku ligi lub formularza meczu.
              </p>
            </section>

            <section class="guide-block">
              <h2>4. Prowadzenie sezonu, bezpieczna edycja meczu i tryb Live</h2>
              <ul>
                <li>
                  <strong>Kolejki, formaty i losowanie</strong> — przed losowaniem par wybierz obecnych
                  graczy na kanapie. Liga wymusza format <code>1v1</code>, <code>2v2</code> lub
                  dopuszcza grę <code>Mieszaną</code>, a algorytm podpowiada zbalansowane składy.
                </li>
                <li>
                  <strong>Bezpieczna edycja meczu</strong> — zmiany bramek, asyst, kartek i składów
                  zapisujesz jawnie przyciskiem <strong>Zapisz</strong> (z ostrzeżeniem przy wyjściu
                  bez zapisu). Opcja <strong>Zamień gracza</strong> podmienia zawodnika z
                  przeniesieniem jego bramek i kartek, a usunięcie gracza ze statystykami wymaga
                  potwierdzenia.
                </li>
                <li>
                  <strong>Tryb Live (Kiosk Mode)</strong> — każdy sezon ma swój 8-znakowy kod i kod
                  QR. Osoby bez logowania mogą wpisać go w zakładce <em>Śledź wyniki</em> na ekranie
                  logowania i oglądać mecze, tabelę, statystyki oraz <strong>Jubileusze</strong> na żywo.
                </li>
              </ul>
            </section>

            <section class="guide-block">
              <h2>5. Ranking ELO, klasyfikacja, trofea i Jubileusze</h2>
              <ul>
                <li>
                  <strong>ELO w lidze i format Mieszany:</strong> ranking ELO liczy się niezależnie w
                  każdej lidze. W ligach o formacie <code>Mieszanym</code> (łączenie <code>1v1</code> i
                  <code>2v2</code>) przy ELO widnieje gwiazdka <code>*</code> oznaczająca większą
                  chwiejność rankingu.
                </li>
                <li>
                  <strong>Minimum meczów i trofea kariery:</strong> jeśli sezon ma ustalone minimum
                  meczów, gracze poniżej progu są oznaczeni ikonką <code>(!)</code> (a po zakończeniu
                  sezonu trafiają wyszarzeni na dół tabeli). Zakończone sezony wyłaniają mistrzostwa (🏆)
                  widoczne na karcie kariery zawodnika.
                </li>
                <li>
                  <strong>Jubileusze i Confetti LIVE:</strong> zakładka <strong>Jubileusze</strong>
                  pokazuje zbliżające się progi (10–1000 meczów, wygranych, goli i asyst), aktywne
                  serie oraz rocznice w lidze. Osiągnięcie jubileuszu wyzwala okienko z animacją
                  confetti zarówno w widoku sezonu, jak i w transmisji LIVE.
                </li>
                <li>
                  <strong>Data statystyk indywidualnych:</strong> wszystkie szczegółowe statystyki
                  indywidualne gracza (gole, asysty, kartki, serie) są liczone od daty wskazanej na
                  widoku kariery i karty gracza.
                </li>
              </ul>
            </section>

            <section class="guide-block">
              <h2>6. Tożsamość gracza (1:1), goście i znajomi</h2>
              <ul>
                <li>
                  <strong>1 konto = 1 profil gracza:</strong> konto łączy się 1:1 z jednym profilem
                  gracza (zsynchronizowanym z unikalną nazwą konta), a w każdej lidze możesz dodatkowo
                  ustawić osobny <strong>pseudonim ligowy</strong> (<code>leagueAlias</code>). Encji
                  gracza nigdy nie usuwamy — nawet po usunięciu konta profil wraca jako gość, aby
                  zachować spójność historii i ELO.
                </li>
                <li>
                  <strong>Zarządzanie gośćmi:</strong> w zakładce <strong><app-spoda-icon name="user" [size]="14" /> Profil</strong>
                  widzisz swoich gości w ramach limitu planu (odziedziczeni goście nie zużywają limitu).
                  Przycisk <strong>Oddaj graczowi</strong> zamienia gościa w profil konta znajomego, a
                  <strong>Zmień opiekuna</strong> przekazuje zarządzanie gościem innemu znajomemu.
                </li>
                <li>
                  <strong>Znajomi i powiadomienia:</strong> zapraszaj graczy z lig do znajomych w
                  zakładce <strong><app-spoda-icon name="users" [size]="14" /> Znajomi</strong>. Dzwoneczek
                  <app-spoda-icon name="bell" [size]="14" /> (oraz opcjonalne powiadomienia Push)
                  informuje na żywo o zaproszeniach, nowych meczach, przekazaniu opieki i jubileuszach.
                </li>
              </ul>
            </section>
          </div>
        }

        <section class="guide-block guide-matrix-block">
          <h2><app-spoda-icon name="shield" [size]="18" /> {{ i18n.pick('Macierz uprawnień', 'Permissions Matrix') }}</h2>
          <p>
            {{ i18n.pick(
              'Poniżej sprawdzisz dokładnie, jakie operacje może wykonywać każda z ról i każdy plan konta w systemie.',
              'Below you can check the exact actions and limits available for each role and account plan.'
            ) }}
          </p>
          <app-permissions-matrix />
        </section>
      </div>
    </div>
  `,
  styles: [
    `
      .guide-page {
        max-width: 1000px;
        margin: 0 auto;
        padding: calc(var(--header-height) + 20px) 16px 90px;
      }
      .guide-page.no-header {
        padding-top: 24px;
      }
      .guide-card {
        background: var(--card-bg, #ffffff);
        border: 1px solid var(--border-color, #e2e8f0);
        border-radius: 16px;
        padding: 24px;
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.05);
      }
      .guide-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 16px;
        border-bottom: 2px dashed var(--border-color, #e2e8f0);
        padding-bottom: 16px;
        margin-bottom: 22px;
        flex-wrap: wrap;
      }
      h1 {
        margin: 0 0 6px;
        font-size: 1.45rem;
        color: var(--heading-color);
        display: inline-flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      .lead {
        margin: 0;
        color: var(--text-muted);
        font-size: 0.95rem;
      }
      .guide-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
        gap: 16px;
      }
      .guide-block {
        background: var(--surface-bg, #f8fafc);
        border: 1px solid var(--border-color, #e2e8f0);
        border-radius: 12px;
        padding: 16px 18px;
      }
      .guide-matrix-block {
        margin-top: 18px;
        display: flex;
        flex-direction: column;
        gap: 12px;

        h2 {
          display: inline-flex;
          align-items: center;
          gap: 7px;
        }
      }
      @media (max-width: 600px) {
        .guide-page {
          padding: calc(var(--header-height) + 12px) 10px 76px;
        }
        .guide-card {
          padding: 14px;
          border-radius: var(--radius-md, 14px);
        }
        .guide-header {
          padding-bottom: 12px;
          margin-bottom: 14px;
        }
        .guide-grid {
          grid-template-columns: minmax(0, 1fr);
          margin: 0 -14px;
          gap: 6px;
          padding: 6px 0;
          background: var(--surface-bg, #f8fafc);
          border-top: 1px solid var(--border-color, #e2e8f0);
          border-bottom: 1px solid var(--border-color, #e2e8f0);
        }
        .guide-block {
          background: var(--card-bg, #ffffff);
          border: none;
          border-top: 1px solid var(--border-color, #e2e8f0);
          border-bottom: 1px solid var(--border-color, #e2e8f0);
          border-radius: 0;
          padding: 14px;
        }
        .guide-matrix-block {
          background: transparent;
          border: none;
          margin-top: 14px;
          padding: 0;
        }
      }
      .guide-matrix-block p {
        margin: 0;
      }
      .guide-version {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        margin-left: 8px;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 0.74rem;
        font-weight: 700;
        vertical-align: middle;
        background: var(--surface-bg, #f8fafc);
        border: 1px solid var(--border-color, #e2e8f0);
        color: var(--text-muted);
        text-decoration: none;
        transition: border-color 0.15s ease, color 0.15s ease;

        &:hover {
          border-color: var(--accent-gold, #d97706);
          color: var(--accent-gold, #d97706);
        }
      }
      h2 {
        margin: 0 0 10px;
        font-size: 1.05rem;
        color: var(--heading-color);
      }
      p,
      li {
        color: var(--text-dark, #334155);
        font-size: 0.9rem;
        line-height: 1.5;
      }
      ul {
        margin: 8px 0 0;
        padding-left: 18px;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
    `,
  ],
})
export class GuideComponent implements OnInit {
  readonly appVersion = APP_VERSION;
  public authService = inject(AuthService);
  public i18n = inject(I18nService);
  private headerService = inject(HeaderService);

  ngOnInit() {
    this.headerService.setState({
      title: this.i18n.pick('Instrukcja obsługi', 'User Guide'),
      backLink: this.authService.isTokenValid() ? '/dashboard' : '/login',
      backText: this.i18n.t('common.back'),
      isReadOnly: !this.authService.isTokenValid(),
      isVisible: this.authService.isTokenValid(),
    });
  }
}
