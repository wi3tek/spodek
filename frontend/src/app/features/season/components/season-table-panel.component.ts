import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Chart, ChartConfiguration } from 'chart.js';
import { PlayerAvatarComponent } from '../../../shared/components/player-avatar/player-avatar.component';
import { ensureLineChartRegistered } from '../../../shared/utils/chart-setup';
import { I18nService } from '../../../core/services/i18n.service';
import { LeagueService } from '../../../core/services/league.service';
import { League } from '../../../core/models/league.model';
import { SpodaIconComponent } from '../../../shared/components/spoda-icon/spoda-icon.component';
import { InfoTooltipComponent } from '../../../shared/components/info-tooltip/info-tooltip.component';
import { EloHowToModalComponent } from '../../../shared/components/elo-how-to-modal/elo-how-to-modal.component';

ensureLineChartRegistered();

@Component({
  selector: 'app-season-table-panel',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    PlayerAvatarComponent,
    SpodaIconComponent,
    InfoTooltipComponent,
    EloHowToModalComponent,
  ],
  template: `
    <ng-template #seasonTableTpl let-full="full">
      <div
        class="table-scroll-container table-scroll-hint table-sticky-col"
        [class.table-scroll-container--full]="full"
      >
        <table class="wietek-table" [class.wietek-table--full]="full">
          <thead>
            <tr>
              <th>{{ i18n.pick('Poz', 'Pos') }}</th>
              <th (click)="toggleSort('alias')" class="sortable">
                {{ i18n.pick('Gracz', 'Player') }} @if (sortKey() === 'alias') { {{ sortDirection() === 'asc' ? '▲' : '▼' }} }
              </th>
              <th (click)="toggleSort('matchesPlayed')" class="sortable center">
                {{ i18n.pick('M', 'P') }} @if (sortKey() === 'matchesPlayed') { {{ sortDirection() === 'asc' ? '▲' : '▼' }} }
              </th>
              <th (click)="toggleSort('wins')" class="sortable center col-secondary" [title]="i18n.pick('Wygrane', 'Wins')">
                {{ i18n.pick('W', 'W') }} @if (sortKey() === 'wins') { {{ sortDirection() === 'asc' ? '▲' : '▼' }} }
              </th>
              <th (click)="toggleSort('draws')" class="sortable center col-secondary" [title]="i18n.pick('Remisy', 'Draws')">
                {{ i18n.pick('R', 'D') }} @if (sortKey() === 'draws') { {{ sortDirection() === 'asc' ? '▲' : '▼' }} }
              </th>
              <th (click)="toggleSort('losses')" class="sortable center col-secondary" [title]="i18n.pick('Porażki', 'Losses')">
                {{ i18n.pick('P', 'L') }} @if (sortKey() === 'losses') { {{ sortDirection() === 'asc' ? '▲' : '▼' }} }
              </th>
              <th (click)="toggleSort('goalsScored')" class="sortable center col-secondary" [title]="i18n.pick('Gole', 'Goals')">
                <app-spoda-icon name="football" [size]="13" /> @if (sortKey() === 'goalsScored') { {{ sortDirection() === 'asc' ? '▲' : '▼' }} }
              </th>
              @if (full) {
                <th (click)="toggleSort('assists')" class="sortable center col-secondary" [title]="i18n.pick('Asysty', 'Assists')">
                  <app-spoda-icon name="assist" [size]="13" /> @if (sortKey() === 'assists') { {{ sortDirection() === 'asc' ? '▲' : '▼' }} }
                </th>
              }
              @if (full && hasAnyOwnGoal()) {
                <th (click)="toggleSort('ownGoals')" class="sortable center col-secondary" [title]="i18n.pick('Bramki samobójcze', 'Own goals')">
                  {{ i18n.pick('SB', 'OG') }} @if (sortKey() === 'ownGoals') { {{ sortDirection() === 'asc' ? '▲' : '▼' }} }
                </th>
              }
              <th (click)="toggleSort('goalsLost')" class="sortable center col-secondary">
                {{ i18n.pick('BS', 'GA') }} @if (sortKey() === 'goalsLost') { {{ sortDirection() === 'asc' ? '▲' : '▼' }} }
              </th>
              <th (click)="toggleSort('goalDifference')" class="sortable center col-secondary">
                +/- @if (sortKey() === 'goalDifference') { {{ sortDirection() === 'asc' ? '▲' : '▼' }} }
              </th>
              @if (full) {
                <th (click)="toggleSort('yellowCards')" class="sortable center col-secondary" [title]="i18n.pick('Żółte kartki', 'Yellow cards')">
                  <app-spoda-icon name="card-yellow" [size]="13" /> @if (sortKey() === 'yellowCards') { {{ sortDirection() === 'asc' ? '▲' : '▼' }} }
                </th>
                <th (click)="toggleSort('redCards')" class="sortable center col-secondary" [title]="i18n.pick('Czerwone kartki', 'Red cards')">
                  <app-spoda-icon name="card-red" [size]="13" /> @if (sortKey() === 'redCards') { {{ sortDirection() === 'asc' ? '▲' : '▼' }} }
                </th>
              }
              @if (isPlayerEloEnabled()) {
                <th
                  (click)="toggleSort('currentElo')"
                  class="sortable center col-rating"
                >
                  <span class="elo-th-wrap">
                    <span>ELO</span>
                    <button
                      type="button"
                      class="elo-howto-trigger"
                      (click)="$event.stopPropagation(); showEloHowToModal.set(true)"
                      [title]="i18n.pick('Jak działa ranking ELO?', 'How ELO rating works?')"
                      [attr.aria-label]="i18n.pick('Jak działa ranking ELO?', 'How ELO rating works?')"
                    >?</button>
                    @if (sortKey() === 'currentElo') { <span>{{ sortDirection() === 'asc' ? '▲' : '▼' }}</span> }
                  </span>
                </th>
              }
              <th (click)="toggleSort('points')" class="sortable center col-points">
                {{ i18n.pick('Pkt', 'Pts') }} @if (sortKey() === 'points') { {{ sortDirection() === 'asc' ? '▲' : '▼' }} }
              </th>
              <th (click)="toggleSort('winRatio')" class="sortable highlight col-winratio">
                {{ i18n.pick('WSP.W', 'WIN RATIO') }} @if (sortKey() === 'winRatio') { {{ sortDirection() === 'asc' ? '▲' : '▼' }} }
              </th>
            </tr>
          </thead>
          <tbody>
            @for (row of sortedTable(); track row.playerId; let i = $index) {
              <tr
                [class.row--unqualified-finished]="isFinishedSeason() && !isQualified(row)"
                [class.row--unqualified-active]="!isFinishedSeason() && !isQualified(row)"
              >
                <td class="pos-cell">
                  @if (!isQualified(row)) {
                    <span class="pos-unqualified" [title]="unqualifiedTooltip(row)">
                      <span class="pos-val">{{ isFinishedSeason() ? '—' : displayPosition(row, i) }}</span>
                      <span class="unqualified-ico" aria-hidden="true">(!)</span>
                    </span>
                  } @else {
                    {{ displayPosition(row, i) }}
                  }
                </td>
                <td>
                  <div class="player-cell-wrap">
                    <button
                      type="button"
                      class="clickable-player-btn"
                      [disabled]="isReadOnly()"
                      (click)="playerClickOut.emit(row.playerId)"
                      [title]="isReadOnly() ? row.alias : i18n.pick('Kliknij, aby zobaczyć kartę gracza w lidze', 'Click to view player card in league')"
                    >
                      <app-player-avatar
                        [alias]="row.alias"
                        [imageUrl]="row.imageUrl"
                        fontSize="0.95rem"
                      ></app-player-avatar>
                    </button>
                    @if (row.debutant) {
                      <span
                        class="debutant-badge"
                        [title]="i18n.pick('Debiutant — pierwszy mecz w tej lidze w tym sezonie', 'Debutant — first league match in this season')"
                        [attr.aria-label]="i18n.pick('Debiutant w lidze', 'League debutant')"
                      >D</span>
                    }
                  </div>
                </td>
                <td class="center">{{ row.matchesPlayed }}</td>
                <td class="col-secondary" style="color: #22c55e; font-weight: 700;">{{ row.wins }}</td>
                <td class="col-secondary" style="color: var(--text-muted);">{{ row.draws }}</td>
                <td class="col-secondary" style="color: #ef4444;">{{ row.losses }}</td>
                <td class="col-secondary">{{ row.goalsScored }}</td>
                @if (full) {
                  <td class="col-secondary">{{ row.assists }}</td>
                }
                @if (full && hasAnyOwnGoal()) {
                  <td class="col-secondary">{{ row.ownGoals || 0 }}</td>
                }
                <td class="col-secondary">{{ row.goalsLost }}</td>
                <td
                  class="col-secondary"
                  [style.color]="row.goalDifference > 0 ? '#22c55e' : (row.goalDifference < 0 ? '#ef4444' : '#94a3b8')"
                >
                  {{ row.goalDifference > 0 ? '+' : '' }}{{ row.goalDifference }}
                </td>
                @if (full) {
                  <td class="col-secondary">{{ row.yellowCards }}</td>
                  <td class="col-secondary">{{ row.redCards }}</td>
                }
                @if (isPlayerEloEnabled()) {
                  <td class="center col-rating" style="font-weight: 700;">
                    <div style="display: flex; flex-direction: column; align-items: center; line-height: 1;">
                      <span class="elo-val-inline" style="color: var(--primary-brown);">
                        <span>{{ (row.currentElo || 1000) | number:'1.0-0' }}</span>
                        @if (isEloProvisional(row)) {
                          <app-info-tooltip
                            [text]="eloProvisionalTooltip(row)"
                            [size]="13"
                          />
                        }
                      </span>
                      @if (row.eloDifference !== 0) {
                        <small
                          [style.color]="row.eloDifference > 0 ? '#22c55e' : '#ef4444'"
                          style="font-size: 0.65rem;"
                        >
                          {{ row.eloDifference > 0 ? '+' : '' }}{{ row.eloDifference | number:'1.0-0' }}
                        </small>
                      }
                    </div>
                  </td>
                }
                <td class="center col-points">{{ row.points }}</td>
                <td class="highlight-val col-winratio">{{ row.winRatio | number:'1.2-2' }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </ng-template>

    <section class="card stats-panel">
      <div class="panel-header">
        <h2><app-spoda-icon name="table" [size]="18" /> {{ i18n.t('season.standings') }}</h2>
        <div class="table-header-actions">
          @if (season()?.minPlayerMatchAmount) {
            <div class="table-filter-toggle">
              <span class="filter-label">
                {{ i18n.pick('Tylko sklasyfikowani (min.', 'Qualified only (min.') }} {{ season()?.minPlayerMatchAmount }} {{ i18n.pick('meczów)', 'matches)') }}
              </span>
              <label class="switch">
                <input
                  type="checkbox"
                  [ngModel]="filterByMinMatches()"
                  (ngModelChange)="onFilterToggleChange($event)"
                />
                <span class="slider"></span>
              </label>
            </div>
          }
          <button
            type="button"
            class="btn btn--secondary btn--icon table-expand-btn"
            (click)="openFullTableModal()"
            [title]="i18n.pick('Pełna tabela na całym ekranie', 'Full screen standings table')"
            [attr.aria-label]="i18n.pick('Otwórz pełną tabelę na całym ekranie', 'Open full screen table')"
          >
            <app-spoda-icon name="maximize" [size]="16" />
          </button>
        </div>
      </div>
      <ng-container *ngTemplateOutlet="seasonTableTpl; context: { full: false }"></ng-container>
    </section>

    @if (tableData().length > 0) {
      <section class="card bump-chart-panel" style="margin-top: 20px;">
        <div class="chart-header">
          <h3><app-spoda-icon name="chart" [size]="18" /> {{ i18n.pick('Wyścig w Tabeli', 'Standings Race') }}</h3>

          <div class="chart-controls">
            <select
              class="period-select"
              [ngModel]="bumpChartInterval()"
              (ngModelChange)="bumpChartInterval.set($event); updateBumpChart(true)"
            >
              <option value="match">{{ i18n.pick('Krok: Mecz po meczu', 'Step: Match by match') }}</option>
              <option value="matchweek">{{ i18n.pick('Krok: Po każdej Kolejce', 'Step: After each Matchweek') }}</option>
            </select>
            <button type="button" class="btn btn--secondary btn--sm" (click)="toggleFullScreenChart()">
              <app-spoda-icon name="maximize" [size]="14" /> {{ i18n.pick('Pełny ekran', 'Full screen') }}
            </button>
          </div>
        </div>

        <div class="chart-scroll-wrapper">
          <div class="chart-wrapper inline-chart">
            <canvas #bumpChartCanvas></canvas>
          </div>
        </div>
      </section>
    }

    @if (showFullTableModal()) {
      <div #fullTableOverlay class="spoda-modal-overlay" (click)="closeFullTableModal()">
        <div
          class="spoda-modal-card spoda-modal-card--full spoda-modal-card--table animate-in"
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="i18n.pick('Pełna tabela sezonu', 'Full season standings')"
          (click)="$event.stopPropagation()"
        >
          <div class="spoda-modal-header">
            <h3><app-spoda-icon name="table" [size]="18" /> {{ i18n.pick('Pełna Tabela', 'Full Standings') }} — {{ season()?.name || i18n.pick('Sezon', 'Season') }}</h3>
            <button
              type="button"
              class="btn btn--icon"
              (click)="closeFullTableModal()"
              [attr.aria-label]="i18n.t('common.close')"
            >
              <app-spoda-icon name="x" [size]="16" />
            </button>
          </div>
          <div class="spoda-modal-body spoda-modal-body--scroll">
            @if (showRotateHint()) {
              <div class="rotate-hint-banner" role="status">
                <span style="display:inline-flex;align-items:center;gap:6px;"><app-spoda-icon name="rotate" [size]="15" /> {{ i18n.pick('Obróć telefon poziomo, aby zobaczyć pełną tabelę', 'Rotate your phone horizontally to view the full table') }}</span>
                <button
                  type="button"
                  class="rotate-hint-close"
                  (click)="showRotateHint.set(false)"
                  [attr.aria-label]="i18n.t('common.close')"
                ><app-spoda-icon name="x" [size]="14" /></button>
              </div>
            }
            <ng-container *ngTemplateOutlet="seasonTableTpl; context: { full: true }"></ng-container>
          </div>
        </div>
      </div>
    }

    @if (isChartFullScreen()) {
      <div #fullChartOverlay class="spoda-modal-overlay" (click)="toggleFullScreenChart()">
        <div
          class="spoda-modal-card spoda-modal-card--full animate-in"
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="i18n.pick('Wyścig w Tabeli', 'Standings Race')"
          (click)="$event.stopPropagation()"
        >
          <div class="spoda-modal-header">
            <h3><app-spoda-icon name="chart" [size]="18" /> {{ i18n.pick('Wyścig w Tabeli (Wszyscy gracze)', 'Standings Race (All players)') }}</h3>
            <button type="button" class="btn btn--icon" (click)="toggleFullScreenChart()" [attr.aria-label]="i18n.t('common.close')">
              <app-spoda-icon name="x" [size]="16" />
            </button>
          </div>
          <div class="spoda-modal-body spoda-modal-body--fill">
            @if (showRotateHint()) {
              <div class="rotate-hint-banner" role="status">
                <span style="display:inline-flex;align-items:center;gap:6px;"><app-spoda-icon name="rotate" [size]="15" /> {{ i18n.pick('Obróć telefon poziomo, aby zobaczyć pełny wykres', 'Rotate your phone horizontally to view the full chart') }}</span>
                <button
                  type="button"
                  class="rotate-hint-close"
                  (click)="showRotateHint.set(false)"
                  [attr.aria-label]="i18n.t('common.close')"
                ><app-spoda-icon name="x" [size]="14" /></button>
              </div>
            }
            <div class="chart-wrapper-fullscreen">
              <canvas #bumpChartModalCanvas></canvas>
            </div>
          </div>
        </div>
      </div>
    }

    @if (showEloHowToModal()) {
      <app-elo-how-to-modal (closeOut)="showEloHowToModal.set(false)" />
    }
  `,
  styles: [
    `
      .stats-panel {
        @media (max-width: 640px) {
          padding-inline: 8px;
        }
      }

      .stats-panel .panel-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
      }

      .table-header-actions {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-left: auto;
        flex-wrap: wrap;
      }

      .table-expand-btn {
        font-size: 1.05rem;
        line-height: 1;
      }

      .table-filter-toggle {
        display: flex;
        align-items: center;
        gap: 10px;

        .filter-label {
          font-size: 0.8rem;
          font-weight: 600;
          color: var(--text-muted);
        }
      }

      .table-scroll-container {
        width: 100%;
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
        border-radius: 10px;

        @media (max-width: 768px) {
          &:not(.table-scroll-container--full) {
            overflow-x: hidden;
          }
        }

        &--full {
          flex: 1;
          overflow: auto;
        }
      }

      .wietek-table {
        width: 100%;
        border-collapse: separate;
        border-spacing: 0;
        min-width: 540px;

        @media (min-width: 769px) {
          &:not(.wietek-table--full) {
            min-width: 0;

            th,
            td {
              padding: 9px 4px;
            }
          }
        }

        @media (min-width: 1120px) {
          min-width: 0;

          th,
          td {
            padding: 10px 5px;
          }
        }

        @media (max-width: 768px) {
          &:not(.wietek-table--full) {
            min-width: 0;
            width: 100%;

            .col-secondary {
              display: none;
            }

            th:nth-child(1),
            td:nth-child(1) {
              width: 36px;
              text-align: center;
            }

            th:nth-child(2),
            td:nth-child(2) {
              width: auto;
              min-width: 115px;
              padding-right: 8px;
              white-space: nowrap;
            }

            th:nth-child(3),
            td:nth-child(3) {
              width: 24px;
            }

            .col-rating {
              width: 54px;
            }

            .col-points {
              width: 30px;
            }

            .col-winratio {
              width: 42px;
            }

            th:nth-child(1),
            td:nth-child(1) {
              min-width: 0;
            }

            th:nth-child(1),
            td:nth-child(1),
            th:nth-child(2),
            td:nth-child(2) {
              position: static;
              left: auto;
              box-shadow: none;
            }

            th,
            td {
              padding: 7px 2px;
              font-size: 0.72rem;
            }

            th {
              font-size: 0.58rem;
              letter-spacing: 0;
            }

            th.highlight,
            td.highlight-val {
              padding-right: 2px;
            }

            td.highlight-val {
              font-size: 0.78rem;
            }

            .clickable-player-btn {
              flex: 1 1 auto;
              min-width: max-content;
              white-space: nowrap;
            }
          }
        }

        @media (max-height: 540px) and (orientation: landscape) {
          &.wietek-table--full {
            min-width: 0;
            width: 100%;

            th,
            td {
              padding: 4px 3px;
              font-size: 0.72rem;
            }

            th {
              font-size: 0.6rem;
              letter-spacing: 0.01em;
            }

            td.highlight-val {
              font-size: 0.76rem;
            }

            th.highlight,
            td.highlight-val {
              padding-right: 4px;
            }

            th:nth-child(1),
            td:nth-child(1) {
              min-width: 0;
            }

            th:nth-child(1),
            td:nth-child(1),
            th:nth-child(2),
            td:nth-child(2) {
              position: static;
              left: auto;
              box-shadow: none;
            }
          }
        }

        th {
          text-align: left;
          font-size: 0.7rem;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: var(--text-muted);
          padding: 11px 7px;
          background: var(--surface-bg);
          border-bottom: 1px solid var(--border-color);
          white-space: nowrap;

          &.sortable {
            cursor: pointer;
            user-select: none;

            &:hover {
              color: var(--beer-gold);
            }
          }

          &.center {
            text-align: center;
          }

          &.highlight {
            text-align: right;
            padding-right: 10px;
          }
        }

        td {
          padding: 11px 7px;
          border-bottom: 1px solid var(--border-color);
          font-size: 0.88rem;
          color: var(--text-dark);
          white-space: nowrap;
          background: var(--card-bg);

          &.center {
            text-align: center;
          }

          &.highlight-val {
            text-align: right;
            padding-right: 10px;
            font-weight: 900;
            color: var(--beer-gold);
            font-size: 0.98rem;
          }
        }

        th:nth-child(n + 3):nth-child(-n + 11),
        td:nth-child(n + 3):nth-child(-n + 11) {
          text-align: center;
        }

        th:nth-child(1),
        td:nth-child(1) {
          position: sticky;
          left: 0;
          z-index: 2;
          width: 44px;
          min-width: 44px;
          text-align: center;
          font-weight: 800;
          color: var(--text-muted);
        }

        th:nth-child(2),
        td:nth-child(2) {
          position: sticky;
          left: 44px;
          z-index: 2;
          box-shadow: 4px 0 10px -4px rgba(0, 0, 0, 0.12);
        }

        tbody tr:hover td {
          background-color: var(--surface-bg);
        }

        .pos-unqualified {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 2px;
          cursor: help;
        }

        .unqualified-ico {
          font-size: 0.66rem;
          font-weight: 800;
          color: #d97706;
          opacity: 0.9;
          line-height: 1;
        }

        tbody tr.row--unqualified-finished {
          td {
            background: color-mix(in srgb, var(--surface-bg) 85%, var(--card-bg));
            color: var(--text-muted) !important;
          }

          .clickable-player-btn {
            opacity: 0.52;
            filter: grayscale(0.85);
          }

          td:nth-child(n + 3) {
            opacity: 0.52;
            filter: grayscale(0.85);
          }

          .unqualified-ico {
            color: var(--text-muted);
            opacity: 0.85;
          }
        }

        tbody tr.row--unqualified-active {
          .clickable-player-btn {
            opacity: 0.78;
          }

          td:nth-child(n + 3) {
            opacity: 0.78;
          }
        }
      }

      .bump-chart-panel {
        .chart-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 16px;
          flex-wrap: wrap;
          gap: 12px;

          h3 {
            margin: 0;
            font-size: 1.1rem;
          }

          .chart-controls {
            display: flex;
            gap: 8px;
            align-items: center;
            flex-wrap: wrap;

            .period-select {
              border-radius: 10px;
              min-height: 36px;
              padding: 6px 34px 6px 12px;
              font-size: 0.84rem;
              font-weight: 700;
            }
          }
        }

        .chart-scroll-wrapper {
          width: 100%;
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }

        .inline-chart {
          position: relative;
          height: 340px;
          min-width: 580px;
        }
      }

      .player-cell-wrap {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-width: max-content;
        white-space: nowrap;
      }

      .debutant-badge {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        min-width: 16px;
        height: 16px;
        padding: 0 4px;
        border-radius: 999px;
        font-size: 0.62rem;
        font-weight: 800;
        line-height: 1;
        letter-spacing: 0.02em;
        background: rgba(16, 185, 129, 0.14);
        border: 1px solid rgba(16, 185, 129, 0.35);
        color: #047857;
        cursor: help;
      }

      .clickable-player-btn {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        flex: 1 1 auto;
        min-width: max-content;
        white-space: nowrap;
        background: transparent;
        border: none;
        padding: 2px 0;
        margin: 0;
        border-radius: 8px;
        color: inherit;
        font: inherit;
        cursor: pointer;
        text-align: left;

        &:not(:disabled):hover {
          background: var(--beer-gold-soft);
        }

        &:disabled {
          cursor: default;
        }
      }

      .rotate-hint-banner {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 8px 12px;
        margin-bottom: 10px;
        border-radius: 10px;
        background: var(--beer-gold-soft);
        border: 1px solid color-mix(in srgb, var(--beer-gold) 45%, transparent);
        color: var(--heading-color);
        font-size: 0.78rem;
        font-weight: 700;
        line-height: 1.3;
        flex-shrink: 0;

        @media (orientation: landscape) {
          display: none;
        }
      }

      .rotate-hint-close {
        background: transparent;
        border: none;
        color: inherit;
        font-size: 0.9rem;
        font-weight: 800;
        padding: 2px 6px;
        cursor: pointer;
        opacity: 0.75;
        flex-shrink: 0;

        &:hover {
          opacity: 1;
        }
      }

      .elo-th-wrap {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 3px;
      }

      .elo-howto-trigger {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 15px;
        height: 15px;
        padding: 0;
        border-radius: 999px;
        border: 1px solid rgba(148, 163, 184, 0.55);
        background: var(--card-bg);
        color: var(--text-muted);
        font-size: 0.65rem;
        font-weight: 800;
        line-height: 1;
        cursor: pointer;

        &:hover,
        &:focus-visible {
          border-color: var(--beer-gold);
          color: var(--heading-color);
          background: var(--beer-gold-soft);
          outline: none;
        }
      }

      .elo-val-inline {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 3px;
      }
    `,
  ],
})
export class SeasonTablePanelComponent implements OnDestroy {
  public readonly i18n = inject(I18nService);
  private readonly leagueService = inject(LeagueService);
  private readonly cdr = inject(ChangeDetectorRef);
  tableData = input<any[]>([]);
  matches = input<any[]>([]);
  season = input<any | null>(null);
  league = input<League | null>(null);
  isReadOnly = input<boolean>(false);

