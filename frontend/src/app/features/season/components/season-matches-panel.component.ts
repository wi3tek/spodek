import { Component, computed, inject, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatchBannerComponent } from '../../../shared/components/match-banner/match-banner.component';
import { I18nService } from '../../../core/services/i18n.service';

@Component({
  selector: 'app-season-matches-panel',
  standalone: true,
  imports: [CommonModule, MatchBannerComponent],
  template: `
    <section class="card matches-panel">
      <div class="panel-header matches-header">
        <div class="panel-title-block">
          <h2>
            ⚽ {{ i18n.t('season.matches') }}
            <span class="active-week-badge" [title]="i18n.pick('Zmienisz ją w formularzu dodawania meczu', 'Change it in the match form')">
              {{ i18n.t('season.matchweek') }}: {{ activeMatchweek() }}
            </span>
          </h2>
          <p class="panel-subtitle">{{ i18n.pick('Kliknij ikonę oka na karcie meczu, aby zobaczyć szczegóły i komentarze', 'Click the eye icon on a match card to view details and commentary') }}</p>
        </div>

        @if (canEdit() && !showMatchForm() && season()?.status !== 'FINISHED') {
          <div class="header-actions">
            <button type="button" class="btn btn--primary btn--sm" (click)="addMatchOut.emit()">
              {{ i18n.t('season.addMatch') }}
            </button>
          </div>
        }
      </div>

      <div class="match-list">
        @for (m of paginatedMatches(); track m.id) {
          <div class="match-element animate-in" [class.finished]="m.finished">
            <div class="match-header-row">
              <div class="match-time">{{ m.matchweek }} {{ i18n.t('season.matchweek') }}</div>

              <div class="match-status-center">
                @if (m.finished) {
                  <span class="status-tag">{{ i18n.t('season.finished') }} 🔒</span>
                } @else {
                  <span class="status-tag active">
                    {{ i18n.t('season.live') }}
                    <span class="blinking-ball"><img src="/trionda.png" alt="" /></span>
                  </span>
                }
              </div>

              <div class="header-right-actions">
                <button class="btn-icon view" (click)="viewMatchOut.emit(m)" [title]="i18n.pick('Szczegóły meczu', 'Match details')">👁️</button>
                @if (m.finished) {
                  @if (canEdit() && season()?.status !== 'FINISHED') {
                    <button class="btn-icon delete" (click)="deleteMatchOut.emit(m.id)" [title]="i18n.pick('Usuń ten mecz', 'Delete match')">🗑️</button>
                  }
                } @else if (canEdit() && season()?.status !== 'FINISHED') {
                  <button class="btn-icon edit" (click)="editMatchOut.emit(m)" [title]="i18n.pick('Edytuj mecz', 'Edit match')">✏️</button>
                }
              </div>
            </div>

            <div class="scoreboard-container">
              <app-match-banner
                [homeTeamName]="m.homeSide.teamName"
                [awayTeamName]="m.awaySide.teamName"
                [homeAssetId]="m.homeSide.assetId"
                [awayAssetId]="m.awaySide.assetId"
                [homeLogoUrl]="m.homeSide.logoUrl"
                [awayLogoUrl]="m.awaySide.logoUrl"
                [homeGoals]="m.homeSide.goals"
                [awayGoals]="m.awaySide.goals"
                [matchDate]="m.createdAt"
                [seasonLogoUrl]="season()?.logoUrl"
                [isFinished]="m.finished"
                [homeDetails]="getFullTeamDetails(m.homeSide.teamId, m.homeSide.teamName)"
                [awayDetails]="getFullTeamDetails(m.awaySide.teamId, m.awaySide.teamName)"
                [activeTooltipSide]="
                  activeTooltip() === m.id + '-home'
                    ? 'home'
                    : activeTooltip() === m.id + '-away'
                      ? 'away'
                      : null
                "
                (teamClick)="toggleTooltip(m.id, $event.side, $event.event)"
              ></app-match-banner>
            </div>

            <div class="match-players-split">
              <div class="players-col home-players">
                @for (p of m.homeSide.players; track p.playerId) {
                  <div class="player-entry">
                    <span class="player-alias">{{ p.alias }}</span>
                    <span class="player-stats-mini">
                      @if (p.goals > 0) { <small>⚽{{ p.goals }}</small> }
                      @if (p.assists > 0) { <small>👟{{ p.assists }}</small> }
                      @if (p.ownGoals > 0) { <small [title]="i18n.pick('Samobój', 'Own goal')">({{ i18n.pick('sam.', 'OG') }}{{ p.ownGoals > 1 ? ' ' + p.ownGoals : '' }})</small> }
                    </span>
                  </div>
                }
              </div>
              <div class="players-col away-players">
                @for (p of m.awaySide.players; track p.playerId) {
                  <div class="player-entry">
                    <span class="player-stats-mini">
                      @if (p.ownGoals > 0) { <small [title]="i18n.pick('Samobój', 'Own goal')">({{ i18n.pick('sam.', 'OG') }}{{ p.ownGoals > 1 ? ' ' + p.ownGoals : '' }})</small> }
                      @if (p.assists > 0) { <small>👟{{ p.assists }}</small> }
                      @if (p.goals > 0) { <small>⚽{{ p.goals }}</small> }
                    </span>
                    <span class="player-alias">{{ p.alias }}</span>
                  </div>
                }
              </div>
            </div>
          </div>
        } @empty {
          <div class="empty-box">
            <span class="empty-icon">⚽</span>
            <p>{{ i18n.pick('Brak rozegranych meczów w tym sezonie.', 'No matches played in this season yet.') }}</p>
          </div>
        }
      </div>

      @if (totalPages() > 1) {
        <div class="pagination-wrapper">
          <button type="button" class="btn-page" (click)="prevPage()" [disabled]="currentPage() === 1">◀</button>
          <span class="page-info">Strona <strong>{{ currentPage() }}</strong> z {{ totalPages() }}</span>
          <button type="button" class="btn-page" (click)="nextPage()" [disabled]="currentPage() === totalPages()">▶</button>
        </div>
      }
    </section>
  `,
  styles: [
    `
      .matches-header h2 {
        display: flex;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
      }

      .active-week-badge {
        background: var(--gold-gradient);
        color: #1f140a;
        font-size: 0.7rem;
        padding: 4px 10px;
        border-radius: 999px;
        font-weight: 800;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        cursor: help;
      }

      .match-list {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .match-element {
        display: flex;
        flex-direction: column;
        gap: 8px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        border-radius: 16px;
        padding: 12px;
        border-left: 4px solid var(--beer-gold);

        &.finished {
          border-left-color: var(--border-color);
        }
      }

      .match-header-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        position: relative;
        gap: 8px;
      }

      .match-time {
        font-size: 0.74rem;
        color: var(--text-muted);
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }

      .match-status-center {
        display: flex;
        align-items: center;
      }

      .status-tag {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 0.68rem;
        font-weight: 800;
        text-transform: uppercase;
        color: var(--text-muted);

        &.active {
          color: #16a34a;
        }
      }

      .blinking-ball {
        display: inline-flex;
        align-items: center;
        animation: heartbeat-ball 1.2s infinite ease-in-out;

        img {
          height: 22px;
        }
      }

      @keyframes heartbeat-ball {
        0%,
        100% {
          transform: scale(1);
          opacity: 1;
        }
        50% {
          transform: scale(1.25);
          opacity: 0.7;
        }
      }

      .header-right-actions {
        display: flex;
        gap: 6px;
      }

      .scoreboard-container {
        width: 100%;
      }

      .match-players-split {
        display: flex;
        justify-content: space-between;
        padding: 0 10px;
        margin-top: 5px;
      }

      .players-col {
        display: flex;
        flex-direction: column;
        gap: 4px;

        &.home-players {
          align-items: flex-start;
        }
        &.away-players {
          align-items: flex-end;
        }

        .player-entry {
          display: flex;
          align-items: center;
          gap: 5px;
        }

        .player-alias {
          font-size: 0.78rem;
          font-weight: 600;
          color: var(--text-dark);
          background: var(--card-bg);
          padding: 2px 8px;
          border-radius: 6px;
          border: 1px solid var(--border-color);
        }

        .player-stats-mini {
          display: flex;
          gap: 4px;

          small {
            font-size: 0.72rem;
            color: var(--beer-gold);
            font-weight: 800;
          }
        }
      }

      .pagination-wrapper {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 14px;
        margin-top: 18px;
        padding-top: 14px;
        border-top: 1px solid var(--border-color);

        .page-info {
          font-size: 0.86rem;
          color: var(--text-muted);
          strong {
            color: var(--heading-color);
          }
        }

        .btn-page {
          background: var(--surface-bg);
          border: 1px solid var(--border-color);
          color: var(--heading-color);
          width: 38px;
          height: 38px;
          border-radius: 10px;
          display: inline-flex;
          align-items: center;
          justify-content: center;

          &:hover:not(:disabled) {
            border-color: var(--beer-gold);
          }

          &:disabled {
            opacity: 0.35;
            cursor: not-allowed;
          }
        }
      }
    `,
  ],
})
export class SeasonMatchesPanelComponent {
  public i18n = inject(I18nService);
  matches = input<any[]>([]);
  season = input<any | null>(null);
  activeMatchweek = input<number>(1);
  canEdit = input<boolean>(false);
  showMatchForm = input<boolean>(false);
  teams = input<any[]>([]);
  leagueTeamAliases = input<Record<string, string>>({});

