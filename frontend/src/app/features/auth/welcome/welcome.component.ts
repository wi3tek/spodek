import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { HeaderService } from '../../../core/services/header.service';

@Component({
  selector: 'app-welcome',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="welcome-page">
      <div class="welcome-card">
        <div class="welcome-header">
          <img src="/logo.png" alt="ŚPODA•FC" class="logo" />
          <h1>Witaj w ŚPODA•FC, {{ authService.userName() || 'Graczu' }}!</h1>
          <p class="subtitle">
            Zanim przejdziesz dalej, powiedz nam jedną rzecz, żebyśmy dobrze skonfigurowali Twoje konto:
          </p>
        </div>

        <div class="toggle-question">
          <label class="switch-card" [class.active]="playedBefore()">
            <input
              type="checkbox"
              [ngModel]="playedBefore()"
              (ngModelChange)="playedBefore.set($event)"
            />
            <div class="switch-text">
              <strong>Czy rozgrywałeś już u nas mecze wcześniej?</strong>
              <span>
                {{
                  playedBefore()
                    ? 'TAK — grałem już na kanapie / offline i mam zapisany profil gracza'
                    : 'NIE — zakładam nowe konto od zera (chcę przeglądać lub prowadzić własną ligę)'
                }}
              </span>
            </div>
            <div class="pill">{{ playedBefore() ? 'TAK' : 'NIE' }}</div>
          </label>
        </div>

        @if (playedBefore()) {
          <div class="link-form">
            <label for="aliasInput">Twoja ksywka / imię z boiska</label>
            <input
              id="aliasInput"
              type="text"
              [ngModel]="requestedPlayerAlias()"
              (ngModelChange)="requestedPlayerAlias.set($event)"
              placeholder="np. Tomek, Krzyś, Kuba..."
            />

            <label for="descInput">Dodatkowe informacje dla Admina</label>
            <textarea
              id="descInput"
              rows="3"
              [ngModel]="description()"
              (ngModelChange)="description.set($event)"
              placeholder="Napisz w jakiej lidze/ekipie grałeś i jak się nazywasz, żeby Admin mógł bezpiecznie spiąć Twój profil."
            ></textarea>

            <p class="info-note">
              Po wysłaniu Twoje konto pozostanie w trybie oczekiwania (<strong>USER</strong>) – możesz już obserwować publiczne ligi, a gdy Admin podepnie Twój profil gracza, od razu zobaczysz swoje ELO i mecze.
            </p>
          </div>
        } @else {
          <div class="new-player-info">
            <p>
              Dostaniesz od razu uprawnienia <strong>PLAYER</strong>: możesz tworzyć własną ligę i sezony (plan FREE: 1 liga, 3 sezony), dołączać do gier oraz obserwować publiczne rozgrywki.
            </p>
            <p class="muted">
              Pomyliłeś się? Bez obaw — w każdej chwili napiszesz do Admina ze swojej skrzynki 📩 w menu.
            </p>
          </div>
        }

        @if (errorMsg()) {
          <div class="error-box">{{ errorMsg() }}</div>
        }

        <div class="actions">
          <button
            class="btn-submit"
            [disabled]="isSubmitting()"
            (click)="submit()"
          >
            {{
              isSubmitting()
                ? 'Zapisywanie...'
                : playedBefore()
                  ? 'Wyślij prośbę o spięcie konta'
                  : 'Zaczynajmy!'
            }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .welcome-page {
        min-height: calc(100vh - 80px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px 16px;
      }
      .welcome-card {
        max-width: 560px;
        width: 100%;
        background: var(--card-bg, #ffffff);
        border: 1px solid var(--border-color, #e2e8f0);
        border-radius: 16px;
        padding: 28px;
        box-shadow: 0 12px 30px rgba(0, 0, 0, 0.08);
      }
      .welcome-header {
        text-align: center;
        margin-bottom: 22px;
      }
      .logo {
        width: 56px;
        height: 56px;
        object-fit: contain;
        margin-bottom: 10px;
      }
      h1 {
        margin: 0 0 8px;
        font-size: 1.4rem;
        color: var(--heading-color);
      }
      .subtitle {
        margin: 0;
        color: var(--text-muted);
        font-size: 0.95rem;
      }
      .switch-card {
        display: flex;
        align-items: center;
        gap: 14px;
        padding: 16px;
        border-radius: 12px;
        border: 2px solid var(--border-color, #cbd5e1);
        background: var(--surface-bg, #f8fafc);
        cursor: pointer;
        transition: border-color 0.2s, background 0.2s;
      }
      .switch-card.active {
        border-color: var(--beer-gold, #f59e0b);
        background: rgba(245, 158, 11, 0.08);
      }
      .switch-card input {
        width: 20px;
        height: 20px;
        accent-color: var(--beer-gold, #f59e0b);
        flex-shrink: 0;
      }
      .switch-text {
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .switch-text strong {
        font-size: 0.98rem;
        color: var(--text-dark);
      }
      .switch-text span {
        font-size: 0.84rem;
        color: var(--text-muted);
      }
      .pill {
        padding: 4px 10px;
        border-radius: 999px;
        font-weight: 800;
        font-size: 0.78rem;
        background: var(--primary-brown, #4a3427);
        color: #fff;
      }
      .link-form,
      .new-player-info {
        margin-top: 18px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      label {
        font-weight: 700;
        font-size: 0.85rem;
        color: var(--text-dark);
      }
      input[type='text'],
      textarea {
        width: 100%;
        box-sizing: border-box;
        padding: 10px 12px;
        border-radius: 8px;
        background: var(--surface-bg);
        color: var(--text-dark);
        border: 1px solid var(--border-color);
        font-family: inherit;
        font-size: 0.95rem;
      }
      .info-note,
      .new-player-info p {
        margin: 6px 0 0;
        font-size: 0.88rem;
        color: var(--text-muted);
        line-height: 1.45;
      }
      .muted {
        color: var(--text-muted) !important;
        font-size: 0.82rem !important;
      }
      .error-box {
        margin-top: 12px;
        padding: 10px;
        border-radius: 8px;
        background: #fee2e2;
        color: #991b1b;
        font-size: 0.88rem;
        font-weight: 600;
      }
      .actions {
        margin-top: 22px;
      }
      .btn-submit {
        width: 100%;
        padding: 12px 18px;
        border: none;
        border-radius: 10px;
        background: var(--beer-gold, #f59e0b);
        color: #1e293b;
        font-weight: 800;
        font-size: 1rem;
        cursor: pointer;
      }
      .btn-submit:disabled {
        opacity: 0.6;
        cursor: not-allowed;
      }
    `,
  ],
})
export class WelcomeComponent implements OnInit {
  public authService = inject(AuthService);
  private headerService = inject(HeaderService);
  private router = inject(Router);

  playedBefore = signal(false);
  requestedPlayerAlias = signal('');
  description = signal('');
  isSubmitting = signal(false);
  errorMsg = signal<string | null>(null);

  ngOnInit() {
    this.headerService.setState({ title: 'Pierwsze kroki', isVisible: true, isReadOnly: true });
    if (this.authService.onboardingCompleted()) {
      this.router.navigate(['/dashboard']);
    }
  }

  submit() {
    if (this.playedBefore() && !this.requestedPlayerAlias().trim()) {
      this.errorMsg.set('Podaj swoją ksywkę lub imię z boiska, żeby Admin wiedział kogo podpiąć.');
      return;
    }

    this.errorMsg.set(null);
    this.isSubmitting.set(true);
    this.authService
      .completeOnboarding({
        playedBefore: this.playedBefore(),
        requestedPlayerAlias: this.requestedPlayerAlias().trim(),
        description: this.description().trim(),
      })
      .subscribe({
        next: () => this.isSubmitting.set(false),
        error: (err) => {
          this.isSubmitting.set(false);
          this.errorMsg.set(err?.error?.message || 'Nie udało się zapisać ustawień startowych.');
        },
      });
  }
}
