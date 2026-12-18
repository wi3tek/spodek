import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CommonService } from '../../core/services/common.service';
import { HeaderService } from '../../core/services/header.service';
import { I18nService } from '../../core/services/i18n.service';
import {
  PlayerCareerStatsResponse,
  PlayerFormatBreakdown,
  PlayerLeagueCareerStats,
  PlayerRecentMatch,
  PlayerSeasonCareerStats,
  StatsMatchFormatFilter,
  StatsService,
  calendarDaysSince,
  formatDaysSince,
} from '../../core/services/stats.service';
import {
  PLAYER_INDIVIDUAL_STATS_SINCE,
  PLAYER_OWN_GOALS_STATS_SINCE,
  getStatsCutoffFootnote,
} from '../../core/config/app-stats.config';
import { InfoTooltipComponent } from '../../shared/components/info-tooltip/info-tooltip.component';
import { SpodaIconComponent } from '../../shared/components/spoda-icon/spoda-icon.component';
import { PlayerAvatarComponent } from '../../shared/components/player-avatar/player-avatar.component';

interface CareerStatsView {
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  winRatio: number;
  winPercentage: number;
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
  goalsPerMatch: number | null;
  assistsPerMatch: number | null;
  goalContribPerMatch: number | null;
  ownGoalsPerMatch: number | null;
}

interface FilteredLeagueView {
  league: PlayerLeagueCareerStats;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  teamGoalsScored: number;
  teamGoalsConceded: number;
  goals: number;
  assists: number;
  winRatio: number;
  winPercentage: number;
  seasons: PlayerSeasonCareerStats[];
}