  addMatchOut = output<void>();
  editMatchOut = output<any>();
  deleteMatchOut = output<string>();
  viewMatchOut = output<any>();

  currentPage = signal(1);
  readonly pageSize = 7;
  activeTooltip = signal<string | null>(null);

  totalPages = computed(() => Math.ceil(this.matches().length / this.pageSize));

  paginatedMatches = computed(() => {
    const startIndex = (this.currentPage() - 1) * this.pageSize;
    return this.matches().slice(startIndex, startIndex + this.pageSize);
  });

  nextPage() {
    if (this.currentPage() < this.totalPages()) {
      this.currentPage.update((p) => p + 1);
    }
  }

  prevPage() {
    if (this.currentPage() > 1) {
      this.currentPage.update((p) => p - 1);
    }
  }

  toggleTooltip(id: string, side: 'home' | 'away', event: Event) {
    event.stopPropagation();
    const key = `${id}-${side}`;
    this.activeTooltip.set(this.activeTooltip() === key ? null : key);
  }

  getFullTeamDetails(teamId: string, fallbackName: string) {
    if (!teamId) return { name: fallbackName, alias: null };
    const team = this.teams().find((t) => t.id === teamId);
    const leagueAlias = this.leagueTeamAliases()[teamId];
    return {
      name: this.i18n.resolveTeamName(team, null, fallbackName),
      alias: leagueAlias || team?.alias || null,
    };
  }
}
