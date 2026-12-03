import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { HeaderService } from '../../../core/services/header.service';
import { I18nService } from '../../../core/services/i18n.service';

@Component({
  selector: 'app-welcome',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="welcome-page">
      <div class="welcome-card">
        <div class="welcome-header">
          <img src="/logo.png" alt="ŚPODA•FC" class="logo" />
          <h1>{{ i18n.pick('Witaj w ŚPODA•FC,', 'Welcome to ŚPODA•FC,') }} {{ authService.userName() || i18n.pick('Graczu', 'Player') }}!</h1>
          <p class="subtitle">
            {{ i18n.pick(
              'Zanim przejdziesz dalej, powiedz nam jedną rzecz, żebyśmy dobrze skonfigurowali Twoje konto:',
              'Before you continue, tell us one thing so we can set up your account properly:'
            ) }}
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
              <strong>{{ i18n.pick('Czy rozgrywałeś już u nas mecze wcześniej?', 'Have you played matches with us before?') }}</strong>
              <span>
                {{
                  playedBefore()
                    ? i18n.pick('TAK — grałem już na kanapie / offline i mam zapisany profil gracza', 'YES — I already played on the couch / offline and have a player profile')
                    : i18n.pick('NIE — zakładam nowe konto od zera (chcę przeglądać lub grać w ligach)', 'NO — I am creating a fresh account (to browse or play in leagues)')
                }}
              </span>
            </div>
            <div class="pill">{{ playedBefore() ? i18n.pick('TAK', 'YES') : i18n.pick('NIE', 'NO') }}</div>
          </label>
        </div>

        @if (playedBefore()) {
          <div class="link-form">
            <label for="aliasInput">{{ i18n.pick('Twoja ksywka z boiska', 'Your pitch nickname') }}</label>
            <input
              id="aliasInput"
              type="text"
              [ngModel]="requestedPlayerAlias()"
              (ngModelChange)="requestedPlayerAlias.set($event)"
              [placeholder]="i18n.pick('np. Tomek, Krzyś, Kuba...', 'e.g. Tom, Chris, Jack...')"
            />

            <label for="descInput">{{ i18n.pick('Dodatkowe informacje dla Administratora', 'Extra details for the Administrator') }}</label>
            <textarea
              id="descInput"
              rows="3"
              [ngModel]="description()"
              (ngModelChange)="description.set($event)"
              [placeholder]="i18n.pick('Napisz w jakiej lidze/ekipie grałeś, żeby Administrator mógł bezpiecznie spiąć Twój profil.', 'Write which league/group you played in so the Administrator can safely link your profile.')"
            ></textarea>

            <p class="info-note">
              @if (i18n.lang() === 'en') {
                After sending, your account will stay as <strong>Pending</strong> — you can already follow public leagues, and once an Administrator links your player profile you will immediately see your ELO and matches.
              } @else {
                Po wysłaniu Twoje konto pozostanie w trybie <strong>Oczekujący</strong> – możesz już obserwować publiczne ligi, a gdy Administrator podepnie Twój profil gracza, od razu zobaczysz swoje ELO i mecze.
              }
            </p>
          </div>
        } @else {
          <div class="new-player-info">
            <p>
              @if (i18n.lang() === 'en') {
                You immediately receive the <strong>Player</strong> role (FREE Account: 1 own player, playing in others’ leagues, stats &amp; friends).
              } @else {
                Dostaniesz od razu rolę <strong>Gracz</strong> (Konto FREE: 1 własny gracz, gra w ligach innych osób, statystyki i znajomi).
              }
            </p>
            <p class="muted">
              @if (i18n.lang() === 'en') {
                Made a mistake? No worries — you can message an Administrator anytime from <span aria-hidden="true">📩</span> Messages in the menu.
              } @else {
                Pomyliłeś się? Bez obaw — w każdej chwili napiszesz do Administratora ze swojej skrzynki <span aria-hidden="true">📩</span> w menu.
              }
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
                ? i18n.pick('Zapisywanie...', 'Saving...')
                : playedBefore()
                  ? i18n.pick('Wyślij prośbę o spięcie konta', 'Send account link request')
                  : i18n.pick('Zaczynajmy!', 'Let’s get started!')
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
  public i18n = inject(I18nService);
  private headerService = inject(HeaderService);
  private router = inject(Router);

  playedBefore = signal(false);
  requestedPlayerAlias = signal('');
  description = signal('');
  isSubmitting = signal(false);
  errorMsg = signal<string | null>(null);

  ngOnInit() {
    this.headerService.setState({ title: this.i18n.pick('Pierwsze kroki', 'Getting started'), isVisible: true, isReadOnly: true });
    if (this.authService.onboardingCompleted()) {
      this.router.navigate(['/dashboard']);
    }
  }

  submit() {
    if (this.playedBefore() && !this.requestedPlayerAlias().trim()) {
      this.errorMsg.set(this.i18n.pick('Podaj swoją ksywkę lub imię z boiska, żeby Admin wiedział kogo podpiąć.', 'Enter your nickname or name so the Admin knows which profile to link.'));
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
          this.errorMsg.set(err?.error?.message || this.i18n.pick('Nie udało się zapisać ustawień startowych.', 'Failed to save onboarding settings.'));
        },
      });
  }
}
