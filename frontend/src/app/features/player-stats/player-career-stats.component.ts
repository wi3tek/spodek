import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CommonService } from '../../core/services/common.service';
import { HeaderService } from '../../core/services/header.service';
import { I18nService } from '../../core/services/i18n.service';
import { PlayerCareerStatsResponse, StatsService } from '../../core/services/stats.service';
import { PLAYER_INDIVIDUAL_STATS_SINCE } from '../../core/config/app-stats.config';
import { InfoTooltipComponent } from '../../shared/components/info-tooltip/info-tooltip.component';

@Component({
  selector: 'app-player-career-stats',
  standalone: true,
  imports: [CommonModule, DatePipe, DecimalPipe, RouterLink, InfoTooltipComponent],
  template: `
    <div class="dashboard-container career-page">
      @if (loading()) {
        <section class="masthead-card" aria-busy="true">
          <div class="masthead-main" style="width: 100%; display: flex; flex-direction: column; gap: 12px;">
            <div class="spoda-skeleton spoda-skeleton--line" style="width: 140px;"></div>
            <div style="display: flex; align-items: center; gap: 12px;">
              <div class="spoda-skeleton" style="width: 48px; height: 48px; border-radius: 50%;"></div>
              <div class="spoda-skeleton spoda-skeleton--line" style="width: 220px; height: 24px;"></div>
            </div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap;">
              <div class="spoda-skeleton spoda-skeleton--pill"></div>
              <div class="spoda-skeleton spoda-skeleton--pill"></div>
              <div class="spoda-skeleton spoda-skeleton--pill"></div>
            </div>
          </div>
        </section>
        <div class="card" style="padding: 18px; display: flex; flex-direction: column; gap: 14px;" aria-busy="true">
          <div class="spoda-skeleton spoda-skeleton--line" style="width: 180px; height: 18px;"></div>
          <div class="totals-grid">
            <div class="spoda-skeleton spoda-skeleton--card"></div>
            <div class="spoda-skeleton spoda-skeleton--card"></div>
            <div class="spoda-skeleton spoda-skeleton--card"></div>
            <div class="spoda-skeleton spoda-skeleton--card"></div>
            <div class="spoda-skeleton spoda-skeleton--card"></div>
            <div class="spoda-skeleton spoda-skeleton--card"></div>
          </div>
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
            <span class="masthead-eyebrow">📊 {{ i18n.pick('KARIERA ZAWODNIKA', 'PLAYER CAREER') }}</span>
            <div class="career-hero-row">
              @if (commonService.isSafeImageUrl(c.imageUrl)) {
                <img
                  [src]="c.imageUrl!"
                  (error)="commonService.onImageError($event)"
                  [alt]="c.alias"
                  class="career-hero-avatar"
                />
              } @else {
                <span class="career-hero-avatar-fallback" aria-hidden="true">
                  {{ (c.alias.trim().charAt(0) || 'P').toUpperCase() }}
                </span>
              }
              <div class="career-identity">
                <h1 class="masthead-title">{{ c.alias }}</h1>
              </div>
            </div>
            <div class="masthead-pills">
              <span class="masthead-pill">🏟️ {{ i18n.pick('Ligi:', 'Leagues:') }} {{ c.totals.leaguesCount }}</span>
              <span class="masthead-pill">📅 {{ i18n.pick('Sezony:', 'Seasons:') }} {{ c.totals.seasonsCount }}</span>
              <span class="masthead-pill masthead-pill--gold">⭐ Max ELO: {{ c.totals.highestCurrentElo | number: '1.0-0' }}</span>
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
            <a routerLink="/profile" class="btn-glass">👤 {{ i18n.pick('Profil', 'Profile') }}</a>
          </div>
        </section>

        <!-- ZAKŁADKI PROFILU GRACZA -->
        <div class="career-tabs-bar" role="tablist" [attr.aria-label]="i18n.pick('Sekcje profilu gracza', 'Player profile sections')">
          <button
            type="button"
            class="career-tab-btn"
            role="tab"
            [attr.aria-selected]="activeTab() === 'stats'"
            [class.active]="activeTab() === 'stats'"
            (click)="activeTab.set('stats')"
          >
            🎯 {{ i18n.pick('Statystyki', 'Stats') }}
          </button>
          <button
            type="button"
            class="career-tab-btn"
            role="tab"
            [attr.aria-selected]="activeTab() === 'leagues'"
            [class.active]="activeTab() === 'leagues'"
            (click)="activeTab.set('leagues')"
          >
            🏟️ {{ i18n.pick('Ligi i trofea', 'Leagues & trophies') }}
          </button>
          @if (c.funFacts.length > 0) {
            <button
              type="button"
              class="career-tab-btn"
              role="tab"
              [attr.aria-selected]="activeTab() === 'trivia'"
              [class.active]="activeTab() === 'trivia'"
              (click)="activeTab.set('trivia')"
            >
              ✨ {{ i18n.pick('Rekordy i ciekawostki', 'Records & trivia') }}
            </button>
          }
        </div>

        <!-- PODSUMOWANIE CAŁEJ KARIERY -->
        @if (activeTab() === 'stats') {
        <section class="card career-totals-card animate-in">
          <div class="section-head-with-note">
            <h2>🎯 {{ i18n.pick('Statystyki ogólne', 'Overall stats') }}</h2>
            <button
              type="button"
              class="stats-since-pill"
              (click)="showSinceNote.set(!showSinceNote())"
              [title]="sinceNoteText()"
              [attr.aria-label]="sinceNoteText()"
            >
              <span aria-hidden="true">ⓘ</span>
              {{ i18n.pick('Statystyki indywidualne od', 'Individual stats since') }}: <strong>{{ individualStatsSince }}</strong>
            </button>
          </div>
          @if (showSinceNote()) {
            <p class="since-footnote animate-in">ⓘ {{ sinceNoteText() }}</p>
          }
          <div class="totals-grid tabular-nums">
            <div class="kpi-tile">
              <small>{{ i18n.pick('Mecze', 'Matches') }}</small>
              <strong>{{ c.totals.matchesPlayed }}</strong>
            </div>
            <div class="kpi-tile">
              <small>{{ i18n.pick('Z / R / P', 'W / D / L') }}</small>
              <strong>{{ c.totals.wins }} / {{ c.totals.draws }} / {{ c.totals.losses }}</strong>
            </div>
            <div class="kpi-tile">
              <small>{{ i18n.pick('WSP.W (% zw.)', 'WIN RATIO (%)') }}</small>
              <strong>{{ c.totals.winRatio | number: '1.2-2' }} ({{ c.totals.winPercentage }}%)</strong>
            </div>
            <div class="kpi-tile">
              <small class="kpi-with-info">
                {{ i18n.pick('Bramki', 'Goals') }}
                <span class="info-hint-ico" [title]="sinceNoteText()">ⓘ</span>
              </small>
              <strong>{{ c.totals.goals }} ⚽</strong>
            </div>
            <div class="kpi-tile">
              <small class="kpi-with-info">
                {{ i18n.pick('Asysty', 'Assists') }}
                <span class="info-hint-ico" [title]="sinceNoteText()">ⓘ</span>
              </small>
              <strong>{{ c.totals.assists }} 👟</strong>
            </div>
            <div class="kpi-tile">
              <small class="kpi-with-info">
                {{ i18n.pick('Kartki', 'Cards') }} 🟨 / 🟥
                <span class="info-hint-ico" [title]="sinceNoteText()">ⓘ</span>
              </small>
              <strong>{{ c.totals.yellowCards }} / {{ c.totals.redCards }}</strong>
            </div>
          </div>
        </section>
        }

        <!-- CIEKAWOSTKI -->
        @if (activeTab() === 'trivia' && c.funFacts.length > 0) {
          <section class="card fun-facts-section animate-in">
            <h2>✨ {{ i18n.pick('Ciekawostki i rekordy', 'Trivia & records') }}</h2>
            <div class="fun-facts-grid">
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
          <h2>🏟️ {{ i18n.pick('Statystyki w ligach (sezon po sezonie)', 'League stats (season by season)') }}</h2>
          @for (l of c.leagues; track l.leagueId) {
            <article class="card league-career-card animate-in">
              <div class="league-card-top">
                <div>
                  <h3>
                    <a [routerLink]="['/league', l.leagueId]" class="league-link">{{ l.leagueName }}</a>
                  </h3>
                  <div class="league-summary-pills tabular-nums">
                    <span class="mini-pill">{{ i18n.pick('Mecze:', 'Matches:') }} <strong>{{ l.matchesPlayed }}</strong></span>
                    <span class="mini-pill">{{ i18n.pick('Z/R/P:', 'W/D/L:') }} <strong>{{ l.wins }}/{{ l.draws }}/{{ l.losses }}</strong></span>
                    <span class="mini-pill">⚽ <strong>{{ l.goals }}</strong></span>
                    <span class="mini-pill">👟 <strong>{{ l.assists }}</strong></span>
                    <span class="mini-pill mini-pill--gold">
                      ELO 2v2: <strong>{{ (l.currentElo2v2 ?? l.currentElo) | number: '1.0-0' }}</strong>
                      @if (isProvisional(l.eloProvisional2v2, l.matchesInFormat2v2)) {
                        <app-info-tooltip [text]="provisionalTooltip('2v2', l.matchesInFormat2v2)" [size]="13" />
                      }
                    </span>
                    <span class="mini-pill mini-pill--gold">
                      ELO 1v1: <strong>{{ (l.currentElo1v1 ?? 1000) | number: '1.0-0' }}</strong>
                      @if (isProvisional(l.eloProvisional1v1, l.matchesInFormat1v1)) {
                        <app-info-tooltip [text]="provisionalTooltip('1v1', l.matchesInFormat1v1)" [size]="13" />
                      }
                    </span>
                    @if (l.seasonTitlesCount > 0) {
                      <span
                        class="mini-pill trophy-pill trophy-pill--gold"
                        [title]="i18n.pick('Mistrzostwo Sezonu', 'Season Championship')"
                      >👑 <strong>×{{ l.seasonTitlesCount }}</strong></span>
                    }
                    @if (l.cupTitlesCount > 0) {
                      <span
                        class="mini-pill trophy-pill trophy-pill--gold"
                        [title]="i18n.pick('Wygrany Puchar', 'Cup Winner')"
                      >🏆 <strong>×{{ l.cupTitlesCount }}</strong></span>
                    }
                  </div>
                </div>
                <span class="win-badge tabular-nums">{{ l.winRatio | number: '1.2-2' }} ({{ l.winPercentage }}%)</span>
              </div>

              <div class="table-scroll">
                <table class="season-breakdown-table tabular-nums">
                  <thead>
                    <tr>
                      <th>{{ i18n.pick('Sezon', 'Season') }}</th>
                      <th>{{ i18n.pick('Miejsce', 'Place') }}</th>
                      <th>{{ i18n.pick('M', 'P') }}</th>
                      <th>{{ i18n.pick('Z / R / P', 'W / D / L') }}</th>
                      <th>⚽</th>
                      <th>👟</th>
                      <th>🟨 / 🟥</th>
                      <th>ELO</th>
                      <th class="right">{{ i18n.pick('WSP.W', 'WIN%') }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (s of l.seasons; track s.seasonId) {
                      <tr>
                        <td>
                          <a [routerLink]="['/season', s.seasonId]" class="season-link">
                            {{ s.seasonName }}
                          </a>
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
            </article>
          } @empty {
            <div class="card center-box">
              <p>{{ i18n.pick('Ten gracz nie rozegrał jeszcze żadnych zakończonych meczów w widocznych ligach.', 'This player has not played any finished matches in visible leagues yet.') }}</p>
            </div>
          }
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
        gap: 20px;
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
        padding: 9px 15px;
        border-radius: 999px;
        border: 1px solid var(--border-color);
        background: var(--card-bg);
        color: var(--text-muted);
        font-size: 0.86rem;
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
        color: #dc2626;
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
      }
      .career-real-name {
        font-size: 0.78rem;
        font-weight: 500;
        color: rgba(255, 255, 255, 0.56);
        line-height: 1.2;
        overflow-wrap: anywhere;
      }
      .masthead-sub {
        margin: 2px 0 0;
        color: rgba(255, 255, 255, 0.8);
        font-size: 0.9rem;
      }
      .totals-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
        gap: 10px;
        margin-top: 12px;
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
          font-size: 0.74rem;
          color: var(--text-muted);
          font-weight: 700;
          text-transform: uppercase;
        }
        strong {
          font-size: clamp(0.9rem, 2.5vw, 1.12rem);
          color: var(--heading-color);
          overflow-wrap: anywhere;
        }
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
        }
      }
      .win-badge {
        padding: 5px 11px;
        border-radius: 999px;
        background: var(--beer-gold-soft);
        border: 1px solid var(--beer-gold);
        color: var(--primary-brown);
        font-size: 0.82rem;
        font-weight: 800;
      }
      .table-scroll {
        overflow-x: auto;
      }
      .season-breakdown-table {
        width: 100%;
        border-collapse: collapse;
        min-width: 520px;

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
        }
      }
      .stats-since-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 4px 10px;
        border-radius: 999px;
        border: 1px solid color-mix(in srgb, var(--beer-gold) 45%, var(--border-color));
        background: var(--beer-gold-soft);
        color: var(--heading-color);
        font-size: 0.76rem;
        font-weight: 600;
        cursor: pointer;
      }
      .since-footnote {
        margin: 8px 0 0;
        padding: 8px 11px;
        border-radius: 8px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        color: var(--text-muted);
        font-size: 0.8rem;
      }
      .kpi-with-info {
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }
      .info-hint-ico {
        color: var(--beer-gold);
        font-weight: 800;
        cursor: help;
      }
      .trophy-pill {
        font-weight: 800;

        &--gold {
          border-color: #eab308;
          background: color-mix(in srgb, #eab308 18%, var(--surface-bg));
        }

        &--silver {
          border-color: #94a3b8;
          background: color-mix(in srgb, #94a3b8 18%, var(--surface-bg));
        }

        &--bronze {
          border-color: #d97706;
          background: color-mix(in srgb, #d97706 16%, var(--surface-bg));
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
          color: #a16207;
        }

        &--silver {
          background: color-mix(in srgb, #94a3b8 20%, transparent);
          border: 1px solid color-mix(in srgb, #94a3b8 55%, transparent);
          color: var(--text-dark);
        }

        &--bronze {
          background: color-mix(in srgb, #d97706 18%, transparent);
          border: 1px solid color-mix(in srgb, #d97706 55%, transparent);
          color: #9a3412;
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
        color: #d97706;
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
        color: #15803d;
        font-size: 0.7rem;
        font-weight: 700;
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
  activeTab = signal<'stats' | 'leagues' | 'trivia'>('stats');
  showSinceNote = signal(false);
  loading = signal(true);
  error = signal<string | null>(null);
  career = signal<PlayerCareerStatsResponse | null>(null);

  sinceNoteText(): string {
    return this.i18n.pick(
      `Wszystkie indywidualne statystyki gracza (gole, asysty, kartki, serie itd.) są liczone od daty ${this.individualStatsSince}.`,
      `All individual player statistics (goals, assists, cards, streaks, etc.) are counted from ${this.individualStatsSince}.`,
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
