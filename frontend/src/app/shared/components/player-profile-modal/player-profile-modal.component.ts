import { Component, HostListener, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';
import { PlayerCareerStatsResponse, PlayerProfileStatsResponse, StatsService } from '../../../core/services/stats.service';
import { I18nService } from '../../../core/services/i18n.service';
import { PLAYER_INDIVIDUAL_STATS_SINCE } from '../../../core/config/app-stats.config';
import { PlayerAvatarComponent } from '../player-avatar/player-avatar.component';
import { SpodaLoaderComponent } from '../spoda-loader/spoda-loader.component';
import { SpodaIconComponent } from '../spoda-icon/spoda-icon.component';
import { InfoTooltipComponent } from '../info-tooltip/info-tooltip.component';

@Component({
  selector: 'app-player-profile-modal',
  standalone: true,
  imports: [CommonModule, DatePipe, RouterLink, PlayerAvatarComponent, SpodaLoaderComponent, SpodaIconComponent, InfoTooltipComponent],
  template: `
    <div class="spoda-modal-overlay" (click)="closeOut.emit()">
      <div
        class="spoda-modal-card animate-in"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="i18n.pick('Profil statystyk gracza w lidze', 'Player stats profile in league')"
        (click)="$event.stopPropagation()"
      >
        <div class="spoda-modal-header">
          <h3><app-spoda-icon name="chart" [size]="18" /> {{ i18n.pick('Karta gracza (Liga)', 'Player card (League)') }}</h3>
          <button type="button" class="btn btn--icon" (click)="closeOut.emit()" [attr.aria-label]="i18n.t('common.close')">
            <app-spoda-icon name="x" [size]="16" />
          </button>
        </div>

        <div class="spoda-modal-body">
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
                <span>ELO 2v2 / 1v1</span>
                <strong class="tabular-nums profile-elo-values">
                  <span class="elo-pair-val">
                    {{ (p.currentElo2v2 ?? p.currentElo) | number: '1.0-0' }}
                    @if (isProvisional(p.eloProvisional2v2, p.matchesInFormat2v2)) {
                      <app-info-tooltip [text]="provisionalTooltip('2v2', p.matchesInFormat2v2)" [size]="13" />
                    }
                  </span>
                  <span style="opacity: 0.45; font-weight: 500;">/</span>
                  <span class="elo-pair-val">
                    {{ (p.currentElo1v1 ?? 1000) | number: '1.0-0' }}
                    @if (isProvisional(p.eloProvisional1v1, p.matchesInFormat1v1)) {
                      <app-info-tooltip [text]="provisionalTooltip('1v1', p.matchesInFormat1v1)" [size]="13" />
                    }
                  </span>
                </strong>
              </div>
            </div>

            <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 12px;">
              <div class="ppm-tabs" role="tablist" [attr.aria-label]="i18n.pick('Zakładki karty gracza', 'Player card tabs')">
                <button
                  type="button"
                  role="tab"
                  class="ppm-tab-btn"
                  [class.active]="activeTab() === 'summary'"
                  [attr.aria-selected]="activeTab() === 'summary'"
                  (click)="activeTab.set('summary')"
                >
                  {{ i18n.pick('Podsumowanie', 'Summary') }}
                </button>
                <button
                  type="button"
                  role="tab"
                  class="ppm-tab-btn"
                  [class.active]="activeTab() === 'matches'"
                  [attr.aria-selected]="activeTab() === 'matches'"
                  (click)="activeTab.set('matches')"
                >
                  {{ i18n.pick('Mecze', 'Matches') }}
                  @if (career()) {
                    <span class="ppm-tab-count">{{ filteredRecentMatches().length }}</span>
                  }
                </button>
                <button
                  type="button"
                  role="tab"
                  class="ppm-tab-btn"
                  [class.active]="activeTab() === 'streaks'"
                  [attr.aria-selected]="activeTab() === 'streaks'"
                  (click)="activeTab.set('streaks')"
                >
                  {{ i18n.pick('Serie', 'Streaks') }}
                </button>
                <button
                  type="button"
                  role="tab"
                  class="ppm-tab-btn"
                  [class.active]="activeTab() === 'leagues'"
                  [attr.aria-selected]="activeTab() === 'leagues'"
                  (click)="activeTab.set('leagues')"
                >
                  {{ i18n.pick('Ligi', 'Leagues') }}
                  @if (career()) {
                    <span class="ppm-tab-count">{{ career()!.leagues.length }}</span>
                  }
                </button>
              </div>
              <a
                class="btn btn--secondary btn--sm"
                [routerLink]="['/players', p.playerId]"
                (click)="closeOut.emit()"
              >
                <app-spoda-icon name="chart" [size]="14" /> {{ i18n.pick('Pełny profil kariery', 'Full career profile') }}
              </a>
            </div>

            @if (activeTab() === 'summary') {
            <div class="stats-kpis tabular-nums">
              <div class="kpi-tile">
                <small>{{ i18n.pick('Mecze w lidze', 'League matches') }}</small>
                <strong>{{ p.matchesPlayed }}</strong>
              </div>
              <div class="kpi-tile">
                <small>{{ i18n.pick('W / R / P', 'W / D / L') }}</small>
                <strong>{{ p.wins }} / {{ p.draws }} / {{ p.losses }}</strong>
              </div>
              <div class="kpi-tile">
                <small class="kpi-label-with-info">
                  {{ i18n.pick('Gole w lidze', 'League goals') }}
                  <button
                    type="button"
                    class="info-dot-btn"
                    (click)="showSinceNote.set(!showSinceNote())"
                    [title]="sinceNoteText()"
                    [attr.aria-label]="sinceNoteText()"
                  >ⓘ</button>
                </small>
                <strong style="display:inline-flex;align-items:center;gap:4px;">{{ p.goals }} <app-spoda-icon name="football" [size]="15" /></strong>
              </div>
              <div class="kpi-tile">
                <small class="kpi-label-with-info">
                  {{ i18n.pick('Asysty w lidze', 'League assists') }}
                  <button
                    type="button"
                    class="info-dot-btn"
                    (click)="showSinceNote.set(!showSinceNote())"
                    [title]="sinceNoteText()"
                    [attr.aria-label]="sinceNoteText()"
                  >ⓘ</button>
                </small>
                <strong style="display:inline-flex;align-items:center;gap:4px;">{{ p.assists }} <app-spoda-icon name="assist" [size]="15" /></strong>
              </div>
              @if (p.hattricks > 0) {
                <div class="kpi-tile">
                  <small>{{ i18n.pick('Hattricki', 'Hattricks') }}</small>
                  <strong style="display:inline-flex;align-items:center;gap:4px;">{{ p.hattricks }} <app-spoda-icon name="trophy" [size]="15" /></strong>
                </div>
              }
              @if (p.ownGoals > 0) {
                <div class="kpi-tile">
                  <small>{{ i18n.pick('Samobóje', 'Own goals') }}</small>
                  <strong>{{ p.ownGoals }}</strong>
                </div>
              }
              <div class="kpi-tile">
                <small class="kpi-label-with-info">
                  <span style="display:inline-flex;align-items:center;gap:4px;">{{ i18n.pick('Kartki', 'Cards') }} <app-spoda-icon name="card-yellow" [size]="12" />/<app-spoda-icon name="card-red" [size]="12" /></span>
                  <button
                    type="button"
                    class="info-dot-btn"
                    (click)="showSinceNote.set(!showSinceNote())"
                    [title]="sinceNoteText()"
                    [attr.aria-label]="sinceNoteText()"
                  >ⓘ</button>
                </small>
                <strong>{{ p.yellowCards }} / {{ p.redCards }}</strong>
              </div>
            </div>

            @if (showSinceNote()) {
              <p class="since-footnote animate-in">ⓘ {{ sinceNoteText() }}</p>
            }

            <div class="section-block">
              <h4 style="display:inline-flex;align-items:center;gap:6px;"><app-spoda-icon name="clock" [size]="15" /> {{ i18n.pick('Ostatni raz w lidze', 'Last time in league') }}</h4>
              <div class="events-grid tabular-nums">
                <div class="event-row">
                  <span>{{ i18n.pick('Ostatni mecz', 'Last match') }}</span>
                  <strong>{{ p.lastMatchAt ? (p.lastMatchAt | date: 'dd.MM.yyyy HH:mm') : i18n.pick('Brak', 'None') }}</strong>
                </div>
                <div class="event-row">
                  <span>{{ i18n.pick('Ostatnie zwycięstwo', 'Last win') }}</span>
                  <strong>{{ p.lastWinAt ? (p.lastWinAt | date: 'dd.MM.yyyy') : i18n.pick('Brak', 'None') }}</strong>
                </div>
                <div class="event-row">
                  <span>{{ i18n.pick('Ostatni remis', 'Last draw') }}</span>
                  <strong>{{ p.lastDrawAt ? (p.lastDrawAt | date: 'dd.MM.yyyy') : i18n.pick('Brak', 'None') }}</strong>
                </div>
                <div class="event-row">
                  <span>{{ i18n.pick('Ostatnia porażka', 'Last loss') }}</span>
                  <strong>{{ p.lastLossAt ? (p.lastLossAt | date: 'dd.MM.yyyy') : i18n.pick('Brak', 'None') }}</strong>
                </div>
                <div class="event-row">
                  <span>{{ i18n.pick('Ostatni gol', 'Last goal') }}</span>
                  <strong>{{ p.lastGoalAt ? (p.lastGoalAt | date: 'dd.MM.yyyy') : i18n.pick('Brak', 'None') }}</strong>
                </div>
                <div class="event-row">
                  <span>{{ i18n.pick('Ostatnia asysta', 'Last assist') }}</span>
                  <strong>{{ p.lastAssistAt ? (p.lastAssistAt | date: 'dd.MM.yyyy') : i18n.pick('Brak', 'None') }}</strong>
                </div>
                <div class="event-row">
                  <span>{{ i18n.pick('Ostatni hattrick', 'Last hattrick') }}</span>
                  <strong>{{ p.lastHattrickAt ? (p.lastHattrickAt | date: 'dd.MM.yyyy') : i18n.pick('Brak', 'None') }}</strong>
                </div>
              </div>
            </div>

            @if (p.global; as g) {
              <div class="section-block global-divider">
                <h4 style="display:inline-flex;align-items:center;gap:6px;"><app-spoda-icon name="globe" [size]="15" /> {{ i18n.pick('Globalnie na Śpodzie (wszystkie widoczne ligi)', 'Global on Śpoda (all visible leagues)') }}</h4>
                <div class="stats-kpis tabular-nums" style="margin-bottom: 0;">
                  <div class="kpi-tile kpi-tile--global">
                    <small>{{ i18n.pick('Mecze (globalnie)', 'Matches (global)') }}</small>
                    <strong>{{ g.matchesPlayed }}</strong>
                  </div>
                  <div class="kpi-tile kpi-tile--global">
                    <small>{{ i18n.pick('W / R / P', 'W / D / L') }}</small>
                    <strong>{{ g.wins }} / {{ g.draws }} / {{ g.losses }}</strong>
                  </div>
                  <div class="kpi-tile kpi-tile--global">
                    <small>{{ i18n.pick('Gole (globalnie)', 'Goals (global)') }}</small>
                    <strong style="display:inline-flex;align-items:center;gap:4px;">{{ g.goals }} <app-spoda-icon name="football" [size]="15" /></strong>
                  </div>
                  <div class="kpi-tile kpi-tile--global">
                    <small>{{ i18n.pick('Asysty (globalnie)', 'Assists (global)') }}</small>
                    <strong style="display:inline-flex;align-items:center;gap:4px;">{{ g.assists }} <app-spoda-icon name="assist" [size]="15" /></strong>
                  </div>
                </div>
              </div>
            }
            } @else if (activeTab() === 'matches') {
              @if ((career()?.leagues?.length ?? 0) > 1) {
                <div class="ppm-scope-bar">
                  <button
                    type="button"
                    class="ppm-scope-btn"
                    [class.active]="matchesScope() === 'league'"
                    (click)="matchesScope.set('league')"
                  >{{ i18n.pick('Ta liga', 'This league') }}</button>
                  <button
                    type="button"
                    class="ppm-scope-btn"
                    [class.active]="matchesScope() === 'all'"
                    (click)="matchesScope.set('all')"
                  >{{ i18n.pick('Wszystkie ligi', 'All leagues') }}</button>
                </div>
              }

              @if (filteredRecentMatches().length === 0) {
                <p class="ppm-empty">{{ i18n.pick('Brak zakończonych meczów do wyświetlenia.', 'No finished matches to display.') }}</p>
              } @else {
                <div class="ppm-matches-list">
                  @for (m of filteredRecentMatches(); track m.matchId) {
                    <div class="ppm-match-row">
                      <span
                        class="ppm-res-badge"
                        [class.res-w]="m.result === 'W'"
                        [class.res-d]="m.result === 'D'"
                        [class.res-l]="m.result === 'L'"
                      >
                        {{ m.result === 'W' ? i18n.pick('Z', 'W') : m.result === 'D' ? i18n.pick('R', 'D') : i18n.pick('P', 'L') }}
                      </span>
                      <div class="ppm-match-main">
                        <strong>{{ m.playerTeamName }} {{ m.scoredGoals }}:{{ m.concededGoals }} {{ m.opponentTeamName }}</strong>
                        @if ((m.teammateAliases?.length || 0) > 0 || (m.opponentAliases?.length || 0) > 0) {
                          <small class="ppm-match-lineup">
                            @if ((m.teammateAliases?.length || 0) > 0) {
                              <span>{{ i18n.pick('z:', 'w/') }} {{ m.teammateAliases!.join(', ') }}</span>
                            }
                            @if ((m.teammateAliases?.length || 0) > 0 && (m.opponentAliases?.length || 0) > 0) {
                              <span>·</span>
                            }
                            @if ((m.opponentAliases?.length || 0) > 0) {
                              <span>vs {{ m.opponentAliases!.join(', ') }}</span>
                            }
                          </small>
                        }
                        <small>{{ m.leagueName }} • {{ m.seasonName }} • {{ m.createdAt | date: 'dd.MM.yyyy HH:mm' }}</small>
                      </div>
                      <div class="ppm-match-stats tabular-nums">
                        @if (m.goals > 0) { <span>⚽{{ m.goals }}</span> }
                        @if (m.assists > 0) { <span>👟{{ m.assists }}</span> }
                        @if (m.eloDelta !== null && m.eloDelta !== undefined) {
                          <small [style.color]="m.eloDelta >= 0 ? '#16a34a' : '#dc2626'">
                            {{ m.eloDelta >= 0 ? '+' : '' }}{{ m.eloDelta | number: '1.0-0' }}
                          </small>
                        }
                      </div>
                    </div>
                  }
                </div>
              }
            } @else if (activeTab() === 'streaks') {
            <div class="section-block">
              <h4 style="display:inline-flex;align-items:center;gap:6px;"><app-spoda-icon name="flame" [size]="15" /> {{ i18n.pick('Serie w tej lidze (bieżąca / rekord)', 'League streaks (current / record)') }}</h4>
              <div class="streaks-grid tabular-nums">
                <div class="streak-chip">
                  <span>{{ i18n.pick('Zwycięstwa', 'Wins') }}</span>
                  <strong>{{ p.winStreak.current }} / {{ p.winStreak.best }}</strong>
                </div>
                <div class="streak-chip">
                  <span>{{ i18n.pick('Bez porażki', 'Unbeaten') }}</span>
                  <strong>{{ p.unbeatenStreak.current }} / {{ p.unbeatenStreak.best }}</strong>
                </div>
                <div class="streak-chip">
                  <span>{{ i18n.pick('Z bramką', 'Scoring') }}</span>
                  <strong>{{ p.scoringStreak.current }} / {{ p.scoringStreak.best }}</strong>
                </div>
                <div class="streak-chip">
                  <span>{{ i18n.pick('Z 2+ golami', '2+ goals') }}</span>
                  <strong>{{ p.braceStreak.current }} / {{ p.braceStreak.best }}</strong>
                </div>
                <div class="streak-chip">
                  <span>{{ i18n.pick('Czyste konta', 'Clean sheets') }}</span>
                  <strong>{{ p.cleanSheetStreak.current }} / {{ p.cleanSheetStreak.best }}</strong>
                </div>
                <div class="streak-chip">
                  <span>{{ i18n.pick('Remisy', 'Draws') }}</span>
                  <strong>{{ p.drawStreak.current }} / {{ p.drawStreak.best }}</strong>
                </div>
                <div class="streak-chip">
                  <span>{{ i18n.pick('Porażki', 'Losses') }}</span>
                  <strong>{{ p.lossStreak.current }} / {{ p.lossStreak.best }}</strong>
                </div>
              </div>
            </div>

            @if (p.global; as g) {
              <div class="section-block global-divider">
                <h4 style="display:inline-flex;align-items:center;gap:6px;"><app-spoda-icon name="globe" [size]="15" /> {{ i18n.pick('Serie globalne (bieżąca / rekord)', 'Global streaks (current / record)') }}</h4>
                <div class="streaks-grid tabular-nums">
                  <div class="streak-chip streak-chip--global">
                    <span>{{ i18n.pick('Zwycięstwa', 'Wins') }}</span>
                    <strong>{{ g.winStreak.current }} / {{ g.winStreak.best }}</strong>
                  </div>
                  <div class="streak-chip streak-chip--global">
                    <span>{{ i18n.pick('Bez porażki', 'Unbeaten') }}</span>
                    <strong>{{ g.unbeatenStreak.current }} / {{ g.unbeatenStreak.best }}</strong>
                  </div>
                  <div class="streak-chip streak-chip--global">
                    <span>{{ i18n.pick('Z bramką', 'Scoring') }}</span>
                    <strong>{{ g.scoringStreak.current }} / {{ g.scoringStreak.best }}</strong>
                  </div>
                  <div class="streak-chip streak-chip--global">
                    <span>{{ i18n.pick('Z 2+ golami', '2+ goals') }}</span>
                    <strong>{{ g.braceStreak.current }} / {{ g.braceStreak.best }}</strong>
                  </div>
                  <div class="streak-chip streak-chip--global">
                    <span>{{ i18n.pick('Czyste konta', 'Clean sheets') }}</span>
                    <strong>{{ g.cleanSheetStreak.current }} / {{ g.cleanSheetStreak.best }}</strong>
                  </div>
                  <div class="streak-chip streak-chip--global">
                    <span>{{ i18n.pick('Remisy', 'Draws') }}</span>
                    <strong>{{ g.drawStreak.current }} / {{ g.drawStreak.best }}</strong>
                  </div>
                  <div class="streak-chip streak-chip--global">
                    <span>{{ i18n.pick('Porażki', 'Losses') }}</span>
                    <strong>{{ g.lossStreak.current }} / {{ g.lossStreak.best }}</strong>
                  </div>
                </div>
              </div>
            }
            } @else if (activeTab() === 'leagues') {
              @if (career()?.leagues?.length) {
                <div class="ppm-leagues-list">
                  @for (l of career()!.leagues; track l.leagueId) {
                    <div class="ppm-league-card">
                      <div class="ppm-league-head">
                        <a class="ppm-league-link" [routerLink]="['/league', l.leagueId]" (click)="closeOut.emit()">
                          {{ l.leagueName }}
                        </a>
                        <span class="ppm-league-stats tabular-nums">
                          {{ l.matchesPlayed }} {{ i18n.pick('m.', 'm.') }} · {{ l.wins }}/{{ l.draws }}/{{ l.losses }} ·
                          ELO 2v2: <strong>{{ (l.currentElo2v2 ?? l.currentElo) | number: '1.0-0' }}</strong> ·
                          1v1: <strong>{{ (l.currentElo1v1 ?? 1000) | number: '1.0-0' }}</strong>
                        </span>
                      </div>
                      @if (l.seasons.length > 0) {
                        <div class="ppm-seasons-pills">
                          @for (s of l.seasons; track s.seasonId) {
                            <a class="ppm-season-pill" [routerLink]="['/season', s.seasonId]" (click)="closeOut.emit()">
                              {{ s.seasonName }} ({{ s.wins }}/{{ s.draws }}/{{ s.losses }})
                            </a>
                          }
                        </div>
                      }
                    </div>
                  }
                </div>
              } @else {
                <p class="ppm-empty">{{ i18n.pick('Brak rozegranych meczów w widocznych ligach.', 'No matches played in visible leagues yet.') }}</p>
              }
            }
          }
        </div>
      </div>
    </div>
  `,
  styles: [
    `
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
      .profile-elo-values,
      .elo-pair-val {
        display: inline-flex;
        align-items: center;
        gap: 4px;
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
      .kpi-label-with-info {
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }
      .info-dot-btn {
        border: none;
        background: transparent;
        color: var(--beer-gold);
        font-size: 0.78rem;
        font-weight: 800;
        padding: 0 2px;
        line-height: 1;
        cursor: pointer;
      }
      .since-footnote {
        margin: -8px 0 14px;
        padding: 7px 10px;
        border-radius: 8px;
        background: var(--beer-gold-soft);
        border: 1px solid color-mix(in srgb, var(--beer-gold) 45%, var(--border-color));
        font-size: 0.78rem;
        color: var(--heading-color);
      }
      .global-divider {
        margin-top: 16px;
        padding-top: 14px;
        border-top: 1px dashed var(--border-color);
      }
      .kpi-tile--global,
      .streak-chip--global {
        border-color: color-mix(in srgb, var(--beer-gold) 35%, var(--border-color));
      }
      .ppm-tabs {
        display: inline-flex;
        flex-wrap: wrap;
        gap: 4px;
        padding: 3px;
        border-radius: 10px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
      }
      .ppm-tab-btn {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 5px 10px;
        border: none;
        border-radius: 7px;
        background: transparent;
        color: var(--text-muted);
        font-size: 0.78rem;
        font-weight: 700;
        cursor: pointer;
      }
      .ppm-tab-btn.active {
        background: var(--card-bg);
        color: var(--heading-color);
        box-shadow: var(--shadow-sm);
      }
      .ppm-tab-count {
        padding: 0 5px;
        border-radius: 999px;
        background: var(--beer-gold-soft);
        font-size: 0.7rem;
      }
      .ppm-scope-bar {
        display: inline-flex;
        gap: 4px;
        margin-bottom: 10px;
      }
      .ppm-scope-btn {
        padding: 4px 10px;
        border-radius: 999px;
        border: 1px solid var(--border-color);
        background: var(--surface-bg);
        color: var(--text-muted);
        font-size: 0.75rem;
        font-weight: 700;
        cursor: pointer;
      }
      .ppm-scope-btn.active {
        border-color: var(--beer-gold);
        background: var(--beer-gold-soft);
        color: var(--heading-color);
      }
      .ppm-matches-list,
      .ppm-leagues-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .ppm-match-row {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 10px;
        border-radius: 10px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
      }
      .ppm-res-badge {
        width: 24px;
        height: 24px;
        border-radius: 7px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-weight: 800;
        font-size: 0.75rem;
        color: #fff;
        flex-shrink: 0;
        &.res-w { background: #16a34a; }
        &.res-d { background: #64748b; }
        &.res-l { background: #dc2626; }
      }
      .ppm-match-main {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
        strong { font-size: 0.84rem; color: var(--text-dark); overflow-wrap: anywhere; }
        small { font-size: 0.73rem; color: var(--text-muted); overflow-wrap: anywhere; }
      }
      .ppm-match-lineup {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        color: var(--heading-color) !important;
        font-weight: 600;
      }
      .ppm-match-stats {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 0.78rem;
        font-weight: 700;
        flex-shrink: 0;
      }
      .ppm-league-card {
        padding: 10px 12px;
        border-radius: 10px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .ppm-league-head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      .ppm-league-link {
        font-weight: 800;
        color: var(--heading-color);
        text-decoration: none;
        &:hover { text-decoration: underline; }
      }
      .ppm-league-stats {
        font-size: 0.78rem;
        color: var(--text-muted);
      }
      .ppm-seasons-pills {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .ppm-season-pill {
        padding: 3px 9px;
        border-radius: 999px;
        border: 1px solid var(--border-color);
        background: var(--card-bg);
        color: var(--text-dark);
        font-size: 0.74rem;
        font-weight: 600;
        text-decoration: none;
        &:hover { border-color: var(--beer-gold); }
      }
      .ppm-empty {
        color: var(--text-muted);
        font-size: 0.86rem;
        margin: 8px 0;
      }
    `,
  ],
})
export class PlayerProfileModalComponent implements OnInit {
  private statsService = inject(StatsService);
  public i18n = inject(I18nService);

  leagueId = input.required<string>();
  playerId = input.required<string>();
  closeOut = output<void>();

  readonly individualStatsSince = PLAYER_INDIVIDUAL_STATS_SINCE;
  showSinceNote = signal(false);
  loading = signal(true);
  error = signal<string | null>(null);
  profile = signal<PlayerProfileStatsResponse | null>(null);
  career = signal<PlayerCareerStatsResponse | null>(null);
  activeTab = signal<'summary' | 'matches' | 'streaks' | 'leagues'>('summary');
  matchesScope = signal<'league' | 'all'>('league');

  filteredRecentMatches = computed(() => {
    const list = this.career()?.recentMatches ?? [];
    return this.matchesScope() === 'league'
      ? list.filter((m) => m.leagueId === this.leagueId())
      : list;
  });

  sinceNoteText(): string {
    return this.i18n.pick(
      `Wszystkie indywidualne statystyki gracza (gole, asysty, kartki, serie itd.) są zliczane od daty ${this.individualStatsSince}.`,
      `All individual player statistics (goals, assists, cards, streaks, etc.) have been tracked since ${this.individualStatsSince}.`,
    );
  }

  isProvisional(flag?: boolean, matchesInFormat?: number): boolean {
    if (typeof flag === 'boolean') return flag;
    return typeof matchesInFormat === 'number' && matchesInFormat < 10;
  }

  provisionalTooltip(fmtLabel: '2v2' | '1v1', matchesInFormat?: number): string {
    const count = matchesInFormat ?? 0;
    return this.i18n.pick(
      `Kalibracja rankingu (${fmtLabel}): ${count}/10 meczów (wyższe K=40)`,
      `Rating calibrating (${fmtLabel}): ${count}/10 matches (higher K=40)`,
    );
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    this.closeOut.emit();
  }

  ngOnInit() {
    forkJoin({
      profile: this.statsService.getPlayerProfileStats(this.leagueId(), this.playerId()),
      career: this.statsService
        .getPlayerCareerStats(this.playerId())
        .pipe(catchError(() => of(null))),
    }).subscribe({
      next: ({ profile, career }) => {
        this.profile.set(profile);
        this.career.set(career);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Nie udało się pobrać statystyk gracza.');
        this.loading.set(false);
      },
    });
  }
}