  private readonly resolvedLeague = signal<League | null>(null);
  private lastFetchedLeagueId: string | null = null;
  private lastDefaultSortKeySig: string | null = null;

  effectiveLeague = computed(() => this.league() ?? this.resolvedLeague());
  isPlayerEloEnabled = computed(() => this.effectiveLeague()?.playerEloEnabled !== false);
  defaultSortKey = computed<'winRatio' | 'currentElo' | 'points'>(() => {
    const s = this.season();
    if (s?.competitionType === 'CUP' && s?.cupConfig?.playerTableSortBy) {
      if (s.cupConfig.playerTableSortBy === 'ELO') {
        return this.isPlayerEloEnabled() ? 'currentElo' : 'winRatio';
      }
      if (s.cupConfig.playerTableSortBy === 'POINTS') {
        return 'points';
      }
    }
    return 'winRatio';
  });

  playerClickOut = output<string>();

  sortKey = signal<string>('winRatio');
  sortDirection = signal<'asc' | 'desc'>('desc');
  filterByMinMatches = signal<boolean>(false);
  showFullTableModal = signal<boolean>(false);
  showEloHowToModal = signal<boolean>(false);
  isChartFullScreen = signal<boolean>(false);
  showRotateHint = signal<boolean>(false);
  bumpChartInterval = signal<'match' | 'matchweek'>('match');

