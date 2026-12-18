import { Component, HostListener, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';
import {
  PlayerCareerStatsResponse,
  PlayerFormatBreakdown,
  PlayerLeagueCareerStats,
  PlayerProfileStatsResponse,
  PlayerSeasonCareerStats,
  StatsMatchFormatFilter,
  StatsService,
  StreakMetric,
  formatDaysSince,
} from '../../../core/services/stats.service';
import { I18nService } from '../../../core/services/i18n.service';
import {
  PLAYER_INDIVIDUAL_STATS_SINCE,
  PLAYER_OWN_GOALS_STATS_SINCE,
  getStatsCutoffFootnote,
} from '../../../core/config/app-stats.config';
import { PlayerAvatarComponent } from '../player-avatar/player-avatar.component';
import { SpodaLoaderComponent } from '../spoda-loader/spoda-loader.component';
import { SpodaIconComponent } from '../spoda-icon/spoda-icon.component';
import { InfoTooltipComponent } from '../info-tooltip/info-tooltip.component';

interface ModalStatsBlockView {
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  teamGoalsScored: number;
  teamGoalsConceded: number;
  cleanSheets: number;
  teamGoalsScoredPerMatch: number | null;
  matchesSinceIndividualStats: number;
  matchesSinceOwnGoalsStats: number;
  goals: number;
  assists: number;
  ownGoals: number;
  yellowCards: number;
  redCards: number;
  hattricks: number;
  goalsPerMatch: number | null;
  assistsPerMatch: number | null;
  goalContribPerMatch: number | null;
  ownGoalsPerMatch: number | null;
}

interface ModalStreaksView {
  winStreak: StreakMetric;
  unbeatenStreak: StreakMetric;
  scoringStreak: StreakMetric;
  braceStreak: StreakMetric;
  cleanSheetStreak: StreakMetric;
  drawStreak: StreakMetric;
  lossStreak: StreakMetric;
}

interface ModalLeagueView {
  league: PlayerLeagueCareerStats;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  seasons: PlayerSeasonCareerStats[];
}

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

            <div class="ppm-toolbar-row">
              @if (showFormatFilter()) {
                <div class="ppm-format-pills" role="group" [attr.aria-label]="i18n.pick('Filtr formatu', 'Format filter')">
                  <button
                    type="button"
                    class="ppm-format-btn"
                    [class.active]="selectedFormat() === 'ALL'"
                    (click)="selectedFormat.set('ALL')"
                  >
                    {{ i18n.pick('Wszystkie', 'All') }}
                  </button>
                  <button
                    type="button"
                    class="ppm-format-btn"
                    [class.active]="selectedFormat() === 'TWO_VS_TWO'"
                    (click)="selectedFormat.set('TWO_VS_TWO')"
                  >
                    2v2
                  </button>
                  <button
                    type="button"
                    class="ppm-format-btn"
                    [class.active]="selectedFormat() === 'ONE_VS_ONE'"
                    (click)="selectedFormat.set('ONE_VS_ONE')"
                  >
                    1v1
                  </button>
                </div>
              }
              <a
                class="btn btn--secondary btn--sm ppm-career-link"
                [routerLink]="['/players', p.playerId]"
                (click)="closeOut.emit()"
              >
                <app-spoda-icon name="chart" [size]="14" /> {{ i18n.pick('Pełny profil kariery', 'Full career profile') }}
              </a>
            </div>

            <div class="ppm-tabs-wrap">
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
                    <span class="ppm-tab-count">{{ filteredLeagues().length }}</span>
                  }
                </button>
              </div>
            </div>

            @if (activeTab() === 'summary') {
              @if (leagueSummary(); as ls) {
                <div class="section-block">
                  <div class="ppm-subhead">
                    <h4><app-spoda-icon name="users" [size]="14" /> {{ currentLeagueName() ? i18n.pick('W lidze: ', 'In league: ') + currentLeagueName() : i18n.pick('Bilans drużynowy w lidze', 'Team record in league') }}</h4>
                    @if (selectedFormat() !== 'ALL') {
                      <span class="format-badge" [class.format-badge--1v1]="selectedFormat() === 'ONE_VS_ONE'">{{ formatLabel(selectedFormat()) }}</span>
                    }
                  </div>
                  <div class="stats-kpis tabular-nums">
                    <div class="kpi-tile">
                      <small>{{ i18n.pick('Mecze', 'Matches') }}</small>
                      <strong>{{ ls.matchesPlayed }}</strong>
                    </div>
                    <div class="kpi-tile">
                      <small>{{ i18n.pick('W / R / P', 'W / D / L') }}</small>
                      <strong>{{ ls.wins }} / {{ ls.draws }} / {{ ls.losses }}</strong>
                      <span class="kpi-sub">{{ winPct(ls.wins, ls.matchesPlayed) }}% {{ i18n.pick('zw.', 'win') }}</span>
                    </div>
                    <div class="kpi-tile">
                      <small>{{ i18n.pick('BZ : BS', 'GF : GA') }}</small>
                      <strong>{{ ls.teamGoalsScored }} : {{ ls.teamGoalsConceded }}</strong>
                      <span class="kpi-sub">
                        {{ i18n.pick('śr. BZ', 'avg GF') }} {{ formatPerMatch(ls.teamGoalsScored, ls.matchesPlayed, ls.teamGoalsScoredPerMatch) }} / {{ i18n.pick('m.', 'm.') }}
                      </span>
                    </div>
                    <div class="kpi-tile">
                      <small>{{ i18n.pick('Czyste konta', 'Clean sheets') }}</small>
                      <strong>{{ ls.cleanSheets }}</strong>
                    </div>
                  </div>
                </div>

                <div class="section-block">
                  <div class="ppm-subhead">
                    <h4>
                      <app-spoda-icon name="football" [size]="14" />
                      {{ i18n.pick('Statystyki indywidualne', 'Individual stats') }}
                      <app-info-tooltip
                        [text]="individualTooltipText(ls.matchesSinceIndividualStats, ls.matchesSinceOwnGoalsStats)"
                        [ariaLabel]="i18n.pick('Zasady liczenia statystyk indywidualnych', 'Individual stats rules')"
                        [size]="13"
                      />
                    </h4>
                    <span class="ppm-subhead-meta">{{ i18n.pick('od', 'since') }} {{ individualStatsSince }}</span>
                  </div>
                  <div class="stats-kpis tabular-nums">
                    <div class="kpi-tile">
                      <small>{{ i18n.pick('Gole ind.', 'Ind. goals') }}</small>
                      <strong class="kpi-val-ico">{{ ls.goals }} <app-spoda-icon name="football" [size]="14" /></strong>
                      <span class="kpi-sub">{{ formatPerMatch(ls.goals, ls.matchesSinceIndividualStats, ls.goalsPerMatch) }} / {{ i18n.pick('m.', 'm.') }}</span>
                    </div>
                    <div class="kpi-tile">
                      <small>{{ i18n.pick('Asysty', 'Assists') }}</small>
                      <strong class="kpi-val-ico">{{ ls.assists }} <app-spoda-icon name="assist" [size]="14" /></strong>
                      <span class="kpi-sub">{{ formatPerMatch(ls.assists, ls.matchesSinceIndividualStats, ls.assistsPerMatch) }} / {{ i18n.pick('m.', 'm.') }}</span>
                    </div>
                    <div class="kpi-tile">
                      <small>{{ i18n.pick('G + A', 'G + A') }}</small>
                      <strong>{{ ls.goals + ls.assists }}</strong>
                      <span class="kpi-sub">{{ formatPerMatch(ls.goals + ls.assists, ls.matchesSinceIndividualStats, ls.goalContribPerMatch) }} / {{ i18n.pick('m.', 'm.') }}</span>
                    </div>
                    <div class="kpi-tile">
                      <small class="kpi-val-ico">
                        {{ i18n.pick('Kartki', 'Cards') }}
                        <app-spoda-icon name="card-yellow" [size]="11" />/<app-spoda-icon name="card-red" [size]="11" />
                      </small>
                      <strong>{{ ls.yellowCards }} / {{ ls.redCards }}</strong>
                      <span class="kpi-sub">{{ formatPerMatch(ls.yellowCards + ls.redCards, ls.matchesSinceIndividualStats) }} / {{ i18n.pick('m.', 'm.') }}</span>
                    </div>
                    <div class="kpi-tile">
                      <small class="kpi-label-with-info">
                        {{ i18n.pick('Samobóje', 'Own goals') }}
                        <app-info-tooltip
                          [text]="ownGoalsTooltipText(ls.matchesSinceOwnGoalsStats)"
                          [ariaLabel]="i18n.pick('Informacja o samobójach', 'Own goals info')"
                          [size]="12"
                        />
                      </small>
                      <strong>{{ ls.ownGoals }}</strong>
                      <span class="kpi-sub">{{ formatPerMatch(ls.ownGoals, ls.matchesSinceOwnGoalsStats, ls.ownGoalsPerMatch) }} / {{ i18n.pick('m.', 'm.') }}</span>
                    </div>
                    @if (ls.hattricks > 0) {
                      <div class="kpi-tile">
                        <small>{{ i18n.pick('Hattricki', 'Hattricks') }}</small>
                        <strong class="kpi-val-ico">{{ ls.hattricks }} <app-spoda-icon name="trophy" [size]="14" /></strong>
                      </div>
                    }
                  </div>
                  <p class="since-footnote">
                    <app-spoda-icon name="info" [size]="13" />
                    <span>{{ cutoffFootnote() }}</span>
                  </p>
                </div>
              }

            <div class="section-block">
              <h4 style="display:inline-flex;align-items:center;gap:6px;"><app-spoda-icon name="clock" [size]="15" /> {{ i18n.pick('Ostatni raz w lidze', 'Last time in league') }}@if (currentLeagueName()) {: {{ currentLeagueName() }}}</h4>
              <div class="events-grid tabular-nums">
                <div class="event-row">
                  <span>{{ i18n.pick('Ostatni mecz', 'Last match') }}</span>
                  <strong>
                    {{ p.lastMatchAt ? (p.lastMatchAt | date: 'dd.MM.yyyy HH:mm') : i18n.pick('Brak', 'None') }}
                    @if (formatLastMatchSince(p.lastMatchAt); as since) {
                      <span style="font-weight: 500; opacity: 0.78;">({{ since }})</span>
                    }
                  </strong>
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

            @if (globalSummary(); as g) {
              <div class="section-block global-divider">
                <h4 style="display:inline-flex;align-items:center;gap:6px;"><app-spoda-icon name="globe" [size]="15" /> {{ i18n.pick('Globalnie na Śpodzie (wszystkie)', 'Global on Śpoda (all)') }}</h4>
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
                    <small>{{ i18n.pick('BZ : BS', 'GF : GA') }}</small>
                    <strong>{{ g.teamGoalsScored }} : {{ g.teamGoalsConceded }}</strong>
                    <span class="kpi-sub">{{ i18n.pick('śr. BZ', 'avg GF') }} {{ formatPerMatch(g.teamGoalsScored, g.matchesPlayed, g.teamGoalsScoredPerMatch) }} / {{ i18n.pick('m.', 'm.') }}</span>
                  </div>
                  <div class="kpi-tile kpi-tile--global">
                    <small>{{ i18n.pick('Gole ind.', 'Ind. goals') }}</small>
                    <strong class="kpi-val-ico">{{ g.goals }} <app-spoda-icon name="football" [size]="14" /></strong>
                    <span class="kpi-sub">{{ formatPerMatch(g.goals, g.matchesSinceIndividualStats, g.goalsPerMatch) }} / {{ i18n.pick('m.', 'm.') }}</span>
                  </div>
                  <div class="kpi-tile kpi-tile--global">
                    <small>{{ i18n.pick('Asysty', 'Assists') }}</small>
                    <strong class="kpi-val-ico">{{ g.assists }} <app-spoda-icon name="assist" [size]="14" /></strong>
                    <span class="kpi-sub">{{ formatPerMatch(g.assists, g.matchesSinceIndividualStats, g.assistsPerMatch) }} / {{ i18n.pick('m.', 'm.') }}</span>
                  </div>
                  @if (g.ownGoals > 0) {
                    <div class="kpi-tile kpi-tile--global">
                      <small>{{ i18n.pick('Samobóje', 'Own goals') }}</small>
                      <strong>{{ g.ownGoals }}</strong>
                      <span class="kpi-sub">{{ formatPerMatch(g.ownGoals, g.matchesSinceOwnGoalsStats, g.ownGoalsPerMatch) }} / {{ i18n.pick('m.', 'm.') }}</span>
                    </div>
                  }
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
                  >{{ currentLeagueName() || i18n.pick('Ta liga', 'This league') }}</button>
                  <button
                    type="button"
                    class="ppm-scope-btn"
                    [class.active]="matchesScope() === 'all'"
                    (click)="matchesScope.set('all')"
                  >{{ i18n.pick('Globalnie na Śpodzie (wszystkie)', 'Global on Śpoda (all)') }}</button>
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
                        <div class="ppm-match-title">
                          <strong>{{ m.playerTeamName }} {{ m.scoredGoals }}:{{ m.concededGoals }} {{ m.opponentTeamName }}</strong>
                          <span class="format-badge" [class.format-badge--1v1]="is1v1(m.matchFormat)">{{ formatLabel(m.matchFormat) }}</span>
                        </div>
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
                        @if (m.goals > 0) {
                          <span class="ppm-stat-chip"><app-spoda-icon name="football" [size]="13" /> {{ m.goals }}</span>
                        }
                        @if (m.assists > 0) {
                          <span class="ppm-stat-chip"><app-spoda-icon name="assist" [size]="13" /> {{ m.assists }}</span>
                        }
                        @if (m.ownGoals > 0) {
                          <span class="ppm-stat-chip ppm-stat-chip--og">SB {{ m.ownGoals }}</span>
                        }
                        @if (m.eloDelta !== null && m.eloDelta !== undefined) {
                          <small [style.color]="m.eloDelta >= 0 ? 'var(--tone-green)' : 'var(--tone-red)'">
                            {{ m.eloDelta >= 0 ? '+' : '' }}{{ m.eloDelta | number: '1.0-0' }}
                          </small>
                        }
                      </div>
                    </div>
                  }
                </div>
              }
            } @else if (activeTab() === 'streaks') {
            @if (leagueStreaks(); as ls) {
              <div class="section-block">
                <h4 style="display:inline-flex;align-items:center;gap:6px;"><app-spoda-icon name="flame" [size]="15" /> {{ currentLeagueName() ? i18n.pick('Serie w lidze: ', 'League streaks: ') + currentLeagueName() + ' ' + i18n.pick('(bieżąca / rekord)', '(current / record)') : i18n.pick('Serie w tej lidze (bieżąca / rekord)', 'League streaks (current / record)') }}</h4>
                <div class="streaks-grid tabular-nums">
                  <div class="streak-chip">
                    <span>{{ i18n.pick('Zwycięstwa', 'Wins') }}</span>
                    <strong>{{ ls.winStreak.current }} / {{ ls.winStreak.best }}</strong>
                  </div>
                  <div class="streak-chip">
                    <span>{{ i18n.pick('Bez porażki', 'Unbeaten') }}</span>
                    <strong>{{ ls.unbeatenStreak.current }} / {{ ls.unbeatenStreak.best }}</strong>
                  </div>
                  <div class="streak-chip">
                    <span>{{ i18n.pick('Z bramką', 'Scoring') }}</span>
                    <strong>{{ ls.scoringStreak.current }} / {{ ls.scoringStreak.best }}</strong>
                  </div>
                  <div class="streak-chip">
                    <span>{{ i18n.pick('Z 2+ golami', '2+ goals') }}</span>
                    <strong>{{ ls.braceStreak.current }} / {{ ls.braceStreak.best }}</strong>
                  </div>
                  <div class="streak-chip">
                    <span>{{ i18n.pick('Czyste konta', 'Clean sheets') }}</span>
                    <strong>{{ ls.cleanSheetStreak.current }} / {{ ls.cleanSheetStreak.best }}</strong>
                  </div>
                  <div class="streak-chip">
                    <span>{{ i18n.pick('Remisy', 'Draws') }}</span>
                    <strong>{{ ls.drawStreak.current }} / {{ ls.drawStreak.best }}</strong>
                  </div>
                  <div class="streak-chip">
                    <span>{{ i18n.pick('Porażki', 'Losses') }}</span>
                    <strong>{{ ls.lossStreak.current }} / {{ ls.lossStreak.best }}</strong>
                  </div>
                </div>
              </div>
            }

            @if (globalStreaks(); as gs) {
              <div class="section-block global-divider">
                <h4 style="display:inline-flex;align-items:center;gap:6px;"><app-spoda-icon name="globe" [size]="15" /> {{ i18n.pick('Globalnie na Śpodzie (wszystkie) — serie (bieżąca / rekord)', 'Global on Śpoda (all) — streaks (current / record)') }}</h4>
                <div class="streaks-grid tabular-nums">
                  <div class="streak-chip streak-chip--global">
                    <span>{{ i18n.pick('Zwycięstwa', 'Wins') }}</span>
                    <strong>{{ gs.winStreak.current }} / {{ gs.winStreak.best }}</strong>
                  </div>
                  <div class="streak-chip streak-chip--global">
                    <span>{{ i18n.pick('Bez porażki', 'Unbeaten') }}</span>
                    <strong>{{ gs.unbeatenStreak.current }} / {{ gs.unbeatenStreak.best }}</strong>
                  </div>
                  <div class="streak-chip streak-chip--global">
                    <span>{{ i18n.pick('Z bramką', 'Scoring') }}</span>
                    <strong>{{ gs.scoringStreak.current }} / {{ gs.scoringStreak.best }}</strong>
                  </div>
                  <div class="streak-chip streak-chip--global">
                    <span>{{ i18n.pick('Z 2+ golami', '2+ goals') }}</span>
                    <strong>{{ gs.braceStreak.current }} / {{ gs.braceStreak.best }}</strong>
                  </div>
                  <div class="streak-chip streak-chip--global">
                    <span>{{ i18n.pick('Czyste konta', 'Clean sheets') }}</span>
                    <strong>{{ gs.cleanSheetStreak.current }} / {{ gs.cleanSheetStreak.best }}</strong>
                  </div>
                  <div class="streak-chip streak-chip--global">
                    <span>{{ i18n.pick('Remisy', 'Draws') }}</span>
                    <strong>{{ gs.drawStreak.current }} / {{ gs.drawStreak.best }}</strong>
                  </div>
                  <div class="streak-chip streak-chip--global">
                    <span>{{ i18n.pick('Porażki', 'Losses') }}</span>
                    <strong>{{ gs.lossStreak.current }} / {{ gs.lossStreak.best }}</strong>
                  </div>
                </div>
              </div>
            }
            } @else if (activeTab() === 'leagues') {
              @if (filteredLeagues().length) {
                <div class="ppm-leagues-list">
                  @for (item of filteredLeagues(); track item.league.leagueId) {
                    <div class="ppm-league-card">
                      <div class="ppm-league-head">
                        <a class="ppm-league-link" [routerLink]="['/league', item.league.leagueId]" (click)="closeOut.emit()">
                          {{ item.league.leagueName }}
                        </a>
                        <span class="ppm-league-stats tabular-nums">
                          {{ item.matchesPlayed }} {{ i18n.pick('m.', 'm.') }} · {{ item.wins }}/{{ item.draws }}/{{ item.losses }} ·
                          ELO 2v2: <strong>{{ (item.league.currentElo2v2 ?? item.league.currentElo) | number: '1.0-0' }}</strong> ·
                          1v1: <strong>{{ (item.league.currentElo1v1 ?? 1000) | number: '1.0-0' }}</strong>
                        </span>
                      </div>
                      @if (item.seasons.length > 0) {
                        <div class="ppm-seasons-pills">
                          @for (s of item.seasons; track s.seasonId) {
                            <a class="ppm-season-pill" [routerLink]="['/season', s.seasonId]" (click)="closeOut.emit()">
                              <span class="format-badge format-badge--tiny" [class.format-badge--1v1]="is1v1(s.matchFormat)">{{ formatLabel(s.matchFormat) }}</span>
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
        margin-bottom: 10px;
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
      .ppm-toolbar-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
        margin-bottom: 10px;
      }
      .ppm-format-pills {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        padding: 3px;
        border-radius: 999px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
      }
      .ppm-format-btn {
        padding: 4px 10px;
        border-radius: 999px;
        border: none;
        background: transparent;
        color: var(--text-muted);
        font-size: 0.75rem;
        font-weight: 700;
        cursor: pointer;

        &.active {
          background: var(--beer-gold-soft);
          color: var(--heading-color);
          box-shadow: inset 0 0 0 1px var(--beer-gold);
        }
      }
      .ppm-career-link {
        margin-left: auto;
      }
      .ppm-tabs-wrap {
        width: 100%;
        margin-bottom: 14px;
      }
      .ppm-tabs {
        display: flex;
        align-items: center;
        gap: 4px;
        width: 100%;
        box-sizing: border-box;
        padding: 3px;
        border-radius: 10px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        overflow-x: auto;
        scrollbar-width: none;
        &::-webkit-scrollbar {
          display: none;
        }
      }
      .ppm-tab-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        flex: 1 0 auto;
        padding: 6px 10px;
        border: none;
        border-radius: 7px;
        background: transparent;
        color: var(--text-muted);
        font-size: 0.78rem;
        font-weight: 700;
        white-space: nowrap;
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
      .ppm-subhead {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
        margin-bottom: 8px;

        h4 {
          margin: 0;
          font-size: 0.86rem;
          color: var(--heading-color);
          display: inline-flex;
          align-items: center;
          gap: 6px;
        }
      }
      .ppm-subhead-meta {
        font-size: 0.72rem;
        font-weight: 600;
        color: var(--text-muted);
      }
      .stats-kpis {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(112px, 1fr));
        gap: 8px;
        margin-bottom: 10px;
      }
      .kpi-tile {
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        border-radius: 10px;
        padding: 9px 10px;
        display: flex;
        flex-direction: column;
        gap: 3px;
        min-width: 0;
      }
      .kpi-tile small {
        font-size: 0.71rem;
        color: var(--text-muted);
        font-weight: 700;
      }
      .kpi-tile strong {
        font-size: 1.02rem;
        color: var(--heading-color);
        overflow-wrap: anywhere;
      }
      .kpi-val-ico {
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }
      .kpi-sub {
        font-size: 0.7rem;
        font-weight: 600;
        color: var(--text-muted);
      }
      .section-block {
        margin-bottom: 14px;
        min-width: 0;
      }
      .section-block h4 {
        margin: 0 0 8px;
        font-size: 0.88rem;
        color: var(--heading-color);
      }
      .events-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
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
        font-size: 0.8rem;
        min-width: 0;
      }
      .event-row span {
        color: var(--text-muted);
        min-width: 0;
      }
      .event-row strong {
        color: var(--text-dark);
        text-align: right;
        flex-shrink: 0;
      }
      .streaks-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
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
        min-width: 0;
      }
      .streak-chip span {
        font-size: 0.74rem;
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
      .since-footnote {
        margin: 8px 0 0;
        padding: 7px 10px;
        border-radius: 8px;
        background: var(--surface-bg);
        border: 1px solid color-mix(in srgb, var(--beer-gold) 40%, var(--border-color));
        font-size: 0.75rem;
        color: var(--text-muted);
        display: flex;
        align-items: flex-start;
        gap: 6px;
        line-height: 1.38;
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
        min-width: 0;
        overflow-x: hidden;
      }
      .ppm-match-row {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 10px;
        border-radius: 10px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        min-width: 0;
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
      .ppm-match-title {
        display: flex;
        align-items: center;
        gap: 5px;
        flex-wrap: wrap;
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
        flex-wrap: wrap;
        font-size: 0.78rem;
        font-weight: 700;
        flex-shrink: 0;
      }
      .ppm-stat-chip {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        color: var(--heading-color);

        &--og {
          padding: 1px 5px;
          border-radius: 5px;
          background: color-mix(in srgb, var(--tone-red) 14%, transparent);
          color: var(--tone-red);
          font-size: 0.7rem;
        }
      }
      .format-badge {
        display: inline-flex;
        align-items: center;
        padding: 1px 6px;
        border-radius: 999px;
        border: 1px solid color-mix(in srgb, var(--beer-gold) 48%, var(--border-color));
        background: var(--beer-gold-soft);
        color: var(--heading-color);
        font-size: 0.67rem;
        font-weight: 800;
        flex-shrink: 0;

        &--1v1 {
          border-color: color-mix(in srgb, var(--tone-blue) 45%, var(--border-color));
          background: color-mix(in srgb, var(--tone-blue) 12%, var(--surface-bg));
        }

        &--tiny {
          font-size: 0.63rem;
          padding: 0 5px;
        }
      }
      .ppm-league-card {
        padding: 10px 12px;
        border-radius: 10px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        display: flex;
        flex-direction: column;
        gap: 8px;
        min-width: 0;
        overflow: hidden;
      }
      .ppm-league-head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
        min-width: 0;
      }
      .ppm-league-link {
        font-weight: 800;
        color: var(--heading-color);
        text-decoration: none;
        overflow-wrap: anywhere;
        &:hover { text-decoration: underline; }
      }
      .ppm-league-stats {
        font-size: 0.76rem;
        color: var(--text-muted);
        overflow-wrap: anywhere;
      }
      .ppm-seasons-pills {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        min-width: 0;
      }
      .ppm-season-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        max-width: 100%;
        padding: 3px 9px;
        border-radius: 999px;
        border: 1px solid var(--border-color);
        background: var(--card-bg);
        color: var(--text-dark);
        font-size: 0.74rem;
        font-weight: 600;
        text-decoration: none;
        overflow-wrap: anywhere;
        &:hover { border-color: var(--beer-gold); }
      }
      .ppm-empty {
        color: var(--text-muted);
        font-size: 0.86rem;
        margin: 8px 0;
      }
      @media (max-width: 440px) {
        .ppm-career-link {
          width: 100%;
          justify-content: center;
          margin-left: 0;
        }
        .ppm-tab-btn {
          padding: 6px 8px;
          font-size: 0.74rem;
        }
        .events-grid {
          grid-template-columns: minmax(0, 1fr);
        }
        .ppm-match-row {
          flex-wrap: wrap;
        }
        .ppm-match-stats {
          width: 100%;
          padding-left: 34px;
        }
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
  readonly ownGoalsStatsSince = PLAYER_OWN_GOALS_STATS_SINCE;
  loading = signal(true);
  error = signal<string | null>(null);
  profile = signal<PlayerProfileStatsResponse | null>(null);
  career = signal<PlayerCareerStatsResponse | null>(null);

  formatLastMatchSince(dateStr: string | null | undefined): string | null {
    return formatDaysSince(dateStr, this.i18n.lang());
  }
  activeTab = signal<'summary' | 'matches' | 'streaks' | 'leagues'>('summary');
  selectedFormat = signal<StatsMatchFormatFilter>('ALL');
  matchesScope = signal<'league' | 'all'>('league');

  readonly cutoffFootnote = computed(() =>
    getStatsCutoffFootnote(this.i18n.lang() === 'en' ? 'en' : 'pl', true),
  );

  readonly currentLeagueName = computed(() =>
    this.profile()?.leagueName ||
    this.career()?.leagues?.find((l) => l.leagueId === this.leagueId())?.leagueName ||
    '',
  );

  readonly has2v2 = computed(() => {
    const p = this.profile();
    if (!p) return false;
    return (p.matchesInFormat2v2 ?? 0) > 0 || (p.formatStats?.['TWO_VS_TWO']?.matchesPlayed ?? 0) > 0 || (p.global?.formatStats?.['TWO_VS_TWO']?.matchesPlayed ?? 0) > 0;
  });

  readonly has1v1 = computed(() => {
    const p = this.profile();
    if (!p) return false;
    return (p.matchesInFormat1v1 ?? 0) > 0 || (p.formatStats?.['ONE_VS_ONE']?.matchesPlayed ?? 0) > 0 || (p.global?.formatStats?.['ONE_VS_ONE']?.matchesPlayed ?? 0) > 0;
  });

  readonly showFormatFilter = computed(() => this.has2v2() && this.has1v1());

  readonly leagueSummary = computed<ModalStatsBlockView | null>(() => {
    const p = this.profile();
    if (!p) return null;
    const fmt = this.selectedFormat();
    if (fmt === 'ALL') {
      return this.toStatsBlock(p);
    }
    return this.fromBreakdown(p.formatStats?.[fmt]);
  });

  readonly globalSummary = computed<ModalStatsBlockView | null>(() => {
    const g = this.profile()?.global;
    if (!g) return null;
    const fmt = this.selectedFormat();
    if (fmt === 'ALL') {
      return this.toStatsBlock(g);
    }
    return this.fromBreakdown(g.formatStats?.[fmt]);
  });

  readonly leagueStreaks = computed<ModalStreaksView | null>(() => {
    const p = this.profile();
    if (!p) return null;
    const fmt = this.selectedFormat();
    if (fmt === 'ALL') return p;
    return this.toStreaksView(p.formatStats?.[fmt]);
  });

  readonly globalStreaks = computed<ModalStreaksView | null>(() => {
    const g = this.profile()?.global;
    if (!g) return null;
    const fmt = this.selectedFormat();
    if (fmt === 'ALL') return g;
    return this.toStreaksView(g.formatStats?.[fmt]);
  });

  filteredRecentMatches = computed(() => {
    const list = this.career()?.recentMatches ?? [];
    const byLeague =
      this.matchesScope() === 'league'
        ? list.filter((m) => m.leagueId === this.leagueId())
        : list;
    const fmt = this.selectedFormat();
    if (fmt === 'ALL') return byLeague;
    return byLeague.filter((m) => this.normalizeFormat(m.matchFormat) === fmt);
  });

  filteredLeagues = computed<ModalLeagueView[]>(() => {
    const leagues = this.career()?.leagues ?? [];
    const fmt = this.selectedFormat();
    if (fmt === 'ALL') {
      return leagues.map((l) => ({
        league: l,
        matchesPlayed: l.matchesPlayed,
        wins: l.wins,
        draws: l.draws,
        losses: l.losses,
        seasons: l.seasons,
      }));
    }
    return leagues
      .map((l) => {
        const b = l.formatStats?.[fmt];
        const seasons = l.seasons.filter((s) => this.normalizeFormat(s.matchFormat) === fmt);
        return {
          league: l,
          matchesPlayed: b?.matchesPlayed ?? 0,
          wins: b?.wins ?? 0,
          draws: b?.draws ?? 0,
          losses: b?.losses ?? 0,
          seasons,
        };
      })
      .filter((item) => item.matchesPlayed > 0 || item.seasons.length > 0);
  });

  private toStatsBlock(src: {
    matchesPlayed: number;
    wins: number;
    draws: number;
    losses: number;
    teamGoalsScored?: number;
    teamGoalsConceded?: number;
    cleanSheets?: number;
    teamGoalsScoredPerMatch?: number | null;
    matchesSinceIndividualStats?: number;
    matchesSinceOwnGoalsStats?: number;
    goals: number;
    assists: number;
    ownGoals: number;
    yellowCards: number;
    redCards: number;
    hattricks: number;
    goalsPerMatch?: number | null;
    assistsPerMatch?: number | null;
    goalContribPerMatch?: number | null;
    ownGoalsPerMatch?: number | null;
  }): ModalStatsBlockView {
    return {
      matchesPlayed: src.matchesPlayed,
      wins: src.wins,
      draws: src.draws,
      losses: src.losses,
      teamGoalsScored: src.teamGoalsScored ?? 0,
      teamGoalsConceded: src.teamGoalsConceded ?? 0,
      cleanSheets: src.cleanSheets ?? 0,
      teamGoalsScoredPerMatch: src.teamGoalsScoredPerMatch ?? null,
      matchesSinceIndividualStats: src.matchesSinceIndividualStats ?? 0,
      matchesSinceOwnGoalsStats: src.matchesSinceOwnGoalsStats ?? 0,
      goals: src.goals,
      assists: src.assists,
      ownGoals: src.ownGoals,
      yellowCards: src.yellowCards,
      redCards: src.redCards,
      hattricks: src.hattricks,
      goalsPerMatch: src.goalsPerMatch ?? null,
      assistsPerMatch: src.assistsPerMatch ?? null,
      goalContribPerMatch: src.goalContribPerMatch ?? null,
      ownGoalsPerMatch: src.ownGoalsPerMatch ?? null,
    };
  }

  private fromBreakdown(b?: PlayerFormatBreakdown): ModalStatsBlockView {
    return {
      matchesPlayed: b?.matchesPlayed ?? 0,
      wins: b?.wins ?? 0,
      draws: b?.draws ?? 0,
      losses: b?.losses ?? 0,
      teamGoalsScored: b?.teamGoalsScored ?? 0,
      teamGoalsConceded: b?.teamGoalsConceded ?? 0,
      cleanSheets: b?.cleanSheets ?? 0,
      teamGoalsScoredPerMatch: b?.teamGoalsScoredPerMatch ?? null,
      matchesSinceIndividualStats: b?.matchesSinceIndividualStats ?? 0,
      matchesSinceOwnGoalsStats: b?.matchesSinceOwnGoalsStats ?? 0,
      goals: b?.goals ?? 0,
      assists: b?.assists ?? 0,
      ownGoals: b?.ownGoals ?? 0,
      yellowCards: b?.yellowCards ?? 0,
      redCards: b?.redCards ?? 0,
      hattricks: b?.hattricks ?? 0,
      goalsPerMatch: b?.goalsPerMatch ?? null,
      assistsPerMatch: b?.assistsPerMatch ?? null,
      goalContribPerMatch: b?.goalContribPerMatch ?? null,
      ownGoalsPerMatch: b?.ownGoalsPerMatch ?? null,
    };
  }

  private toStreaksView(b?: PlayerFormatBreakdown): ModalStreaksView {
    const empty: StreakMetric = { current: 0, best: 0 };
    return {
      winStreak: b?.winStreak ?? empty,
      unbeatenStreak: b?.unbeatenStreak ?? empty,
      scoringStreak: b?.scoringStreak ?? empty,
      braceStreak: b?.braceStreak ?? empty,
      cleanSheetStreak: b?.cleanSheetStreak ?? empty,
      drawStreak: b?.drawStreak ?? empty,
      lossStreak: b?.lossStreak ?? empty,
    };
  }

  normalizeFormat(fmt?: string | null): 'TWO_VS_TWO' | 'ONE_VS_ONE' {
    const upper = (fmt || '').toUpperCase();
    return upper === 'ONE_VS_ONE' || upper === '1V1' ? 'ONE_VS_ONE' : 'TWO_VS_TWO';
  }

  is1v1(fmt?: string | null): boolean {
    return this.normalizeFormat(fmt) === 'ONE_VS_ONE';
  }

  formatLabel(fmt?: string | null): string {
    return this.is1v1(fmt) ? '1v1' : '2v2';
  }

  winPct(wins: number, matches: number): number {
    if (!matches || matches <= 0) return 0;
    return Math.round((wins / matches) * 100);
  }

  formatPerMatch(total: number, denom?: number, backendAvg?: number | null): string {
    if (!denom || denom <= 0) return '—';
    const val = backendAvg != null && Number.isFinite(backendAvg) ? backendAvg : total / denom;
    return val.toFixed(2);
  }

  individualTooltipText(matchesSinceInd: number, matchesSinceOg: number): string {
    return this.i18n.pick(
      `Gole ind., asysty i kartki liczone od ${this.individualStatsSince} (${matchesSinceInd} m.). Samobóje liczone od ${this.ownGoalsStatsSince} (${matchesSinceOg} m.).`,
      `Ind. goals, assists, and cards tracked since ${this.individualStatsSince} (${matchesSinceInd} m.). Own goals tracked since ${this.ownGoalsStatsSince} (${matchesSinceOg} m.).`,
    );
  }

  ownGoalsTooltipText(matchesSinceOg: number): string {
    return this.i18n.pick(
      `Samobóje liczone od ${this.ownGoalsStatsSince} (${matchesSinceOg} m.).`,
      `Own goals tracked since ${this.ownGoalsStatsSince} (${matchesSinceOg} m.).`,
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
