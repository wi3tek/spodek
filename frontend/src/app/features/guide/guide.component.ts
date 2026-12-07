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
              <span class="guide-version">v{{ appVersion }}</span>
            </h1>
            <p class="lead">
              {{ i18n.pick(
                'Krótki i prosty przewodnik po funkcjach aplikacji — od szybkiego meczu na kanapie po własne ligi i statystyki.',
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
                <strong>guests</strong> managed by the league host. When a friend signs in with Google:
              </p>
              <ul>
                <li>
                  <strong>New account:</strong> after completing the welcome screen, your account is
                  ready right away. Your own 1:1 player profile is created when you join a league or
                  enter a match.
                </li>
                <li>
                  <strong>Played as a guest before?</strong> Add the friend who manages your guest
                  profile in <strong><app-spoda-icon name="users" [size]="14" /> Friends</strong>.
                  Either your friend can send you the guest profile (<strong>PUSH</strong>), or you
                  can request to claim it from their guest list in <strong>Profile</strong> (<strong>PULL</strong>) —
                  your historical matches and ELO will merge into your account.
                </li>
                <li>
                  <strong>Undo window:</strong> if a wrong profile was claimed, the merge can be
                  undone within <strong>7 days</strong> from the profile/claims view.
                </li>
              </ul>
            </section>

            <section class="guide-block">
              <h2>2. Roles &amp; account plans</h2>
              <ul>
                <li>
                  <strong>Pending</strong> — account awaiting verification; can browse public leagues
                  and add them to followed leagues.
                </li>
                <li>
                  <strong>Player (FREE Account)</strong> — can create
                  <strong>1 own player</strong>, comment on active matches, invite friends, and play
                  in any number of other people's leagues.
                </li>
                <li>
                  <strong>PRO Account</strong> — unlimited own players plus the ability to create custom
                  leagues and run seasons.
                </li>
                <li>
                  <strong>League Owner &amp; Season Editor</strong> — the League Owner manages the
                  league completely (privacy, seasons, deleting). In season settings, they can assign
                  <strong>Season Editors</strong> to enter and edit couch matches.
                </li>
              </ul>
            </section>

            <section class="guide-block">
              <h2>3. Privacy &amp; following leagues</h2>
              <p>
                Every league can be <strong>Private</strong> (visible only to the owner, editors, and
                participating players) or <strong>Public</strong>. Public leagues appear on every
                signed-in user's Dashboard — click <strong><app-spoda-icon name="star" [size]="14" /> Follow</strong> to keep them handy (and
                unfollow anytime).
              </p>
            </section>

            <section class="guide-block">
              <h2>4. Running a season, matchweeks &amp; Live mode</h2>
              <ul>
                <li>
                  <strong>Matchweeks &amp; attendance</strong> — before drawing teams, select the
                  players present on the couch. The algorithm suggests balanced 1v1 or 2v2 lineups.
                </li>
                <li>
                  <strong>Live Mode (Kiosk Mode)</strong> — every season has an 8-character code and
                  QR code. Anyone without logging in can enter this code on the login screen under
                  <em>Follow Live</em> to watch standings and matches update live.
                </li>
                <li>
                  <strong>Deleting</strong> — for safety, you can only delete an empty season (with no
                  matches) and a league with no active seasons or matches.
                </li>
              </ul>
            </section>

            <section class="guide-block">
              <h2>5. ELO ranking &amp; stats</h2>
              <p>
                ELO is calculated independently within each league — everyone starts at the default
                rating and gains or loses points after each finished match based on opponents' strength.
                At the bottom of the season view you will find the position race chart, ELO history,
                player relations (best partners &amp; rivals), and league trivia.
              </p>
            </section>

            <section class="guide-block">
              <h2>6. Player profiles &amp; 1-account-per-league rule</h2>
              <ul>
                <li>
                  <strong>Global player:</strong> every player has a unique nickname across the entire
                  system and is not locked to a single league — they can be searched and play in any
                  league.
                </li>
                <li>
                  <strong>My players (Profile):</strong> in the <strong><app-spoda-icon name="user" [size]="14" /> My Profile</strong> tab you
                  can see your linked players, short history, full season-by-season stats, and use any
                  player's avatar as your account avatar.
                </li>
                <li>
                  <strong>Limit &amp; deletion:</strong> on a <strong>FREE Account</strong> you can
                  create up to <strong>1 own player</strong> (unlimited on a <strong>PRO Account</strong>,
                  plus creating custom leagues and seasons). A player can only be deleted if they have no
                  played matches yet.
                </li>
                <li>
                  <strong>No duplicate accounts in one league:</strong> one user may appear in a given
                  league with <strong>only one of their players</strong>. Adding two players owned by the
                  same user to the same match or different matches in the same league will be blocked.
                </li>
                <li>
                  <strong>Friends, milestones &amp; notifications:</strong> invite players from leagues
                  as friends (in <strong><app-spoda-icon name="users" [size]="14" /> Friends</strong> or the league player list). Once accepted,
                  you can view each other's profiles, and the bell <app-spoda-icon name="bell" [size]="14" /> (plus optional Push
                  notifications) alerts you live about invites, new matches, and league milestones.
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
                  aktywne. Twój własny profil gracza 1:1 utworzy się w momencie dołączenia do ligi
                  lub pierwszego meczu.
                </li>
                <li>
                  <strong>Grałeś wcześniej jako gość?</strong> Dodaj do znajomych osobę, która opiekuje
                  się Twoim profilem gościa w zakładce <strong><app-spoda-icon name="users" [size]="14" /> Znajomi</strong>.
                  Znajomy może przekazać Ci profil (<strong>PUSH</strong>) albo sam możesz wysłać
                  prośbę o przejęcie z listy jego gości w <strong>Profilu</strong> (<strong>PULL</strong>) —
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
                  <strong>Oczekujący</strong> — konto w trakcie weryfikacji; może przeglądać ligi
                  publiczne oraz dodawać je do obserwowanych.
                </li>
                <li>
                  <strong>Gracz (Konto FREE)</strong> — może utworzyć
                  <strong>1 własnego gracza</strong>, komentować aktywne mecze, zapraszać znajomych
                  oraz grać w dowolnej liczbie lig innych osób.
                </li>
                <li>
                  <strong>Konto PRO</strong> — brak limitu własnych graczy oraz możliwość tworzenia
                  własnych lig i prowadzenia sezonów.
                </li>
                <li>
                  <strong>Właściciel ligi &amp; Edytor sezonu</strong> — właściciel ligi zarządza nią
                  w pełni (prywatność, sezony, usuwanie). W ustawieniach sezonu może też wskazać
                  <strong>Edytorów sezonu</strong>, którzy wpisują i edytują mecze z kanapy.
                </li>
              </ul>
            </section>

            <section class="guide-block">
              <h2>3. Prywatność i obserwowanie lig</h2>
              <p>
                Każda liga może być <strong>Prywatna</strong> (widoczna tylko dla właściciela,
                edytorów oraz przypisanych graczy) albo <strong>Publiczna</strong>. Ligi publiczne
                pojawiają się na Dashboardzie każdego zalogowanego użytkownika — możesz kliknąć
                <strong><app-spoda-icon name="star" [size]="14" /> Obserwuj</strong>, żeby mieć je pod ręką (i w każdej chwili odobserwować).
              </p>
            </section>

            <section class="guide-block">
              <h2>4. Prowadzenie sezonu, kolejki i tryb Live</h2>
              <ul>
                <li>
                  <strong>Kolejki i obecność</strong> — przed losowaniem par wybierz obecnych graczy
                  na kanapie. Algorytm podpowie zbalansowane składy 1v1 lub 2v2.
                </li>
                <li>
                  <strong>Tryb Live (Kiosk Mode)</strong> — każdy sezon ma swój 8-znakowy kod i kod
                  QR. Osoby bez logowania mogą wpisać ten kod na ekranie logowania w zakładce
                  <em>Śledź wyniki</em> i oglądać tabelę oraz mecze aktualizowane na żywo.
                </li>
                <li>
                  <strong>Usuwanie</strong> — ze względów bezpieczeństwa usuniesz wyłącznie pusty
                  sezon (bez meczów) oraz ligę bez aktywnych sezonów i meczów.
                </li>
              </ul>
            </section>

            <section class="guide-block">
              <h2>5. Ranking ELO i statystyki</h2>
              <p>
                ELO liczy się niezależnie w obrębie każdej ligi — każdy zaczyna z domyślnym pułapem
                startowym i zyskuje lub traci punkty po zakończeniu meczu w zależności od siły rywali.
                Na dole widoku sezonu znajdziesz wykres wyścigu pozycji, historię ELO, relacje między
                graczami (najlepsi partnerzy i rywale) oraz ciekawostki ligowe.
              </p>
            </section>

            <section class="guide-block">
              <h2>6. Profile Graczy („wolni strzelcy”) i zasada 1 konta w lidze</h2>
              <ul>
                <li>
                  <strong>Globalny gracz:</strong> każdy gracz posiada unikalną ksywkę w całym
                  systemie i nie jest przypisany na sztywno do jednej ligi — może zostać wyszukany i
                  zagrać w dowolnej lidze.
                </li>
                <li>
                  <strong>Moi gracze (Profil):</strong> w zakładce <strong><app-spoda-icon name="user" [size]="14" /> Profil</strong>
                  zobaczysz swoich powiązanych graczy, ich krótką historię, pełne statystyki sezon po
                  sezonie oraz możesz użyć avatara wybranego gracza jako avatar konta.
                </li>
                <li>
                  <strong>Limit i usuwanie:</strong> w planie <strong>Konto FREE</strong> możesz
                  utworzyć maksymalnie <strong>1 własnego gracza</strong> (w <strong>Konto PRO</strong>
                  bez limitu oraz dodatkowo tworzenie własnych lig i sezonów). Gracza można usunąć
                  wyłącznie wtedy, gdy nie ma jeszcze żadnego rozegranego meczu.
                </li>
                <li>
                  <strong>Zakaz duplikatu konta w jednej lidze:</strong> jeden użytkownik może
                  występować w danej lidze <strong>tylko jednym swoim graczem</strong>. Dodanie dwóch
                  różnych graczy tego samego użytkownika do tego samego meczu lub do różnych meczów tej
                  samej ligi zostanie zablokowane komunikatem walidacyjnym.
                </li>
                <li>
                  <strong>Znajomi, kamienie milowe i powiadomienia:</strong> możesz zapraszać graczy z
                  lig do znajomych (w zakładce <strong><app-spoda-icon name="users" [size]="14" /> Znajomi</strong> lub na liście graczy w lidze).
                  Po zaakceptowaniu zaproszenia oboje widzicie swoje profile, a dzwoneczek
                  <app-spoda-icon name="bell" [size]="14" /> (oraz opcjonalne powiadomienia Push) informuje na żywo o
                  zaproszeniach, nowych meczach oraz ligowych kamieniach milowych.
                </li>
              </ul>
            </section>
          </div>
        }

        <section class="guide-block guide-matrix-block">
          <h2><app-spoda-icon name="shield" [size]="18" /> {{ i18n.pick('Macierz uprawnień', 'Permissions Matrix') }}</h2>
          <p>
            {{ i18n.pick(
              'Poniżej sprawdzisz dokładnie, jakie operacje może wykonywać każda z ról w systemie — od konta oczekującego po właściciela ligi i administratora.',
              'Below you can check what actions each role can perform — from a pending account to a League Owner and Administrator.'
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
        display: inline-block;
        margin-left: 8px;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 0.74rem;
        font-weight: 700;
        vertical-align: middle;
        background: var(--surface-bg, #f8fafc);
        border: 1px solid var(--border-color, #e2e8f0);
        color: var(--text-muted);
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