  @ViewChild('fullTableOverlay') private fullTableOverlay?: ElementRef<HTMLElement>;
  @ViewChild('fullChartOverlay') private fullChartOverlay?: ElementRef<HTMLElement>;
  private isNativeFullscreenActive = false;
  private exitingNativeFullscreen = false;

  private bumpChart: Chart | null = null;
  private hasDrawnInitialChart = false;
  private _bumpChartCanvas!: ElementRef<HTMLCanvasElement>;
  private _bumpChartModalCanvas!: ElementRef<HTMLCanvasElement>;

  @ViewChild('bumpChartCanvas') set bumpChartCanvas(content: ElementRef<HTMLCanvasElement>) {
    if (content) {
      this._bumpChartCanvas = content;
      this.updateBumpChart(!this.hasDrawnInitialChart);
    }
  }

  @ViewChild('bumpChartModalCanvas') set bumpChartModalCanvas(
    content: ElementRef<HTMLCanvasElement>,
  ) {
    if (content) {
      this._bumpChartModalCanvas = content;
      this.updateBumpChart(true);
    }
  }

  hasAnyOwnGoal = computed(() =>
    this.tableData().some((row) => (row.ownGoals || 0) > 0),
  );

  minRequiredMatches = computed(() =>
    Math.max(0, Number(this.season()?.minPlayerMatchAmount ?? 0)),
  );
  isFinishedSeason = computed(() => this.season()?.status === 'FINISHED');

