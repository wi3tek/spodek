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
          <h1>{{ i18n.pick('Witamy oficjalnie', 'Welcome officially') }}</h1>
          <p class="subtitle">
            {{ i18n.pick('Oficjalnie witamy w ', 'Officially welcome to ') }}<strong>ŚPODA•FC</strong>,
            {{ authService.welcomeGivenName() || i18n.pick('Graczu', 'Player') }}!
          </p>
        </div>

        <div class="nickname-section">
          <label for="welcome-nickname">
            {{ i18n.pick('Wybierz godny alias w aplikacji', 'Choose your unique in-app nickname') }}
          </label>
          <p class="privacy-note">
            {{ i18n.pick(
              'Ze względów prywatności nie korzystamy z Twojego nazwiska z Google. Wybierz unikalny alias widoczny w tabelach i meczach (możesz go później zmienić w profilu).',
              'For privacy reasons, we do not use your Google last name. Choose a unique nickname shown in tables and matches (you can change it later in your profile).'
            ) }}
          </p>
          <input
            id="welcome-nickname"
            type="text"
            maxlength="24"
            autocomplete="off"
            [placeholder]="i18n.pick('Wpisz swój alias', 'Enter your nickname')"
            [ngModel]="nickname()"
            (ngModelChange)="onNicknameChange($event)"
            [class.spoda-control--error]="!!nicknameError()"
            (keyup.enter)="submit()"
          />
          @if (nicknameError()) {
            <span class="spoda-field-error">{{ nicknameError() }}</span>
          }
        </div>

        <label class="switch-card welcome-auto-add" [class.active]="allowLeagueAutoAdd()">
          <input
            type="checkbox"
            [ngModel]="allowLeagueAutoAdd()"
            (ngModelChange)="allowLeagueAutoAdd.set($event)"
          />
          <div class="switch-text">
            <strong>{{ i18n.pick('Pozwalaj dodawać mnie do lig przez wyszukiwarkę', 'Allow organizers to add me to leagues via search') }}</strong>
            <span>{{ i18n.pick('Gdy wyłączone, organizatorzy nie znajdą Cię w wyszukiwarce przy dopisywaniu do składu (nadal wbijesz przez kod sezonu).', 'When disabled, other organizers will not see your account when adding players (you can still join via code).') }}</span>
          </div>
        </label>

        <div class="new-player-info">
          <p class="info-heading">
            {{ i18n.pick('Co dzieje się po zatwierdzeniu?', 'What happens after confirmation?') }}
          </p>
          <ul class="intro-list">
            <li>
              @if (i18n.lang() === 'en') {
                <strong>Player account:</strong> your own player profile is created (FREE account).
              } @else {
                <strong>Konto gracza</strong> utworzymy Twój własny profil gracza (konto FREE).
              }
            </li>
            <li>
              @if (i18n.lang() === 'en') {
                <strong>Ready for leagues:</strong> join leagues, track match history, ELO rating, stats &amp; friends.
              } @else {
                <strong>Gra w ligach:</strong> dołączaj do lig, zbieraj statystyki, historię meczów i <span style="text-decoration: line-through;">wyzywaj</span> zapraszaj znajomych.
              }
            </li>
            <li>
              @if (i18n.lang() === 'en') {
                <strong>Played before as a guest?</strong> Ask your friend (the guest’s manager) to transfer that profile in <strong>Friends</strong> / <strong>Profile</strong>.
              } @else {
                <strong>Grałeś wcześniej u kumpla jako gość?</strong> Poproś twórcę gościa o przekazanie profilu w zakładce <strong>Znajomi</strong> / <strong>Profil</strong> — cała historia i ELO przejdą na Ciebie.
              }
            </li>
          </ul>
        </div>

        @if (errorMsg()) {
          <div class="error-box">{{ errorMsg() }}</div>
        }

        <div class="actions">
          <button
            class="btn-submit"
            [disabled]="isSubmitting() || nickname().trim().length < 2"
            (click)="submit()"
          >
            {{
              isSubmitting()
                ? i18n.pick('Zapisywanie...', 'Saving...')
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
        font-size: 0.96rem;
        font-weight: 600;
      }
      .nickname-section {
        margin-top: 16px;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .privacy-note {
        text-align: justify;
        hyphens: auto;
        margin: 0 0 4px;
        font-size: 0.84rem;
        color: var(--text-muted);
        line-height: 1.45;
      }
      .info-heading {
        margin: 0;
        font-size: 0.88rem;
        font-weight: 700;
        color: var(--text-dark);
      }
      .intro-list {
        margin: 4px 0 0;
        padding-left: 18px;
        display: flex;
        flex-direction: column;
        gap: 6px;
        font-size: 0.86rem;
        color: var(--text-muted);
        line-height: 1.45;
      }

      .intro-list li {
      text-align: justify;
      hyphens: auto;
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
      .welcome-auto-add {
        margin-top: 14px;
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

  nickname = signal('');
  allowLeagueAutoAdd = signal(true);
  nicknameError = signal<string | null>(null);
  isSubmitting = signal(false);
  errorMsg = signal<string | null>(null);

  ngOnInit() {
    this.headerService.setState({ title: this.i18n.pick('Pierwsze kroki', 'Getting started'), isVisible: true, isReadOnly: true });
    if (this.authService.onboardingCompleted()) {
      this.router.navigate(['/dashboard']);
    }
  }

  onNicknameChange(value: string) {
    this.nickname.set(value);
    if (this.nicknameError()) {
      this.nicknameError.set(null);
    }
  }

  submit() {
    this.errorMsg.set(null);
    this.nicknameError.set(null);

    const trimmed = this.nickname().trim();
    if (trimmed.length < 2) {
      this.nicknameError.set(this.i18n.pick('Nick musi mieć co najmniej 2 znaki.', 'Nickname must be at least 2 characters.'));
      return;
    }
    if (trimmed.length > 24) {
      this.nicknameError.set(this.i18n.pick('Nick może mieć maksymalnie 24 znaki.', 'Nickname can be at most 24 characters.'));
      return;
    }

    this.isSubmitting.set(true);
    this.authService
      .completeOnboarding({
        nickname: trimmed,
        allowLeagueAutoAdd: this.allowLeagueAutoAdd(),
      })
      .subscribe({
      next: () => this.isSubmitting.set(false),
      error: (err) => {
        this.isSubmitting.set(false);
        const msg = err?.error?.message;
        const code = err?.error?.code;
        if (err?.status === 409 || code === 'ALIAS_TAKEN') {
          this.nicknameError.set(
            msg || this.i18n.pick('Ten nick jest już zajęty — wybierz inny.', 'This nickname is already taken — choose another.'),
          );
          return;
        }
        if (err?.status === 400 && msg) {
          this.nicknameError.set(msg);
          return;
        }
        this.errorMsg.set(msg || this.i18n.pick('Nie udało się zapisać ustawień startowych.', 'Failed to save onboarding settings.'));
      },
    });
  }
}
