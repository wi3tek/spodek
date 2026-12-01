import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { HeaderService } from '../../core/services/header.service';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-guide',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="guide-page" [class.no-header]="!authService.isTokenValid()">
      <div class="guide-card">
        <div class="guide-header">
          <div>
            <h1>📖 Jak korzystać ze ŚPODA•FC</h1>
            <p class="lead">
              Krótki i prosty przewodnik po funkcjach aplikacji — od szybkiego meczu na kanapie po
              własne ligi i statystyki.
            </p>
          </div>
          <a class="btn btn--secondary btn--sm" [routerLink]="authService.isTokenValid() ? '/dashboard' : '/login'">
            ← Wróć
          </a>
        </div>

        <div class="guide-grid">
          <section class="guide-block">
            <h2>1. Pierwsze logowanie i spięcie ze starym profilem</h2>
            <p>
              Nie każdy gracz na kanapie musi od razu zakładać konto — mecze można zapisywać na tzw.
              <strong>gości</strong>. Kiedy znajomy zdecyduje się zalogować przez Google:
            </p>
            <ul>
              <li>
                <strong>Grałeś już u nas?</strong> Zaznacz <em>TAK</em> na ekranie powitalnym i
                wpisz swoją ksywkę. Konto poczeka jako <strong>USER</strong>, aż Admin podepnie je
                do Twoich historycznych meczów i ELO.
              </li>
              <li>
                <strong>Jesteś nowy?</strong> Zaznacz <em>NIE</em> — od razu dostajesz rolę
                <strong>PLAYER</strong> i możesz obserwować ligi lub założyć własną.
              </li>
              <li>
                <strong>Pomyliłeś wybór?</strong> W menu otwórz <strong>📩 Wiadomości</strong> i
                napisz krótką prośbę do Admina.
              </li>
            </ul>
          </section>

          <section class="guide-block">
            <h2>2. Role i uprawnienia w aplikacji</h2>
            <ul>
              <li>
                <strong>USER</strong> — konto oczekujące; może przeglądać ligi publiczne oraz
                dodawać je do obserwowanych.
              </li>
              <li>
                <strong>PLAYER (plan FREE)</strong> — może utworzyć
                <strong>1 własną ligę</strong> oraz do <strong>3 sezonów</strong>, dodawać
                komentarze pod meczami i grać w dowolnej liczbie lig innych osób.
              </li>
              <li><strong>PRO</strong> — brak limitu własnych lig i sezonów.</li>
              <li>
                <strong>Właściciel ligi &amp; Edytor sezonu</strong> — właściciel ligi zarządza nią
                w pełni (prywatność, sezony, usuwanie). W ustawieniach sezonu może też wskazać
                <strong>Edytorów sezonu</strong>, którzy mogą wpisywać i edytować mecze z kanapy.
              </li>
            </ul>
          </section>

          <section class="guide-block">
            <h2>3. Prywatność i obserwowanie lig</h2>
            <p>
              Każda liga może być <strong>Prywatna</strong> (widoczna tylko dla właściciela,
              edytorów oraz przypisanych graczy) albo <strong>Publiczna</strong>. Ligi publiczne
              pojawiają się na Dashboardzie każdego zalogowanego użytkownika — możesz kliknąć
              <strong>⭐ Obserwuj</strong>, żeby mieć je pod ręką (i w każdej chwili odobserwować).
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
        </div>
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
  public authService = inject(AuthService);
  private headerService = inject(HeaderService);

  ngOnInit() {
    this.headerService.setState({
      title: 'Instrukcja obsługi',
      backLink: this.authService.isTokenValid() ? '/dashboard' : '/login',
      backText: '← Wróć',
      isReadOnly: !this.authService.isTokenValid(),
      isVisible: this.authService.isTokenValid(),
    });
  }
}