  isQualified(row: any): boolean {
    const min = this.minRequiredMatches();
    if (min <= 0) return true;
    if (typeof row?.qualified === 'boolean') return row.qualified;
    return (row?.matchesPlayed ?? 0) >= min;
  }

  displayPosition(row: any, index: number): string | number {
    if (this.isFinishedSeason()) {
      return row?.rank ?? index + 1;
    }
    if (this.sortKey() === this.defaultSortKey() && this.sortDirection() === 'desc' && !this.filterByMinMatches()) {
      return row?.rank ?? index + 1;
    }
    return index + 1;
  }

  isEloProvisional(row: any): boolean {
    if (typeof row?.eloProvisional === 'boolean') {
      return row.eloProvisional;
    }
    return typeof row?.matchesInFormat === 'number' && row.matchesInFormat < 10;
  }

  eloProvisionalTooltip(row: any): string {
    const count = Number(row?.matchesInFormat ?? 0);
    const fmtLabel = this.season()?.matchFormat === 'ONE_VS_ONE' ? '1v1' : '2v2';
    return this.i18n.pick(
      `Kalibracja rankingu (${fmtLabel}): ${count}/10 meczów (wyższe K=40)`,
      `Rating calibrating (${fmtLabel}): ${count}/10 matches (higher K=40)`,
    );
  }

