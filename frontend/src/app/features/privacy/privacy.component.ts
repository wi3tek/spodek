import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HeaderService } from '../../core/services/header.service';
import { I18nService } from '../../core/services/i18n.service';

@Component({
  selector: 'app-privacy',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="privacy-page">
      <div class="privacy-card">
        <img src="/logo.png" alt="ŚPODA•FC" class="logo" />
        @if (i18n.lang() === 'en') {
          <h1>Privacy Policy — ŚPODA•FC</h1>
          <p class="updated">Last updated: November 2026</p>

          <section>
            <h2>1. Data we process</h2>
            <p>
              When signing in with Google, we only collect basic identification details:
              email address, display name, and profile picture URL (avatar).
            </p>
          </section>

          <section>
            <h2>2. Purpose of processing</h2>
            <p>
              Data is used solely for user authentication, role assignment in the app,
              and running leagues and stats on ŚPODA•FC. We do not sell data or share it
              with advertising entities.
            </p>
          </section>

          <section>
            <h2>3. Cookies &amp; session</h2>
            <p>
              The app only uses a technical, secure <code>HttpOnly</code> cookie
              to keep the signed-in user session active across page refreshes.
            </p>
          </section>

          <section>
            <h2>4. Contact &amp; data deletion</h2>
            <p>
              For data or deletion inquiries, contact the administrator at:
              <strong>pwietdev&#64;gmail.com</strong>.
            </p>
          </section>
        } @else {
          <h1>Polityka prywatności — ŚPODA•FC</h1>
          <p class="updated">Ostatnia aktualizacja: listopad 2026</p>

          <section>
            <h2>1. Jakie dane przetwarzamy</h2>
            <p>
              Podczas logowania za pomocą konta Google pobieramy wyłącznie podstawowe dane identyfikacyjne:
              adres e-mail, imię/nazwę wyświetlaną oraz adres zdjęcia profilowego (awatar).
            </p>
          </section>

          <section>
            <h2>2. Cel wykorzystania danych</h2>
            <p>
              Dane są wykorzystywane wyłącznie do uwierzytelnienia użytkownika, przypisania roli w aplikacji
              oraz prowadzenia rozgrywek i statystyk ligowych w serwisie ŚPODA•FC. Nie sprzedajemy danych
              i nie udostępniamy ich podmiotom reklamowym.
            </p>
          </section>

          <section>
            <h2>3. Pliki cookie i sesja</h2>
            <p>
              Aplikacja korzysta wyłącznie z technicznego, bezpiecznego pliku cookie <code>HttpOnly</code>
              służącego do utrzymania sesji zalogowanego użytkownika między odświeżeniami strony.
            </p>
          </section>

          <section>
            <h2>4. Kontakt i usunięcie danych</h2>
            <p>
              W sprawach dotyczących danych lub ich usunięcia skontaktuj się z administratorem pod adresem:
              <strong>pwietdev&#64;gmail.com</strong>.
            </p>
          </section>
        }

        <div class="actions">
          <a routerLink="/login" class="btn btn--secondary btn--sm">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M15 18l-6-6 6-6"/>
            </svg>
            {{ i18n.pick('Powrót do logowania', 'Back to sign in') }}
          </a>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .privacy-page {
        min-height: 100vh;
        display: flex;
        justify-content: center;
        align-items: center;
        padding: 24px;
        background: var(--app-bg-gradient);
        box-sizing: border-box;
      }
      .privacy-card {
        max-width: 680px;
        width: 100%;
        background: var(--card-bg);
        border: 1px solid var(--border-color);
        border-radius: 20px;
        padding: 32px;
        box-shadow: var(--shadow-lg);
        color: var(--text-dark);
        line-height: 1.6;
      }
      .logo {
        height: 64px;
        object-fit: contain;
        display: block;
        margin-bottom: 12px;
      }
      h1 {
        margin: 0 0 4px;
        font-size: 1.5rem;
        color: var(--heading-color);
      }
      .updated {
        margin: 0 0 24px;
        font-size: 0.85rem;
        color: var(--text-muted);
      }
      h2 {
        margin: 18px 0 6px;
        font-size: 1.05rem;
        color: var(--heading-color);
      }
      p {
        margin: 0;
        font-size: 0.95rem;
      }
      .actions {
        margin-top: 28px;
      }
      .btn-back {
        display: inline-block;
        padding: 10px 18px;
        border-radius: 10px;
        background: #4a3427;
        color: #fff;
        text-decoration: none;
        font-weight: 600;
        font-size: 0.9rem;
      }
    `,
  ],
})
export class PrivacyComponent implements OnInit {
  public i18n = inject(I18nService);
  private headerService = inject(HeaderService);

  ngOnInit() {
    this.headerService.setState({ isVisible: false });
  }
}
