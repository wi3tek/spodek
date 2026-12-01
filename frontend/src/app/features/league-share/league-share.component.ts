import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LeagueService } from '../../core/services/league.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { SharedLeaguePreview } from '../../core/models/league.model';

export const PENDING_LEAGUE_SHARE_KEY = 'spoda_pending_league_share_code';
const SHARE_CODE_REGEX = /^[A-Z0-9]{6,12}$/;

@Component({
  selector: 'app-league-share',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="share-wrapper">
      <div class="card share-card">
        @if (loading()) {
          <p class="share-status">⏳ Wczytywanie udostępnionej ligi...</p>
        } @else if (error()) {
          <h2>Nie znaleziono ligi</h2>
          <p class="share-error">{{ error() }}</p>
          <a routerLink="/dashboard" class="btn btn--primary">Przejdź do Centrum ligowego</a>
        } @else if (preview(); as league) {
          <span class="spoda-badge">
            {{
              league.visibility === 'PUBLIC'
                ? '🌍 Liga publiczna'
                : '🔒 Liga prywatna (zaproszenie)'
            }}
          </span>
          <h2 class="share-title">{{ league.name }}</h2>
          @if (league.description) {
            <p class="share-desc">{{ league.description }}</p>
          }
          <div class="share-code-box">
            Kod ligi: <strong>{{ league.shareCode }}</strong>
          </div>

          @if (authService.isTokenValid()) {
            <button class="btn btn--primary" (click)="followNow(league.shareCode)">
              ⭐ Obserwuj i otwórz ligę
            </button>
          } @else {
            <p class="share-hint">
              Zaloguj się, aby dodać tę ligę do obserwowanych w swoim Centrum ligowym.
            </p>
            <button class="btn btn--primary" (click)="loginToFollow(league.shareCode)">
              Zaloguj się i obserwuj
            </button>
          }
        }
      </div>
    </div>
  `,
  styles: [
    `
      .share-wrapper {
        max-width: 480px;
        margin: 40px auto;
        padding: 0 16px;
      }
      .share-card {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 14px;
      }
      .share-title {
        margin: 0;
        font-size: 1.4rem;
        color: var(--text-dark);
      }
      .share-desc,
      .share-hint,
      .share-status {
        margin: 0;
        color: var(--text-muted);
        font-size: 0.92rem;
      }
      .share-error {
        color: #b91c1c;
        font-weight: 600;
        margin: 0;
      }
      .share-code-box {
        background: var(--app-bg);
        border: 1px dashed var(--border-color);
        padding: 8px 14px;
        border-radius: 8px;
        font-size: 0.9rem;
      }
    `,
  ],
})
export class LeagueShareComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private leagueService = inject(LeagueService);
  private toast = inject(ToastService);
  public authService = inject(AuthService);

  loading = signal(true);
  error = signal<string | null>(null);
  preview = signal<SharedLeaguePreview | null>(null);

  ngOnInit() {
    const code = this.route.snapshot.paramMap.get('code')?.trim().toUpperCase();
    if (!code || !SHARE_CODE_REGEX.test(code)) {
      this.loading.set(false);
      this.error.set('Nieprawidłowy format kodu udostępniania w linku.');
      return;
    }

    if (this.authService.isTokenValid() && this.authService.onboardingCompleted()) {
      this.followNow(code);
      return;
    }

    this.leagueService.getSharedLeaguePreview(code).subscribe({
      next: (data) => {
        this.preview.set(data);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Link jest nieprawidłowy lub liga została usunięta.');
        this.loading.set(false);
      },
    });
  }

  followNow(code: string) {
    if (!SHARE_CODE_REGEX.test(code)) return;
    this.loading.set(true);
    this.leagueService.followLeagueByCode(code).subscribe({
      next: (league) => {
        if (typeof localStorage !== 'undefined') {
          localStorage.removeItem(PENDING_LEAGUE_SHARE_KEY);
        }
        this.toast.show(`Dodano ligę "${league.name}" do obserwowanych`);
        this.router.navigate(['/league', league.id]);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.message || 'Nie udało się dołączyć do obserwowania ligi.');
      },
    });
  }

  loginToFollow(code: string) {
    if (!SHARE_CODE_REGEX.test(code)) return;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PENDING_LEAGUE_SHARE_KEY, code);
    }
    this.router.navigate(['/login']);
  }
}