  unqualifiedTooltip(row: any): string {
    const played = row?.matchesPlayed ?? 0;
    const min = this.minRequiredMatches();
    if (this.isFinishedSeason()) {
      return this.i18n.pick(
        `Rozegrano za mało meczów do klasyfikacji (${played} / min. ${min})`,
        `Too few matches played to qualify (${played} / min. ${min})`,
      );
    }
    const missing = Math.max(0, min - played);
    return this.i18n.pick(
      missing === 1
        ? `Brakuje 1 meczu do klasyfikacji (${played} / min. ${min})`
        : `Brakuje ${missing} meczów do klasyfikacji (${played} / min. ${min})`,
      missing === 1
        ? `1 more match needed to qualify (${played} / min. ${min})`
        : `${missing} more matches needed to qualify (${played} / min. ${min})`,
    );
  }

  sortedTable = computed(() => {
    let data = [...this.tableData()];
    const key = this.sortKey();
    const dir = this.sortDirection();
    const min = this.minRequiredMatches();
    const isFinished = this.isFinishedSeason();

    if (this.filterByMinMatches() && min > 0) {
      data = data.filter((row) => this.isQualified(row));
    }

    return data.sort((a, b) => {
      if (isFinished && min > 0 && key === this.defaultSortKey() && dir === 'desc') {
        const qA = this.isQualified(a);
        const qB = this.isQualified(b);
        if (qA !== qB) return qA ? -1 : 1;
      }

      if (key === 'alias') {
        const cmp = String(a.alias ?? '').localeCompare(String(b.alias ?? ''), 'pl', {
          sensitivity: 'base',
        });
        return dir === 'asc' ? cmp : -cmp;
      }

      const valA = Number(a[key] ?? 0);
      const valB = Number(b[key] ?? 0);
      if (valA !== valB) {
        return dir === 'asc' ? valA - valB : valB - valA;
      }

      if (b.winRatio !== a.winRatio) return b.winRatio - a.winRatio;
      if (b.points !== a.points) return b.points - a.points;
      if (b.goalDifference !== a.goalDifference) return b.goalDifference - a.goalDifference;
      if (b.goalsScored !== a.goalsScored) return b.goalsScored - a.goalsScored;
      return String(a.alias ?? '').localeCompare(String(b.alias ?? ''), 'pl', {
        sensitivity: 'base',
      });
    });
  });

