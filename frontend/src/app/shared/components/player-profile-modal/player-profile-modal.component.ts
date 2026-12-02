import { Component, HostListener, OnInit, inject, input, output, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { PlayerProfileStatsResponse, StatsService } from '../../../core/services/stats.service';
import { PlayerAvatarComponent } from '../player-avatar/player-avatar.component';
import { SpodaLoaderComponent } from '../spoda-loader/spoda-loader.component';

@Component({
  selector: 'app-player-profile-modal',
  standalone: true,
  imports: [CommonModule, DatePipe, RouterLink, PlayerAvatarComponent, SpodaLoaderComponent],
  template: `
    <div class="modal-overlay" (click)="closeOut.emit()">
      <div
        class="modal-content profile-stats-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Profil statystyk gracza w lidze"
        (click)="$event.stopPropagation()"
      >
        <div class="modal-header">
          <h3>📊 Karta gracza (Liga)</h3>
          <button type="button" class="btn btn--icon" (click)="closeOut.emit()" aria-label="Zamknij">
            ✕
          </button>
        </div>

        <div class="modal-body">
          @if (loading()) {
            <div style="display: flex; justify-content: center; padding: 24px;">
              <spoda-loader></spoda-loader>
            </div>
          } @else if (error()) {
            <div class="modal-error-banner">{{ error() }}</div>
          } @else if (profile(); as p) {
            <div class="profile-hero">
              <app-player-avatar [alias]="p.alias" [imageUrl]="p.imageUrl ?? undefined" fontSize="1.15rem">
              </app-player-avatar>
              <div class="profile-elo-pill">
                <span>Aktualne ELO</span>
                <strong class="tabular-nums">{{ p.currentElo | number: '1.0-0' }}</strong>
              </div>
            </div>

            <div style="display: flex; justify-content: flex-end; margin-bottom: 12px;">
              <a
                class="btn btn--secondary btn--sm"
                [routerLink]="['/players', p.playerId]"
                (click)="closeOut.emit()"
              >
                📊 Pełne statystyki kariery
              </a>
            </div>

            <div class="stats-kpis tabular-nums">
              <div class="kpi-tile">
                <small>Mecze w lidze</small>
                <strong>{{ p.matchesPlayed }}.</strong>
              </div>
              <div class="kpi-tile">
                <small>W / R / P</small>
                <strong>{{ p.wins }} / {{ p.draws }} / {{ p.losses }}</strong>
              </div>
              <div class="kpi-tile">
                <small>Gole na Śpodzie</small>
                <strong>{{ p.goals }}. ⚽</strong>
              </div>
              <div class="kpi-tile">
                <small>Asysty w lidze</small>
                <strong>{{ p.assists }}. 👟</strong>
              </div>
              @if (p.hattricks > 0) {
                <div class="kpi-tile">
                  <small>Hattricki</small>
                  <strong>{{ p.hattricks }} 🎩</strong>
                </div>
              }
              @if (p.ownGoals > 0) {
                <div class="kpi-tile">
                  <small>Samobóje</small>
                  <strong>{{ p.ownGoals }}</strong>
                </div>
              }
              <div class="kpi-tile">
                <small>Kartki 🟨 / 🟥</small>
                <strong>{{ p.yellowCards }} / {{ p.redCards }}</strong>
              </div>
            </div>

            <div class="section-block">
              <h4>⏱️ Ostatni raz w lidze</h4>
              <div class="events-grid tabular-nums">
                <div class="event-row">
                  <span>Ostatni mecz</span>
                  <strong>{{ p.lastMatchAt ? (p.lastMatchAt | date: 'dd.MM.yyyy HH:mm') : 'Brak' }}</strong>
                </div>
                <div class="event-row">
                  <span>Ostatnie zwycięstwo</span>
                  <strong>{{ p.lastWinAt ? (p.lastWinAt | date: 'dd.MM.yyyy') : 'Brak' }}</strong>
                </div>
                <div class="event-row">
                  <span>Ostatni remis</span>
                  <strong>{{ p.lastDrawAt ? (p.lastDrawAt | date: 'dd.MM.yyyy') : 'Brak' }}</strong>
                </div>
                <div class="event-row">
                  <span>Ostatnia porażka</span>
                  <strong>{{ p.lastLossAt ? (p.lastLossAt | date: 'dd.MM.yyyy') : 'Brak' }}</strong>
                </div>
                <div class="event-row">
                  <span>Ostatni gol</span>
                  <strong>{{ p.lastGoalAt ? (p.lastGoalAt | date: 'dd.MM.yyyy') : 'Brak' }}</strong>
                </div>
                <div class="event-row">
                  <span>Ostatnia asysta</span>
                  <strong>{{ p.lastAssistAt ? (p.lastAssistAt | date: 'dd.MM.yyyy') : 'Brak' }}</strong>
                </div>
                <div class="event-row">
                  <span>Ostatni hattrick</span>
                  <strong>{{ p.lastHattrickAt ? (p.lastHattrickAt | date: 'dd.MM.yyyy') : 'Brak' }}</strong>
                </div>
              </div>
            </div>

            <div class="section-block">
              <h4>🔥 Serie (bieżąca / rekord w lidze)</h4>
              <div class="streaks-grid tabular-nums">
                <div class="streak-chip">
                  <span>Zwycięstwa</span>
                  <strong>{{ p.winStreak.current }} / {{ p.winStreak.best }}</strong>
                </div>
                <div class="streak-chip">
                  <span>Bez porażki</span>
                  <strong>{{ p.unbeatenStreak.current }} / {{ p.unbeatenStreak.best }}</strong>
                </div>
                <div class="streak-chip">
                  <span>Z bramką</span>
                  <strong>{{ p.scoringStreak.current }} / {{ p.scoringStreak.best }}</strong>
                </div>
                <div class="streak-chip">
                  <span>Z 2+ golami</span>
                  <strong>{{ p.braceStreak.current }} / {{ p.braceStreak.best }}</strong>
                </div>
                <div class="streak-chip">
                  <span>Czyste konta</span>
                  <strong>{{ p.cleanSheetStreak.current }} / {{ p.cleanSheetStreak.best }}</strong>
                </div>
                <div class="streak-chip">
                  <span>Remisy</span>
                  <strong>{{ p.drawStreak.current }} / {{ p.drawStreak.best }}</strong>
                </div>
                <div class="streak-chip">
                  <span>Porażki</span>
                  <strong>{{ p.lossStreak.current }} / {{ p.lossStreak.best }}</strong>
                </div>
              </div>
            </div>
          }
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .profile-stats-modal {
        max-width: 620px;
        width: 94%;
        max-height: 88vh;
        overflow-y: auto;
      }
      .profile-hero {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        padding: 12px 14px;
        border-radius: 12px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        margin-bottom: 14px;
      }
      .profile-elo-pill {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        font-size: 0.78rem;
        color: var(--text-muted);
      }
      .profile-elo-pill strong {
        font-size: 1.25rem;
        color: var(--beer-gold);
      }
      .stats-kpis {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
        gap: 8px;
        margin-bottom: 16px;
      }
      .kpi-tile {
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        border-radius: 10px;
        padding: 10px;
        display: flex;
        flex-direction: column;
        gap: 3px;
      }
      .kpi-tile small {
        font-size: 0.74rem;
        color: var(--text-muted);
        font-weight: 600;
      }
      .kpi-tile strong {
        font-size: 1.05rem;
        color: var(--heading-color);
      }
      .section-block {
        margin-bottom: 14px;
      }
      .section-block h4 {
        margin: 0 0 8px;
        font-size: 0.9rem;
        color: var(--heading-color);
      }
      .events-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
        gap: 6px;
      }
      .event-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        padding: 7px 10px;
        border-radius: 8px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        font-size: 0.82rem;
      }
      .event-row span {
        color: var(--text-muted);
      }
      .event-row strong {
        color: var(--text-dark);
      }
      .streaks-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(135px, 1fr));
        gap: 8px;
      }
      .streak-chip {
        padding: 8px 10px;
        border-radius: 8px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .streak-chip span {
        font-size: 0.75rem;
        color: var(--text-muted);
      }
      .streak-chip strong {
        font-size: 0.95rem;
        color: var(--heading-color);
      }
    `,
  ],
})
export class PlayerProfileModalComponent implements OnInit {
  private statsService = inject(StatsService);

  leagueId = input.required<string>();
  playerId = input.required<string>();
  closeOut = output<void>();

  loading = signal(true);
  error = signal<string | null>(null);
  profile = signal<PlayerProfileStatsResponse | null>(null);

  @HostListener('document:keydown.escape')
  onEscape() {
    this.closeOut.emit();
  }

  ngOnInit() {
    this.statsService.getPlayerProfileStats(this.leagueId(), this.playerId()).subscribe({
      next: (data) => {
        this.profile.set(data);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Nie udało się pobrać statystyk gracza.');
        this.loading.set(false);
      },
    });
  }
}