@Component({
  selector: 'app-player-career-stats',
  standalone: true,
  imports: [CommonModule, DatePipe, DecimalPipe, RouterLink, InfoTooltipComponent, SpodaIconComponent, PlayerAvatarComponent],
  template: `
    <div class="dashboard-container career-page">
      @if (loading()) {
        <section class="masthead-card" aria-busy="true">
          <div class="masthead-main career-skeleton-main">
            <div class="spoda-skeleton spoda-skeleton--line" style="width: 140px;"></div>
            <div class="career-skeleton-hero">
              <div class="spoda-skeleton" style="width: 48px; height: 48px; border-radius: 50%; flex-shrink: 0;"></div>
              <div class="spoda-skeleton spoda-skeleton--line" style="width: 220px; max-width: 70%; height: 24px;"></div>
            </div>
            <div class="career-skeleton-pills">
              <div class="spoda-skeleton spoda-skeleton--pill"></div>
              <div class="spoda-skeleton spoda-skeleton--pill"></div>
              <div class="spoda-skeleton spoda-skeleton--pill"></div>
            </div>
          </div>
        </section>
        <div class="career-skeleton-tabs" aria-busy="true">
          <div class="spoda-skeleton spoda-skeleton--pill" style="width: 110px; height: 36px;"></div>
          <div class="spoda-skeleton spoda-skeleton--pill" style="width: 130px; height: 36px;"></div>
          <div class="spoda-skeleton spoda-skeleton--pill" style="width: 140px; height: 36px;"></div>
        </div>
        <div class="card career-skeleton-card" aria-busy="true">
          <div class="spoda-skeleton spoda-skeleton--line" style="width: 180px; height: 18px;"></div>
          <div class="totals-grid">
            <div class="spoda-skeleton spoda-skeleton--card"></div>
            <div class="spoda-skeleton spoda-skeleton--card"></div>
            <div class="spoda-skeleton spoda-skeleton--card"></div>
            <div class="spoda-skeleton spoda-skeleton--card"></div>
          </div>
          <div class="spoda-skeleton spoda-skeleton--line" style="width: 210px; height: 18px; margin-top: 6px;"></div>
          <div class="totals-grid">
            <div class="spoda-skeleton spoda-skeleton--card"></div>
            <div class="spoda-skeleton spoda-skeleton--card"></div>
            <div class="spoda-skeleton spoda-skeleton--card"></div>
            <div class="spoda-skeleton spoda-skeleton--card"></div>
            <div class="spoda-skeleton spoda-skeleton--card"></div>
          </div>
        </div>
        <div class="card career-skeleton-card" aria-busy="true">
          <div class="spoda-skeleton spoda-skeleton--line" style="width: 160px; height: 18px;"></div>
          <div class="spoda-skeleton spoda-skeleton--line" style="width: 100%; height: 52px;"></div>
          <div class="spoda-skeleton spoda-skeleton--line" style="width: 100%; height: 52px;"></div>
          <div class="spoda-skeleton spoda-skeleton--line" style="width: 100%; height: 52px;"></div>
        </div>
      } @else if (error()) {
        <div class="card center-box">
          <p class="err-msg">{{ error() }}</p>
          <a routerLink="/profile" class="btn btn--secondary btn--sm">{{ i18n.pick('Powrót do profilu', 'Back to profile') }}</a>
        </div>
      } @else if (career(); as c) {
        <!-- MASTHEAD GRACZA -->
        <section class="masthead-card animate-in">
          <div class="masthead-main">
            <span class="masthead-eyebrow"><app-spoda-icon name="chart" [size]="14" /> {{ i18n.pick('KARIERA ZAWODNIKA', 'PLAYER CAREER') }}</span>
            <div class="career-hero-row">
              <app-player-avatar [alias]="c.alias" [imageUrl]="c.imageUrl" [showAlias]="false" avatarSize="48px" />
              <div class="career-identity">
                <h1 class="masthead-title" [class.is-name-medium]="c.alias.length >= 15 && c.alias.length < 20" [class.is-name-compact]="c.alias.length >= 20">{{ c.alias }}</h1>
              </div>
            </div>
            <div class="masthead-pills">
              <span class="masthead-pill"><app-spoda-icon name="stadium" [size]="13" /> {{ i18n.pick('Ligi:', 'Leagues:') }} {{ c.totals.leaguesCount }}</span>
              <span class="masthead-pill"><app-spoda-icon name="calendar" [size]="13" /> {{ i18n.pick('Sezony:', 'Seasons:') }} {{ c.totals.seasonsCount }}</span>
              <span class="masthead-pill masthead-pill--gold"><app-spoda-icon name="star" [size]="13" /> Max ELO: {{ c.totals.highestCurrentElo | number: '1.0-0' }}</span>
              @if (c.totals.seasonTitlesCount > 0) {
                <span
                  class="masthead-pill trophy-pill trophy-pill--gold"
                  [title]="i18n.pick('Mistrzostwo Sezonu', 'Season Championship')"
                >👑 ×{{ c.totals.seasonTitlesCount }}</span>
              }
              @if (c.totals.cupTitlesCount > 0) {
                <span
                  class="masthead-pill trophy-pill trophy-pill--gold"
                  [title]="i18n.pick('Wygrany Puchar', 'Cup Winner')"
                >🏆 ×{{ c.totals.cupTitlesCount }}</span>
              }
            </div>
          </div>

          <div class="masthead-actions">
            <a routerLink="/profile" class="btn-glass"><app-spoda-icon name="user" [size]="14" /> {{ i18n.pick('Profil', 'Profile') }}</a>
          </div>
        </section>

        <!-- ZAKŁADKI PROFILU GRACZA + FILTR FORMATU -->
        <div class="career-controls-row">
          <div class="career-tabs-bar" role="tablist" [attr.aria-label]="i18n.pick('Sekcje profilu gracza', 'Player profile sections')">
            <button
              type="button"
              class="career-tab-btn"
              role="tab"
              [attr.aria-selected]="activeTab() === 'stats'"
              [class.active]="activeTab() === 'stats'"
              (click)="activeTab.set('stats')"
            >
              <app-spoda-icon name="target" [size]="15" /> {{ i18n.pick('Statystyki', 'Stats') }}
            </button>
            <button
              type="button"
              class="career-tab-btn"
              role="tab"
              [attr.aria-selected]="activeTab() === 'leagues'"
              [class.active]="activeTab() === 'leagues'"
              (click)="activeTab.set('leagues')"
            >
              <app-spoda-icon name="stadium" [size]="15" /> {{ i18n.pick('Ligi i trofea', 'Leagues & trophies') }}
            </button>
            @if (c.funFacts.length > 0 || lastMatchTrivia()) {
              <button
                type="button"
                class="career-tab-btn"
                role="tab"
                [attr.aria-selected]="activeTab() === 'trivia'"
                [class.active]="activeTab() === 'trivia'"
                (click)="activeTab.set('trivia')"
              >
                <app-spoda-icon name="trophy" [size]="15" /> {{ i18n.pick('Rekordy i ciekawostki', 'Records & trivia') }}
              </button>
            }
          </div>

          @if (showFormatFilter() && activeTab() !== 'trivia') {
            <div class="format-filter-pills" role="group" [attr.aria-label]="i18n.pick('Filtr formatu meczów', 'Match format filter')">
              <button
                type="button"
                class="format-pill-btn"
                [class.active]="selectedFormat() === 'ALL'"
                (click)="selectedFormat.set('ALL')"
              >
                {{ i18n.pick('Wszystkie', 'All') }}
              </button>
              <button
                type="button"
                class="format-pill-btn"
                [class.active]="selectedFormat() === 'TWO_VS_TWO'"
                (click)="selectedFormat.set('TWO_VS_TWO')"
              >
                2v2
              </button>
              <button
                type="button"
                class="format-pill-btn"
                [class.active]="selectedFormat() === 'ONE_VS_ONE'"
                (click)="selectedFormat.set('ONE_VS_ONE')"
              >
                1v1
              </button>
            </div>
          }
        </div>

        <!-- PODSUMOWANIE CAŁEJ KARIERY + OSTATNIE MECZE -->
        @if (activeTab() === 'stats') {
          @if (activeTotals(); as t) {
            <section class="card career-totals-card animate-in">
              <div class="section-head-with-note">
                <h2><app-spoda-icon name="chart" [size]="18" /> {{ i18n.pick('Statystyki ogólne', 'Overall stats') }}</h2>
                @if (selectedFormat() !== 'ALL') {
                  <span class="active-format-chip">{{ formatLabel(selectedFormat()) }}</span>
                }
              </div>

              <!-- BLOK 1: DRUŻYNOWE -->
              <div class="kpi-group">
                <div class="kpi-group-head">
                  <h3><app-spoda-icon name="users" [size]="15" /> {{ i18n.pick('Statystyki drużynowe', 'Team stats') }}</h3>
                  <span class="kpi-group-hint">{{ i18n.pick('Globalnie na Śpodzie (wszystkie)', 'Global on Śpoda (all)') }}</span>
                </div>
                <div class="totals-grid tabular-nums">
                  <div class="kpi-tile">
                    <small>{{ i18n.pick('Mecze', 'Matches') }}</small>
                    <strong>{{ t.matchesPlayed }}</strong>
                  </div>
                  <div class="kpi-tile">
                    <small>{{ i18n.pick('Z / R / P', 'W / D / L') }}</small>
                    <strong>{{ t.wins }} / {{ t.draws }} / {{ t.losses }}</strong>
                    <span class="kpi-sub">{{ t.winPercentage }}% {{ i18n.pick('zw.', 'win') }}</span>
                  </div>
                  <div class="kpi-tile">
                    <small>{{ i18n.pick('Bramki drużyny (BZ : BS)', 'Team goals (GF : GA)') }}</small>
                    <strong>{{ t.teamGoalsScored }} : {{ t.teamGoalsConceded }}</strong>
                    <span class="kpi-sub">
                      {{ i18n.pick('śr. BZ', 'avg GF') }} {{ formatPerMatch(t.teamGoalsScored, t.matchesPlayed, t.teamGoalsScoredPerMatch) }} / {{ i18n.pick('mecz', 'match') }}
                    </span>
                  </div>
                  <div class="kpi-tile">
                    <small>{{ i18n.pick('Czyste konta', 'Clean sheets') }}</small>
                    <strong>{{ t.cleanSheets }}</strong>
                  </div>
                  <div class="kpi-tile">
                    <small>{{ i18n.pick('WSP.W (% zw.)', 'WIN RATIO (%)') }}</small>
                    <strong>{{ t.winRatio | number: '1.2-2' }}</strong>
                    <span class="kpi-sub">{{ t.winPercentage }}%</span>
                  </div>
                </div>
              </div>

              <!-- BLOK 2: INDYWIDUALNE -->
              <div class="kpi-group kpi-group--individual">
                <div class="kpi-group-head">
                  <h3>
                    <app-spoda-icon name="football" [size]="15" />
                    {{ i18n.pick('Statystyki indywidualne', 'Individual stats') }}
                    <app-info-tooltip
                      [text]="individualTooltipText(t.matchesSinceIndividualStats, t.matchesSinceOwnGoalsStats)"
                      [ariaLabel]="i18n.pick('Zasady liczenia statystyk indywidualnych', 'Individual stats counting rules')"
                      [size]="14"
                    />
                  </h3>
                  <span class="kpi-group-hint">
                    {{ i18n.pick('od', 'since') }} {{ individualStatsSince }} ({{ t.matchesSinceIndividualStats }} {{ i18n.pick('m.', 'm.') }})
                  </span>
                </div>
                <div class="totals-grid tabular-nums">
                  <div class="kpi-tile">
                    <small>{{ i18n.pick('Gole ind.', 'Ind. goals') }}</small>
                    <strong class="kpi-val-icon">
                      {{ t.goals }} <app-spoda-icon name="football" [size]="15" />
                    </strong>
                    <span class="kpi-sub">
                      {{ formatPerMatch(t.goals, t.matchesSinceIndividualStats, t.goalsPerMatch) }} / {{ i18n.pick('mecz', 'match') }}
                    </span>
                  </div>
                  <div class="kpi-tile">
                    <small>{{ i18n.pick('Asysty', 'Assists') }}</small>
                    <strong class="kpi-val-icon">
                      {{ t.assists }} <app-spoda-icon name="assist" [size]="15" />
                    </strong>
                    <span class="kpi-sub">
                      {{ formatPerMatch(t.assists, t.matchesSinceIndividualStats, t.assistsPerMatch) }} / {{ i18n.pick('mecz', 'match') }}
                    </span>
                  </div>
                  <div class="kpi-tile">
                    <small>{{ i18n.pick('Kanadyjka (G + A)', 'G + A') }}</small>
                    <strong>{{ t.goals + t.assists }}</strong>
                    <span class="kpi-sub">
                      {{ formatPerMatch(t.goals + t.assists, t.matchesSinceIndividualStats, t.goalContribPerMatch) }} / {{ i18n.pick('mecz', 'match') }}
                    </span>
                  </div>
                  <div class="kpi-tile">
                    <small class="kpi-val-icon">
                      {{ i18n.pick('Kartki', 'Cards') }}
                      <app-spoda-icon name="card-yellow" [size]="12" />/<app-spoda-icon name="card-red" [size]="12" />
                    </small>
                    <strong>{{ t.yellowCards }} / {{ t.redCards }}</strong>
                    <span class="kpi-sub">
                      {{ formatPerMatch(t.yellowCards + t.redCards, t.matchesSinceIndividualStats) }} / {{ i18n.pick('mecz', 'match') }}
                    </span>
                  </div>
                  <div class="kpi-tile">
                    <small class="kpi-with-info">
                      {{ i18n.pick('Samobóje', 'Own goals') }}
                      <app-info-tooltip
                        [text]="ownGoalsTooltipText(t.matchesSinceOwnGoalsStats)"
                        [ariaLabel]="i18n.pick('Informacja o samobójach', 'Own goals info')"
                        [size]="13"
                      />
                    </small>
                    <strong>{{ t.ownGoals }}</strong>
                    <span class="kpi-sub">
                      {{ formatPerMatch(t.ownGoals, t.matchesSinceOwnGoalsStats, t.ownGoalsPerMatch) }} / {{ i18n.pick('mecz', 'match') }}
                      · {{ i18n.pick('od', 'since') }} {{ ownGoalsStatsSince }}
                    </span>
                  </div>
                </div>
              </div>

              <div class="cutoff-banner">
                <app-spoda-icon name="info" [size]="15" />
                <span>{{ cutoffFootnote() }}</span>
              </div>
            </section>
          }

          <!-- OSTATNIE MECZE -->
          <section class="card career-recent-card animate-in">
            <div class="section-head-with-note">
              <h2><app-spoda-icon name="clock" [size]="18" /> {{ i18n.pick('Ostatnie mecze', 'Recent matches') }}</h2>
              @if (filteredRecentMatches().length > 0) {
                <span class="spoda-badge">{{ filteredRecentMatches().length }}</span>
              }
            </div>

            @if (filteredRecentMatches().length === 0) {
              <p class="empty-inline-msg">
                {{ i18n.pick('Brak zakończonych meczów w wybranym formacie.', 'No finished matches in the selected format.') }}
              </p>
            } @else {
              <div class="recent-matches-list">
                @for (m of filteredRecentMatches(); track m.matchId) {
                  <div class="recent-match-row">
                    <span
                      class="result-badge"
                      [class.res-w]="m.result === 'W'"
                      [class.res-d]="m.result === 'D'"
                      [class.res-l]="m.result === 'L'"
                    >
                      {{ m.result === 'W' ? i18n.pick('Z', 'W') : m.result === 'D' ? i18n.pick('R', 'D') : i18n.pick('P', 'L') }}
                    </span>
                    <div class="rm-main">
                      <div class="rm-title-line">
                        <strong>{{ m.playerTeamName }} {{ m.scoredGoals }}:{{ m.concededGoals }} {{ m.opponentTeamName }}</strong>
                        <span class="format-badge" [class.format-badge--1v1]="is1v1(m.matchFormat)">
                          {{ formatLabel(m.matchFormat) }}
                        </span>
                      </div>
                      @if ((m.teammateAliases?.length || 0) > 0 || (m.opponentAliases?.length || 0) > 0) {
                        <small class="rm-lineup">
                          @if ((m.teammateAliases?.length || 0) > 0) {
                            <span>{{ i18n.pick('z:', 'w/') }} {{ m.teammateAliases!.join(', ') }}</span>
                          }
                          @if ((m.teammateAliases?.length || 0) > 0 && (m.opponentAliases?.length || 0) > 0) {
                            <span class="rm-sep" aria-hidden="true">·</span>
                          }
                          @if ((m.opponentAliases?.length || 0) > 0) {
                            <span>vs {{ m.opponentAliases!.join(', ') }}</span>
                          }
                        </small>
                      }
                      <small class="rm-meta">{{ m.leagueName }} • {{ m.seasonName }} • {{ m.createdAt | date: 'dd.MM.yyyy HH:mm' }}</small>
                    </div>
                    <div class="rm-stats tabular-nums">
                      @if (m.goals > 0) {
                        <span class="rm-stat-chip"><app-spoda-icon name="football" [size]="13" /> {{ m.goals }}</span>
                      }
                      @if (m.assists > 0) {
                        <span class="rm-stat-chip"><app-spoda-icon name="assist" [size]="13" /> {{ m.assists }}</span>
                      }
                      @if (m.ownGoals > 0) {
                        <span class="rm-stat-chip rm-stat-chip--og" [title]="i18n.pick('Bramka samobójcza', 'Own goal')">SB {{ m.ownGoals }}</span>
                      }
                      @if (m.yellowCards > 0) {
                        <span class="rm-stat-chip"><app-spoda-icon name="card-yellow" [size]="12" /> {{ m.yellowCards }}</span>
                      }
                      @if (m.redCards > 0) {
                        <span class="rm-stat-chip"><app-spoda-icon name="card-red" [size]="12" /> {{ m.redCards }}</span>
                      }
                      @if (m.eloDelta !== null && m.eloDelta !== undefined) {
                        <small class="rm-elo-delta" [class.pos]="m.eloDelta >= 0" [class.neg]="m.eloDelta < 0">
                          {{ m.eloDelta >= 0 ? '+' : '' }}{{ m.eloDelta | number: '1.0-0' }}
                        </small>
                      }
                    </div>
                  </div>
                }
              </div>
            }
          </section>
        }

        <!-- CIEKAWOSTKI -->
        @if (activeTab() === 'trivia' && (c.funFacts.length > 0 || lastMatchTrivia())) {
          <section class="card fun-facts-section animate-in">
            <h2><app-spoda-icon name="trophy" [size]="18" /> {{ i18n.pick('Ciekawostki i rekordy', 'Trivia & records') }}</h2>
            <div class="fun-facts-grid">
              @if (lastMatchTrivia(); as lm) {
                <article class="fun-fact-card">
                  <div class="fact-head">
                    <span class="fact-icon">⏱️</span>
                    <h3>{{ i18n.pick('Ostatnio na murawie', 'Last on the pitch') }}</h3>
                  </div>
                  <p class="fact-desc">{{ lm.note }}</p>
                  <div class="fact-items">
                    <div class="fact-row">
                      <span>{{ i18n.pick('Przerwa', 'Since last match') }}</span>
                      <strong>{{ lm.daysLabel }}</strong>
                    </div>
                    <div class="fact-row">
                      <span>{{ i18n.pick('Data meczu', 'Match date') }}</span>
                      <strong>{{ lm.lastMatchAt | date: 'dd.MM.yyyy HH:mm' }}</strong>
                    </div>
                    @if (lm.leagueName) {
                      <div class="fact-row">
                        <span>{{ i18n.pick('Liga', 'League') }}</span>
                        <strong>{{ lm.leagueName }}</strong>
                      </div>
                    }
                  </div>
                </article>
              }
              @for (fact of c.funFacts; track fact.title) {
                <article class="fun-fact-card">
                  <div class="fact-head">
                    <span class="fact-icon">{{ fact.icon }}</span>
                    <h3>{{ fact.title }}</h3>
                  </div>
                  <p class="fact-desc">{{ fact.description }}</p>
                  <div class="fact-items">
                    @for (item of fact.items; track item.label) {
                      <div class="fact-row">
                        <span>{{ item.label }}</span>
                        <strong>{{ item.value }}</strong>
                      </div>
                    }
                  </div>
                </article>
              }
            </div>
          </section>
        }

        <!-- LIGI ORAZ SEZON PO SEZONIE -->
        @if (activeTab() === 'leagues') {
        <section class="leagues-breakdown">
          <div class="section-head-with-note">
            <h2><app-spoda-icon name="stadium" [size]="18" /> {{ i18n.pick('Statystyki w ligach (sezon po sezonie)', 'League stats (season by season)') }}</h2>
            @if (selectedFormat() !== 'ALL') {
              <span class="active-format-chip">{{ formatLabel(selectedFormat()) }}</span>
            }
          </div>
          @for (item of filteredLeagues(); track item.league.leagueId) {
            <article class="card league-career-card animate-in">
              <div class="league-card-top">
                <div class="league-card-info">
                  <h3>
                    <a [routerLink]="['/league', item.league.leagueId]" class="league-link">{{ item.league.leagueName }}</a>
                  </h3>
                  <div class="league-summary-pills tabular-nums">
                    <span class="mini-pill">{{ i18n.pick('Mecze:', 'Matches:') }} <strong>{{ item.matchesPlayed }}</strong></span>
                    <span class="mini-pill">{{ i18n.pick('Z/R/P:', 'W/D/L:') }} <strong>{{ item.wins }}/{{ item.draws }}/{{ item.losses }}</strong></span>
                    <span class="mini-pill">{{ i18n.pick('BZ:BS', 'GF:GA') }} <strong>{{ item.teamGoalsScored }}:{{ item.teamGoalsConceded }}</strong></span>
                    <span class="mini-pill"><app-spoda-icon name="football" [size]="13" /> <strong>{{ item.goals }}</strong></span>
                    <span class="mini-pill"><app-spoda-icon name="assist" [size]="13" /> <strong>{{ item.assists }}</strong></span>
                    <span class="mini-pill mini-pill--gold">
                      ELO 2v2: <strong>{{ (item.league.currentElo2v2 ?? item.league.currentElo) | number: '1.0-0' }}</strong>
                      @if (isProvisional(item.league.eloProvisional2v2, item.league.matchesInFormat2v2)) {
                        <app-info-tooltip [text]="provisionalTooltip('2v2', item.league.matchesInFormat2v2)" [size]="13" />
                      }
                    </span>
                    <span class="mini-pill mini-pill--gold">
                      ELO 1v1: <strong>{{ (item.league.currentElo1v1 ?? 1000) | number: '1.0-0' }}</strong>
                      @if (isProvisional(item.league.eloProvisional1v1, item.league.matchesInFormat1v1)) {
                        <app-info-tooltip [text]="provisionalTooltip('1v1', item.league.matchesInFormat1v1)" [size]="13" />
                      }
                    </span>
                    @if (item.league.seasonTitlesCount > 0) {
                      <span
                        class="mini-pill trophy-pill trophy-pill--gold"
                        [title]="i18n.pick('Mistrzostwo Sezonu', 'Season Championship')"
                      >👑 <strong>×{{ item.league.seasonTitlesCount }}</strong></span>
                    }
                    @if (item.league.cupTitlesCount > 0) {
                      <span
                        class="mini-pill trophy-pill trophy-pill--gold"
                        [title]="i18n.pick('Wygrany Puchar', 'Cup Winner')"
                      >🏆 <strong>×{{ item.league.cupTitlesCount }}</strong></span>
                    }
                  </div>
                </div>
                <span class="win-badge tabular-nums">{{ item.winRatio | number: '1.2-2' }} ({{ item.winPercentage }}%)</span>
              </div>

              @if (item.seasons.length > 0) {
                <div class="table-scroll">
                  <table class="season-breakdown-table tabular-nums">
                    <thead>
                      <tr>
                        <th>{{ i18n.pick('Sezon', 'Season') }}</th>
                        <th>{{ i18n.pick('Miejsce', 'Place') }}</th>
                        <th>{{ i18n.pick('M', 'P') }}</th>
                        <th>{{ i18n.pick('Z / R / P', 'W / D / L') }}</th>
                        <th [title]="i18n.pick('Bramki drużyny zdobyte : stracone', 'Team goals for : against')">{{ i18n.pick('BZ:BS', 'GF:GA') }}</th>
                        <th><span class="th-ico"><app-spoda-icon name="football" [size]="14" /></span></th>
                        <th><span class="th-ico"><app-spoda-icon name="assist" [size]="14" /></span></th>
                        <th>
                          <span class="th-ico">
                            <app-spoda-icon name="card-yellow" [size]="12" />/<app-spoda-icon name="card-red" [size]="12" />
                          </span>
                        </th>
                        <th>ELO</th>
                        <th class="right">{{ i18n.pick('WSP.W', 'WIN%') }}</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (s of item.seasons; track s.seasonId) {
                        <tr>
                          <td>
                            <div class="season-name-row">
                              <a [routerLink]="['/season', s.seasonId]" class="season-link">
                                {{ s.seasonName }}
                              </a>
                              <span class="format-badge" [class.format-badge--1v1]="is1v1(s.matchFormat)">
                                {{ formatLabel(s.matchFormat) }}
                              </span>
                            </div>
                            <small class="season-meta">
                              {{ s.status === 'FINISHED' ? i18n.pick('Zakończony', 'Finished') : i18n.pick('Aktywny', 'Active') }}
                              @if (s.startDate) { • {{ s.startDate | date: 'MM.yyyy' }} }
                            </small>
                          </td>
                          <td>
                            @if (s.status === 'FINISHED') {
                              @if (s.qualified && s.rank != null) {
                                @if (s.rank === 1) {
                                  @if (s.competitionType === 'CUP') {
                                    <span class="rank-badge rank-badge--gold" [title]="i18n.pick('Wygrany Puchar', 'Cup Winner')">🏆 1.</span>
                                  } @else {
                                    <span class="rank-badge rank-badge--gold" [title]="i18n.pick('Mistrzostwo Sezonu', 'Season Championship')">👑 1.</span>
                                  }
                                } @else if (s.rank === 2) {
                                  <span class="rank-badge rank-badge--silver" [title]="i18n.pick('2. miejsce', '2nd place')">🥈 2.</span>
                                } @else if (s.rank === 3) {
                                  <span class="rank-badge rank-badge--bronze" [title]="i18n.pick('3. miejsce', '3rd place')">🥉 3.</span>
                                } @else {
                                  <span class="rank-plain">{{ s.rank }}.</span>
                                }
                              } @else {
                                <span
                                  class="rank-unqualified"
                                  [title]="i18n.pick(
                                    'Rozegrano za mało meczów w sezonie (' + s.matchesPlayed + ' / min. ' + s.minMatchesRequired + ')',
                                    'Too few matches played in season (' + s.matchesPlayed + ' / min. ' + s.minMatchesRequired + ')'
                                  )"
                                >
                                  — <span class="unqualified-ico" aria-hidden="true">(!)</span>
                                </span>
                              }
                            } @else {
                              <span class="rank-active">
                                @if (s.rank != null) {
                                  <strong>{{ s.rank }}.</strong>
                                } @else {
                                  <strong>—</strong>
                                }
                                <span class="rank-live-tag">{{ i18n.pick('w trakcie', 'in progress') }}</span>
                                @if (!s.qualified && s.minMatchesRequired > 0) {
                                  <span
                                    class="unqualified-ico"
                                    [title]="i18n.pick(
                                      'Poniżej minimum meczów (' + s.matchesPlayed + ' / min. ' + s.minMatchesRequired + ')',
                                      'Below minimum matches (' + s.matchesPlayed + ' / min. ' + s.minMatchesRequired + ')'
                                    )"
                                  >(!)</span>
                                }
                              </span>
                            }
                          </td>
                          <td>{{ s.matchesPlayed }}</td>
                          <td>{{ s.wins }} / {{ s.draws }} / {{ s.losses }}</td>
                          <td>{{ s.teamGoalsScored ?? 0 }}:{{ s.teamGoalsConceded ?? 0 }}</td>
                          <td>{{ s.goals }}</td>
                          <td>{{ s.assists }}</td>
                          <td>{{ s.yellowCards }} / {{ s.redCards }}</td>
                          <td><strong>{{ s.endElo | number: '1.0-0' }}</strong></td>
                          <td class="right"><strong>{{ s.winRatio | number: '1.2-2' }}</strong></td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            </article>
          } @empty {
            <div class="card center-box">
              <p>{{ i18n.pick('Ten gracz nie rozegrał jeszcze żadnych zakończonych meczów w wybranym formacie.', 'This player has not played any finished matches in the selected format yet.') }}</p>
            </div>
          }
          <div class="cutoff-banner">
            <app-spoda-icon name="info" [size]="15" />
            <span>{{ cutoffFootnote() }}</span>
          </div>
        </section>
        }
      }
    </div>
  `,
  styles: [
    `
      .career-page {
        display: flex;
        flex-direction: column;
        gap: 18px;
      }
      .career-skeleton-main {
        width: 100%;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .career-skeleton-hero {
        display: flex;
        align-items: center;
        gap: 12px;
      }
      .career-skeleton-pills,
      .career-skeleton-tabs {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
      }
      .career-skeleton-card {
        padding: 18px;
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .career-controls-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
      }
      .career-tabs-bar {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      .career-tab-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 9px 14px;
        border-radius: 999px;
        border: 1px solid var(--border-color);
        background: var(--card-bg);
        color: var(--text-muted);
        font-size: 0.85rem;
        font-weight: 700;
        cursor: pointer;
        transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;

        &:hover {
          color: var(--heading-color);
          border-color: color-mix(in srgb, var(--beer-gold) 45%, var(--border-color));
        }

        &.active {
          background: var(--beer-gold-soft);
          border-color: var(--beer-gold);
          color: var(--heading-color);
        }
      }
      .format-filter-pills {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 3px;
        border-radius: 999px;
        border: 1px solid var(--border-color);
        background: var(--card-bg);
      }
      .format-pill-btn {
        padding: 6px 12px;
        border-radius: 999px;
        border: none;
        background: transparent;
        color: var(--text-muted);
        font-size: 0.8rem;
        font-weight: 700;
        cursor: pointer;
        transition: background-color 0.15s ease, color 0.15s ease;

        &:hover {
          color: var(--heading-color);
        }

        &.active {
          background: var(--beer-gold-soft);
          color: var(--heading-color);
          box-shadow: inset 0 0 0 1px var(--beer-gold);
        }
      }
      .active-format-chip {
        display: inline-flex;
        align-items: center;
        padding: 3px 10px;
        border-radius: 999px;
        background: var(--beer-gold-soft);
        border: 1px solid color-mix(in srgb, var(--beer-gold) 55%, var(--border-color));
        color: var(--heading-color);
        font-size: 0.76rem;
        font-weight: 800;
      }
      .center-box {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 12px;
        padding: 32px;
        text-align: center;
      }
      .err-msg {
        color: var(--tone-red);
        font-weight: 700;
        margin: 0;
      }
      .career-hero-row {
        display: flex;
        align-items: center;
        gap: 12px;
        margin: 4px 0 8px;
      }
      .career-hero-avatar,
      .career-hero-avatar-fallback {
        width: 48px;
        height: 48px;
        border-radius: 50%;
        flex-shrink: 0;
        border: 2px solid color-mix(in srgb, var(--beer-gold) 65%, transparent);
        box-sizing: border-box;
      }
      .career-hero-avatar {
        object-fit: cover;
        background: rgba(255, 255, 255, 0.12);
      }
      .career-hero-avatar-fallback {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        background: rgba(255, 255, 255, 0.14);
        color: #fde68a;
        font-family: 'Montserrat', sans-serif;
        font-size: 1.25rem;
        font-weight: 900;
      }
      .career-identity {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;

        .masthead-title.is-name-medium {
          font-size: clamp(1rem, 2.5vw, 1.38rem);
        }

        .masthead-title.is-name-compact {
          font-size: clamp(0.92rem, 2.2vw, 1.2rem);
        }
      }
      .kpi-group {
        margin-top: 14px;
      }
      .kpi-group--individual {
        padding-top: 14px;
        border-top: 1px dashed var(--border-color);
      }
      .kpi-group-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
        margin-bottom: 8px;

        h3 {
          margin: 0;
          font-size: 0.9rem;
          color: var(--heading-color);
          display: inline-flex;
          align-items: center;
          gap: 6px;
        }
      }
      .kpi-group-hint {
        font-size: 0.76rem;
        font-weight: 600;
        color: var(--text-muted);
      }
      .totals-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
        gap: 10px;
      }
      .kpi-tile {
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        border-radius: 12px;
        padding: 12px 10px;
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
        overflow: hidden;

        small {
          font-size: 0.72rem;
          color: var(--text-muted);
          font-weight: 700;
          text-transform: uppercase;
        }
        strong {
          font-size: clamp(0.95rem, 2.5vw, 1.14rem);
          color: var(--heading-color);
          overflow-wrap: anywhere;
        }
      }
      .kpi-val-icon {
        display: inline-flex;
        align-items: center;
        gap: 5px;
      }
      .kpi-sub {
        font-size: 0.74rem;
        color: var(--text-muted);
        font-weight: 600;
      }
      .kpi-with-info {
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }
      .cutoff-banner {
        margin-top: 14px;
        padding: 9px 12px;
        border-radius: 10px;
        background: var(--surface-bg);
        border: 1px solid color-mix(in srgb, var(--beer-gold) 38%, var(--border-color));
        color: var(--text-muted);
        font-size: 0.78rem;
        font-weight: 600;
        display: flex;
        align-items: flex-start;
        gap: 7px;
        line-height: 1.4;
      }
      .recent-matches-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
        margin-top: 12px;
      }
      .recent-match-row {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 12px;
        border-radius: 10px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        min-width: 0;
      }
      .result-badge {
        width: 26px;
        height: 26px;
        border-radius: 8px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-weight: 800;
        font-size: 0.8rem;
        flex-shrink: 0;
        color: #fff;
        &.res-w { background: #16a34a; }
        &.res-d { background: #64748b; }
        &.res-l { background: #dc2626; }
      }
      .rm-main {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .rm-title-line {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;

        strong {
          font-size: 0.88rem;
          color: var(--text-dark);
          overflow-wrap: anywhere;
        }
      }
      .rm-lineup {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px;
        font-size: 0.76rem;
        font-weight: 600;
        color: var(--heading-color);
      }
      .rm-sep {
        opacity: 0.5;
      }
      .rm-meta {
        font-size: 0.74rem;
        color: var(--text-muted);
        overflow-wrap: anywhere;
      }
      .rm-stats {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
        justify-content: flex-end;
        font-size: 0.8rem;
        font-weight: 700;
        flex-shrink: 0;
      }
      .rm-stat-chip {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        color: var(--heading-color);

        &--og {
          padding: 1px 5px;
          border-radius: 6px;
          background: color-mix(in srgb, var(--tone-red) 14%, transparent);
          color: var(--tone-red);
          font-size: 0.72rem;
        }
      }
      .rm-elo-delta {
        font-weight: 800;
        &.pos { color: var(--tone-green); }
        &.neg { color: var(--tone-red); }
      }
      .format-badge {
        display: inline-flex;
        align-items: center;
        padding: 1px 6px;
        border-radius: 999px;
        border: 1px solid color-mix(in srgb, var(--beer-gold) 48%, var(--border-color));
        background: var(--beer-gold-soft);
        color: var(--heading-color);
        font-size: 0.68rem;
        font-weight: 800;
        letter-spacing: 0.02em;
        flex-shrink: 0;

        &--1v1 {
          border-color: color-mix(in srgb, var(--tone-blue) 45%, var(--border-color));
          background: color-mix(in srgb, var(--tone-blue) 12%, var(--surface-bg));
        }
      }
      .empty-inline-msg {
        margin: 12px 0 0;
        color: var(--text-muted);
        font-size: 0.88rem;
      }
      .fun-facts-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
        gap: 12px;
        margin-top: 12px;
      }
      .fun-fact-card {
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        border-radius: 12px;
        padding: 14px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .fact-head {
        display: flex;
        align-items: center;
        gap: 8px;
        h3 {
          margin: 0;
          font-size: 0.96rem;
        }
      }
      .fact-icon {
        font-size: 1.25rem;
      }
      .fact-desc {
        margin: 0;
        font-size: 0.8rem;
        color: var(--text-muted);
        line-height: 1.35;
      }
      .fact-items {
        display: flex;
        flex-direction: column;
        gap: 4px;
        margin-top: auto;
      }
      .fact-row {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        font-size: 0.84rem;
        padding-top: 4px;
        border-top: 1px dashed var(--border-color);
      }
      .leagues-breakdown {
        display: flex;
        flex-direction: column;
        gap: 14px;

        h2 {
          margin: 0;
          font-size: 1.15rem;
          display: inline-flex;
          align-items: center;
          gap: 7px;
        }
      }
      .league-card-top {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 12px;
        flex-wrap: wrap;
        margin-bottom: 14px;

        h3 {
          margin: 0 0 8px;
          font-size: 1.08rem;
        }
      }
      .league-card-info {
        min-width: 0;
        flex: 1;
      }
      .league-link {
        color: var(--heading-color);
        text-decoration: none;

        &:hover {
          color: var(--beer-gold);
          text-decoration: underline;
        }
      }
      .league-summary-pills {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .mini-pill {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 3px 9px;
        border-radius: 999px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        font-size: 0.78rem;
        color: var(--text-muted);

        strong {
          color: var(--text-dark);
        }

        &--gold {
          border-color: var(--beer-gold);
          background: var(--beer-gold-soft);
          color: var(--heading-color);

          strong {
            color: var(--heading-color);
          }
        }
      }
      .win-badge {
        padding: 5px 11px;
        border-radius: 999px;
        background: var(--beer-gold-soft);
        border: 1px solid var(--beer-gold);
        color: var(--heading-color);
        font-size: 0.82rem;
        font-weight: 800;
        flex-shrink: 0;
      }
      .table-scroll {
        overflow-x: auto;
      }
      .season-breakdown-table {
        width: 100%;
        border-collapse: collapse;
        min-width: 580px;

        th,
        td {
          padding: 9px 8px;
          border-bottom: 1px solid var(--border-color);
          font-size: 0.86rem;
          text-align: left;
          white-space: nowrap;
        }

        th {
          font-size: 0.72rem;
          text-transform: uppercase;
          color: var(--text-muted);
          background: var(--surface-bg);
        }

        .right {
          text-align: right;
        }
      }
      .th-ico {
        display: inline-flex;
        align-items: center;
        gap: 2px;
      }
      .season-name-row {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .season-link {
        font-weight: 700;
        color: var(--heading-color);
        text-decoration: none;

        &:hover {
          color: var(--beer-gold);
          text-decoration: underline;
        }
      }
      .season-meta {
        display: block;
        font-size: 0.72rem;
        color: var(--text-muted);
      }
      .section-head-with-note {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
        h2 {
          margin: 0;
          display: inline-flex;
          align-items: center;
          gap: 7px;
        }
      }
      .trophy-pill {
        font-weight: 800;

        &--gold {
          border-color: #eab308;
          background: color-mix(in srgb, #eab308 18%, var(--surface-bg));
        }
      }
      .rank-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 8px;
        border-radius: 999px;
        font-weight: 800;
        font-size: 0.8rem;

        &--gold {
          background: color-mix(in srgb, #eab308 20%, transparent);
          border: 1px solid color-mix(in srgb, #eab308 60%, transparent);
          color: var(--tone-gold);
        }

        &--silver {
          background: color-mix(in srgb, #94a3b8 20%, transparent);
          border: 1px solid color-mix(in srgb, #94a3b8 55%, transparent);
          color: var(--text-dark);
        }

        &--bronze {
          background: color-mix(in srgb, #d97706 18%, transparent);
          border: 1px solid color-mix(in srgb, #d97706 55%, transparent);
          color: var(--tone-orange);
        }
      }
      .rank-plain {
        font-weight: 700;
        color: var(--heading-color);
      }
      .rank-unqualified {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        color: var(--text-muted);
        cursor: help;
      }
      .unqualified-ico {
        font-size: 0.74rem;
        font-weight: 800;
        color: var(--tone-orange);
        cursor: help;
      }
      .rank-active {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .rank-live-tag {
        padding: 1px 6px;
        border-radius: 999px;
        background: color-mix(in srgb, #22c55e 14%, transparent);
        border: 1px solid color-mix(in srgb, #22c55e 40%, transparent);
        color: var(--tone-green);
        font-size: 0.7rem;
        font-weight: 700;
      }
      @media (max-width: 520px) {
        .totals-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        .recent-match-row {
          flex-wrap: wrap;
        }
        .rm-stats {
          width: 100%;
          justify-content: flex-start;
          padding-left: 36px;
        }
      }
    `,
  ],
})
export class PlayerCareerStatsComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private statsService = inject(StatsService);
  private headerService = inject(HeaderService);
  public commonService = inject(CommonService);
  public i18n = inject(I18nService);

  readonly individualStatsSince = PLAYER_INDIVIDUAL_STATS_SINCE;
  readonly ownGoalsStatsSince = PLAYER_OWN_GOALS_STATS_SINCE;
  activeTab = signal<'stats' | 'leagues' | 'trivia'>('stats');
  selectedFormat = signal<StatsMatchFormatFilter>('ALL');
  loading = signal(true);
  error = signal<string | null>(null);
  career = signal<PlayerCareerStatsResponse | null>(null);

  readonly cutoffFootnote = computed(() =>
    getStatsCutoffFootnote(this.i18n.lang() === 'en' ? 'en' : 'pl', true),
  );

  readonly lastMatchTrivia = computed(() => {
    const c = this.career();
    const lastMatchAt = c?.lastMatchAt;
    if (!lastMatchAt) return null;
    const days = calendarDaysSince(lastMatchAt);
    const daysLabel = formatDaysSince(lastMatchAt, this.i18n.lang());
    if (days === null || !daysLabel) return null;
    let note: string;
    if (days <= 7) {
      note = this.i18n.pick('Jeszcze ciepły pad', 'Controller still warm');
    } else if (days <= 30) {
      note = this.i18n.pick('Regularna forma meczowa', 'Regular match rhythm');
    } else if (days <= 180) {
      note = this.i18n.pick('Czas odkurzyć pada', 'Time to dust off the controller');
    } else {
      note = this.i18n.pick('Dłuższa przerwa niż zima w Lubinie', 'Longer break than winter in Lubin');
    }
    return {
      days,
      daysLabel,
      note,
      lastMatchAt,
      leagueName: c.lastMatchLeagueName ?? null,
    };
  });

  readonly has2v2 = computed(() => {
    const c = this.career();
    if (!c) return false;
    if ((c.formatStats?.['TWO_VS_TWO']?.matchesPlayed ?? 0) > 0) return true;
    return (
      c.leagues.some(
        (l) =>
          (l.matchesInFormat2v2 ?? 0) > 0 ||
          l.seasons.some((s) => this.normalizeFormat(s.matchFormat) === 'TWO_VS_TWO' && s.matchesPlayed > 0),
      ) || c.recentMatches.some((m) => this.normalizeFormat(m.matchFormat) === 'TWO_VS_TWO')
    );
  });

  readonly has1v1 = computed(() => {
    const c = this.career();
    if (!c) return false;
    if ((c.formatStats?.['ONE_VS_ONE']?.matchesPlayed ?? 0) > 0) return true;
    return (
      c.leagues.some(
        (l) =>
          (l.matchesInFormat1v1 ?? 0) > 0 ||
          l.seasons.some((s) => this.normalizeFormat(s.matchFormat) === 'ONE_VS_ONE' && s.matchesPlayed > 0),
      ) || c.recentMatches.some((m) => this.normalizeFormat(m.matchFormat) === 'ONE_VS_ONE')
    );
  });

  readonly showFormatFilter = computed(() => this.has2v2() && this.has1v1());

  readonly activeTotals = computed<CareerStatsView | null>(() => {
    const c = this.career();
    if (!c) return null;
    const fmt = this.selectedFormat();
    if (fmt === 'ALL') {
      const t = c.totals;
      return {
        matchesPlayed: t.matchesPlayed,
        wins: t.wins,
        draws: t.draws,
        losses: t.losses,
        winRatio: t.winRatio,
        winPercentage: t.winPercentage,
        teamGoalsScored: t.teamGoalsScored ?? 0,
        teamGoalsConceded: t.teamGoalsConceded ?? 0,
        cleanSheets: t.cleanSheets ?? 0,
        teamGoalsScoredPerMatch: t.teamGoalsScoredPerMatch ?? null,
        matchesSinceIndividualStats: t.matchesSinceIndividualStats ?? 0,
        matchesSinceOwnGoalsStats: t.matchesSinceOwnGoalsStats ?? 0,
        goals: t.goals,
        assists: t.assists,
        ownGoals: t.ownGoals,
        yellowCards: t.yellowCards,
        redCards: t.redCards,
        goalsPerMatch: t.goalsPerMatch ?? null,
        assistsPerMatch: t.assistsPerMatch ?? null,
        goalContribPerMatch: t.goalContribPerMatch ?? null,
        ownGoalsPerMatch: t.ownGoalsPerMatch ?? null,
      };
    }
    const b: PlayerFormatBreakdown | undefined = c.formatStats?.[fmt];
    return {
      matchesPlayed: b?.matchesPlayed ?? 0,
      wins: b?.wins ?? 0,
      draws: b?.draws ?? 0,
      losses: b?.losses ?? 0,
      winRatio: b?.winRatio ?? 0,
      winPercentage: b?.winPercentage ?? 0,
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
      goalsPerMatch: b?.goalsPerMatch ?? null,
      assistsPerMatch: b?.assistsPerMatch ?? null,
      goalContribPerMatch: b?.goalContribPerMatch ?? null,
      ownGoalsPerMatch: b?.ownGoalsPerMatch ?? null,
    };
  });

  readonly filteredRecentMatches = computed<PlayerRecentMatch[]>(() => {
    const list = this.career()?.recentMatches ?? [];
    const fmt = this.selectedFormat();
    if (fmt === 'ALL') return list;
    return list.filter((m) => this.normalizeFormat(m.matchFormat) === fmt);
  });

  readonly filteredLeagues = computed<FilteredLeagueView[]>(() => {
    const leagues = this.career()?.leagues ?? [];
    const fmt = this.selectedFormat();
    if (fmt === 'ALL') {
      return leagues.map((l) => ({
        league: l,
        matchesPlayed: l.matchesPlayed,
        wins: l.wins,
        draws: l.draws,
        losses: l.losses,
        teamGoalsScored: l.teamGoalsScored ?? 0,
        teamGoalsConceded: l.teamGoalsConceded ?? 0,
        goals: l.goals,
        assists: l.assists,
        winRatio: l.winRatio,
        winPercentage: l.winPercentage,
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
          teamGoalsScored: b?.teamGoalsScored ?? 0,
          teamGoalsConceded: b?.teamGoalsConceded ?? 0,
          goals: b?.goals ?? 0,
          assists: b?.assists ?? 0,
          winRatio: b?.winRatio ?? 0,
          winPercentage: b?.winPercentage ?? 0,
          seasons,
        };
      })
      .filter((item) => item.matchesPlayed > 0 || item.seasons.length > 0);
  });

  normalizeFormat(fmt?: string | null): 'TWO_VS_TWO' | 'ONE_VS_ONE' {
    const upper = (fmt || '').toUpperCase();
    return upper === 'ONE_VS_ONE' || upper === '1V1' ? 'ONE_VS_ONE' : 'TWO_VS_TWO';
  }

  is1v1(fmt?: string | null): boolean {
    return this.normalizeFormat(fmt) === 'ONE_VS_ONE';
  }

  formatLabel(fmt?: string | null): string {
    if (fmt === 'ALL') return this.i18n.pick('Wszystkie', 'All');
    return this.is1v1(fmt) ? '1v1' : '2v2';
  }

  formatPerMatch(total: number, denom?: number, backendAvg?: number | null): string {
    if (!denom || denom <= 0) return '—';
    const val = backendAvg != null && Number.isFinite(backendAvg) ? backendAvg : total / denom;
    return val.toFixed(2);
  }

  individualTooltipText(matchesSinceInd: number, matchesSinceOg: number): string {
    return this.i18n.pick(
      `Gole ind., asysty i kartki liczone od ${this.individualStatsSince} (${matchesSinceInd} m.). Samobóje liczone od ${this.ownGoalsStatsSince} (${matchesSinceOg} m.). Mecze wcześniejsze wliczają się tylko do statystyk drużynowych i ELO.`,
      `Ind. goals, assists, and cards tracked since ${this.individualStatsSince} (${matchesSinceInd} m.). Own goals tracked since ${this.ownGoalsStatsSince} (${matchesSinceOg} m.). Earlier matches count toward team stats and ELO only.`,
    );
  }

  ownGoalsTooltipText(matchesSinceOg: number): string {
    return this.i18n.pick(
      `Samobóje są rejestrowane od ${this.ownGoalsStatsSince} (${matchesSinceOg} kwalifikujących meczów).`,
      `Own goals have been recorded since ${this.ownGoalsStatsSince} (${matchesSinceOg} qualifying matches).`,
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

  ngOnInit() {
    this.headerService.setState({
      title: this.i18n.pick('Statystyki gracza', 'Player Stats'),
      backLink: '/profile',
      backText: this.i18n.pick('Profil', 'Profile'),
    });

    const playerId = this.route.snapshot.paramMap.get('playerId');
    if (!playerId) {
      this.loading.set(false);
      this.error.set(this.i18n.pick('Nie wskazano identyfikatora gracza.', 'Player ID was not provided.'));
      return;
    }

    this.statsService.getPlayerCareerStats(playerId).subscribe({
      next: (res) => {
        this.career.set(res);
        this.loading.set(false);
        this.headerService.setState({
          title: `${this.i18n.pick('Kariera:', 'Career:')} ${res.alias}`,
          backLink: '/profile',
          backText: this.i18n.pick('Profil', 'Profile'),
        });
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.message || this.i18n.pick('Nie udało się załadować statystyk gracza.', 'Failed to load player stats.'));
      },
    });
  }
}