  constructor() {
    effect(() => {
      const passedLeague = this.league();
      const leagueId = this.season()?.leagueId;
      if (passedLeague || this.isReadOnly()) {
        this.resolvedLeague.set(null);
        return;
      }
      if (leagueId && leagueId !== this.lastFetchedLeagueId) {
        this.lastFetchedLeagueId = leagueId;
        this.leagueService.getLeagueById(leagueId).subscribe({
          next: (l) => this.resolvedLeague.set(l),
          error: () => {},
        });
      }
    });

    effect(() => {
      const s = this.season();
      const targetKey = this.defaultSortKey();
      const sig = `${s?.id ?? ''}:${targetKey}`;
      if (s && sig !== this.lastDefaultSortKeySig) {
        this.lastDefaultSortKeySig = sig;
        this.sortKey.set(targetKey);
        this.sortDirection.set('desc');
      }
    });

    effect(() => {
      if (!this.isPlayerEloEnabled() && this.sortKey() === 'currentElo') {
        this.sortKey.set('winRatio');
      }
    });

    effect(() => {
      const status = this.season()?.status;
      if (status) {
        this.initFilterToggle(status);
      }
    });

    effect(() => {
      const rows = this.tableData();
      this.matches();
      if (rows.length > 0) {
        const animate = !this.hasDrawnInitialChart;
        setTimeout(() => this.updateBumpChart(animate), 0);
      }
    });
  }

  @HostListener('document:keydown.escape')
  onEscapeKey() {
    if (this.showEloHowToModal()) {
      this.showEloHowToModal.set(false);
    } else if (this.isChartFullScreen()) {
      this.toggleFullScreenChart();
    } else if (this.showFullTableModal()) {
      this.closeFullTableModal();
    }
  }

  @HostListener('document:fullscreenchange')
  onFullscreenChange() {
    if (this.exitingNativeFullscreen) {
      this.exitingNativeFullscreen = false;
      return;
    }
    if (!document.fullscreenElement && this.isNativeFullscreenActive) {
      this.isNativeFullscreenActive = false;
      this.unlockScreenOrientation();
      this.showRotateHint.set(false);
      if (this.showFullTableModal()) {
        this.showFullTableModal.set(false);
      }
      if (this.isChartFullScreen()) {
        this.isChartFullScreen.set(false);
        setTimeout(() => this.updateBumpChart(false), 0);
      }
    }
  }

  @HostListener('window:orientationchange')
  @HostListener('window:resize')
  onViewportResize() {
    if (this.showRotateHint() && window.innerWidth > window.innerHeight) {
      this.showRotateHint.set(false);
    }
  }

  ngOnDestroy() {
    this.exitLandscapeFullscreen();
  }

  openFullTableModal() {
    this.showFullTableModal.set(true);
    this.showRotateHint.set(false);
    this.cdr.detectChanges();
    void this.enterLandscapeIfPortraitTouch(this.fullTableOverlay?.nativeElement);
  }

  closeFullTableModal() {
    this.showFullTableModal.set(false);
    this.showRotateHint.set(false);
    this.exitLandscapeFullscreen();
  }

  toggleSort(key: string) {
    if (this.sortKey() === key) {
      this.sortDirection.set(this.sortDirection() === 'asc' ? 'desc' : 'asc');
    } else {
      this.sortKey.set(key);
      this.sortDirection.set('desc');
    }
    setTimeout(() => this.updateBumpChart(false), 0);
  }

  private initFilterToggle(status: string) {
    if (status === 'FINISHED') {
      this.filterByMinMatches.set(false);
      return;
    }
    const saved = localStorage.getItem('season_table_filter');
    if (saved !== null) {
      this.filterByMinMatches.set(saved === 'true');
    } else {
      this.filterByMinMatches.set(false);
    }
  }

  onFilterToggleChange(val: boolean) {
    this.filterByMinMatches.set(val);
    if (!this.isFinishedSeason()) {
      localStorage.setItem('season_table_filter', String(val));
    }
    setTimeout(() => this.updateBumpChart(false), 0);
  }

  toggleFullScreenChart() {
    const next = !this.isChartFullScreen();
    this.isChartFullScreen.set(next);
    if (next) {
      this.showRotateHint.set(false);
      this.cdr.detectChanges();
      void this.enterLandscapeIfPortraitTouch(this.fullChartOverlay?.nativeElement);
    } else {
      this.showRotateHint.set(false);
      this.exitLandscapeFullscreen();
      setTimeout(() => this.updateBumpChart(false), 0);
    }
  }

  private isPortraitTouchDevice(): boolean {
    if (typeof window === 'undefined') return false;
    const isTouch = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    return isTouch && window.innerHeight > window.innerWidth;
  }

  private enterLandscapeIfPortraitTouch(_overlayEl?: HTMLElement) {
    if (this.isPortraitTouchDevice()) {
      this.showRotateHint.set(true);
    }
  }

  private unlockScreenOrientation() {
    // Brak natywnego requestFullscreen()/lock() — pełny ekran realizuje responsywny modal CSS.
  }

  private exitLandscapeFullscreen() {
    this.isNativeFullscreenActive = false;
  }

  updateBumpChart(animate = true) {
    if (!this.tableData().length) return;
    const canvas = this.isChartFullScreen() ? this._bumpChartModalCanvas : this._bumpChartCanvas;
    if (!canvas) return;

    if (this.bumpChart) this.bumpChart.destroy();
    this.hasDrawnInitialChart = true;

    const players = this.tableData();
    const sortKey = this.sortKey();
    const interval = this.bumpChartInterval();

    let maxStep = 0;
    if (interval === 'match') {
      maxStep = this.matches().filter((m) => m.finished).length;
    } else {
      maxStep = Math.max(...players.flatMap((p) => p.history?.map((h: any) => h.matchweek) || [0]));
    }

    const statesAtStep = Array.from({ length: maxStep + 1 }, () => [] as any[]);

    players.forEach((p) => {
      let lastSnap = { points: 0, winRatio: 0, elo: 1000 };

      for (let step = 0; step <= maxStep; step++) {
        if (step === 0) {
          statesAtStep[0].push({
            playerId: p.playerId,
            alias: p.alias,
            points: 0,
            winRatio: 0,
            elo: 1000,
          });
          continue;
        }

        const validSnaps =
          interval === 'match'
            ? p.history?.filter((h: any) => h.globalMatchIndex <= step) || []
            : p.history?.filter((h: any) => h.matchweek <= step) || [];

        if (validSnaps.length > 0) {
          validSnaps.sort((a: any, b: any) => a.globalMatchIndex - b.globalMatchIndex);
          lastSnap = validSnaps[validSnaps.length - 1];
        }

        statesAtStep[step].push({
          playerId: p.playerId,
          alias: p.alias,
          points: lastSnap.points,
          winRatio: lastSnap.winRatio,
          elo: lastSnap.elo,
        });
      }
    });

    for (let step = 0; step <= maxStep; step++) {
      if (step === 0) {
        statesAtStep[0].forEach((state) => {
          state.rank = 0;
        });
        continue;
      }
      statesAtStep[step].sort((a, b) => {
        if (sortKey === 'points')
          return b.points - a.points || b.winRatio - a.winRatio || b.elo - a.elo;
        if (sortKey === 'winRatio')
          return b.winRatio - a.winRatio || b.points - a.points || b.elo - a.elo;
        if (sortKey === 'currentElo')
          return b.elo - a.elo || b.points - a.points || b.winRatio - a.winRatio;
        return b.points - a.points;
      });
      statesAtStep[step].forEach((state, index) => {
        state.rank = index + 1;
      });
    }

    const topPlayers = this.isChartFullScreen()
      ? this.sortedTable()
      : this.sortedTable().slice(0, 5);

    const labels = Array.from({ length: maxStep + 1 }, (_, i) => {
      if (i === 0) return 'Start';
      return interval === 'match' ? `Mecz ${i}` : `Kol. ${i}`;
    });

    const colors = [
      '#ef4444',
      '#3b82f6',
      '#10b981',
      '#f59e0b',
      '#8b5cf6',
      '#ec4899',
      '#14b8a6',
      '#f97316',
      '#6366f1',
      '#84cc16',
    ];

    const datasets = topPlayers.map((p, idx) => {
      const color = colors[idx % colors.length];
      const dataPoints = [];
      for (let step = 0; step <= maxStep; step++) {
        const state = statesAtStep[step].find((s) => s.playerId === p.playerId);
        dataPoints.push(state ? state.rank : null);
      }
      return {
        label: p.alias,
        data: dataPoints,
        borderColor: color,
        backgroundColor: color,
        borderWidth: 3,
        tension: 0.3,
        pointRadius: 4,
        pointHoverRadius: 7,
      };
    });

    const config: ChartConfiguration = {
      type: 'line',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: animate ? undefined : false,
        layout: { padding: { top: 16, bottom: 10, right: 12, left: 4 } },
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { position: 'top', labels: { font: { weight: 'bold' } } },
          tooltip: {
            callbacks: {
              label: function (context) {
                const rank = context.raw;
                if (rank === 0) {
                  return `${context.dataset.label}: Start (0)`;
                }
                const step = context.dataIndex;
                const playerId = topPlayers[context.datasetIndex].playerId;
                const state = statesAtStep[step].find((s) => s.playerId === playerId);
                let valStr = '';
                if (state) {
                  if (sortKey === 'points') valStr = `${state.points} pkt`;
                  if (sortKey === 'winRatio') valStr = `${state.winRatio} WSP`;
                  if (sortKey === 'currentElo') valStr = `${state.elo.toFixed(0)} ELO`;
                }
                return `${context.dataset.label}: ${rank} m-ce (${valStr})`;
              },
            },
          },
        },
        scales: {
          y: {
            reverse: true,
            min: 0,
            max: statesAtStep[0].length + 0.6,
            afterBuildTicks: (axis) => {
              axis.ticks = [
                { value: 0 },
                ...Array.from({ length: statesAtStep[0].length }, (_, i) => ({
                  value: i + 1,
                })),
              ];
            },
            ticks: {
              stepSize: 1,
              font: { weight: 'bold' },
              callback: (value) => (value === 0 ? '0' : String(value)),
            },
            title: { display: true, text: 'Pozycja', font: { weight: 'bold' } },
          },
          x: { grid: { display: false } },
        },
      },
    };

    const ctx = canvas.nativeElement.getContext('2d');
    if (ctx) this.bumpChart = new Chart(ctx, config);
  }
}
