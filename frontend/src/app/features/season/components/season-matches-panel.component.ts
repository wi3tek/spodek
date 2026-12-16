import { Component, computed, inject, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatchBannerComponent } from '../../../shared/components/match-banner/match-banner.component';
import { I18nService } from '../../../core/services/i18n.service';
import { AuthService } from '../../../core/services/auth.service';
import { SpodaIconComponent } from '../../../shared/components/spoda-icon/spoda-icon.component';
import { InfoTooltipComponent } from '../../../shared/components/info-tooltip/info-tooltip.component';
import { formatCupStageLabel } from '../../../core/models/season.model';

@Component({
  selector: 'app-season-matches-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, MatchBannerComponent, SpodaIconComponent, InfoTooltipComponent],
  template: `
    <section class="card matches-panel">
      <div class="panel-header matches-header">
        <div class="matches-header-top">
          <h2>
            <app-spoda-icon name="football" [size]="18" />
            <span>{{ i18n.t('season.matches') }}</span>
            <span class="active-week-badge" [title]="i18n.pick('Zmienisz ją w formularzu dodawania meczu', 'Change it in the match form')">
              {{ i18n.t('season.matchweek') }}: {{ activeMatchweek() }}
            </span>
          </h2>

          <div class="matches-header-actions">
            @if (matches().length > 0) {
              <button
                type="button"
                class="btn btn--secondary btn--icon btn--sm match-filter-toggle-btn"
                [class.is-open]="showFilters()"
                [class.has-filters]="hasActiveFilters()"
                (click)="toggleFilters()"
                [attr.aria-expanded]="showFilters()"
                [title]="i18n.pick('Szukaj i filtruj mecze', 'Search & filter matches')"
                [attr.aria-label]="i18n.pick('Szukaj i filtruj mecze', 'Search & filter matches')"
              >
                <app-spoda-icon name="search" [size]="15" />
                @if (activeFiltersCount() > 0) {
                  <span class="match-filter-count-dot">{{ activeFiltersCount() }}</span>
                }
              </button>
            }

            @if (canEdit() && !showMatchForm() && season()?.status !== 'FINISHED' && season()?.competitionType !== 'CUP') {
              <button type="button" class="btn btn--primary btn--sm btn-add-match-inline" (click)="addMatchOut.emit()">
                <app-spoda-icon name="plus" [size]="14" /> {{ i18n.pick('Dodaj', 'Add') }}
              </button>
            }
          </div>
        </div>

        @if (showFilters() && matches().length > 0) {
          <div class="matches-filter-bar animate-in">
            <div class="match-search-box">
              <app-spoda-icon name="search" [size]="14" />
              <input
                type="text"
                class="match-search-input"
                [ngModel]="searchQuery()"
                (ngModelChange)="onSearchChange($event)"
                [placeholder]="i18n.pick('Szukaj gracza, drużyny lub #nr...', 'Search player, team or #no...')"
              />
              @if (searchQuery().trim()) {
                <button
                  type="button"
                  class="match-search-clear"
                  (click)="onSearchChange('')"
                  [attr.aria-label]="i18n.pick('Wyczyść szukanie', 'Clear search')"
                >
                  <app-spoda-icon name="x" [size]="13" />
                </button>
              }
            </div>

            @if (availableMatchweeks().length > 1) {
              <select
                class="match-week-select"
                [ngModel]="matchweekFilter()"
                (ngModelChange)="onMatchweekFilterChange($event)"
                [attr.aria-label]="i18n.pick('Filtruj kolejkę', 'Filter matchweek')"
              >
                <option [ngValue]="'ALL'">{{ i18n.pick('Wszystkie kolejki', 'All matchweeks') }}</option>
                @for (mw of availableMatchweeks(); track mw) {
                  <option [ngValue]="mw">{{ i18n.t('season.matchweek') }} {{ mw }}</option>
                }
              </select>
            }

            @if (hasActiveFilters()) {
              <button type="button" class="match-reset-btn" (click)="resetFilters()">
                <app-spoda-icon name="x" [size]="13" />
                {{ i18n.pick('Wyczyść', 'Reset') }}
              </button>
            }
          </div>
        }
      </div>

      <div class="match-list" [class.match-list--grid]="fullWidth()">
        @for (m of paginatedMatches(); track m.id) {
          <div class="match-element animate-in" [attr.data-match-id]="m.id" [class.finished]="m.finished" [class.is-live]="!m.finished" (click)="viewMatchOut.emit(m)">
            <div class="match-header-row">
              <div class="match-meta-left">
                @if (getCupStageBadge(m); as stageBadge) {
                  <span class="meta-chunk">
                    <span class="cup-stage-badge">{{ stageBadge }}</span>
                  </span>
                }
                <span class="meta-chunk">
                  <span class="match-week-label">{{ i18n.pick('Kol.', 'MW') }} {{ m.matchweek }}</span>
                </span>
                <span class="meta-chunk">
                  @if (m.finished) {
                    <span class="spoda-badge">{{ i18n.pick('Koniec', 'FT') }}</span>
                  } @else {
                    <span class="spoda-badge spoda-badge--active">
                      <span class="live-dot" aria-hidden="true"></span>
                      {{ i18n.pick('Na żywo', 'Live') }}
                    </span>
                  }
                </span>
                @if (m.createdAt) {
                  <span class="meta-chunk match-date-mini">
                    <app-info-tooltip
                      [label]="(m.createdAt | date:'dd.MM, HH:mm') || ''"
                      [text]="(m.createdAt | date:'d MMMM yyyy, HH:mm') || ''"
                      [ariaLabel]="i18n.pick('Pełna data meczu', 'Full match date')"
                    />
                  </span>
                }
                @if (m.penaltyHomeGoals != null && m.penaltyAwayGoals != null) {
                  <span class="cup-pk-inline">
                    {{ m.homeSide.goals }}:{{ m.awaySide.goals }} ({{ i18n.pick('k.', 'pen.') }} {{ m.penaltyHomeGoals }}:{{ m.penaltyAwayGoals }})
                  </span>
                }
              </div>

              <div class="header-right-actions" (click)="$event.stopPropagation()">
                @if (m.comments?.length) {
                  <span class="match-comments-badge" [title]="i18n.pick('Komentarze', 'Comments')">
                    💬 {{ m.comments.length }}
                  </span>
                }
                @if (m.leagueMatchNumber != null) {
                  <span class="league-match-number-badge" [title]="i18n.pick('Chronologiczny numer meczu w lidze', 'Chronological match number in league')">
                    #{{ m.leagueMatchNumber }}
                  </span>
                }
                @if (!m.finished && canEdit() && season()?.status !== 'FINISHED') {
                  <button type="button" class="btn btn--icon" (click)="editMatchOut.emit(m)" [title]="i18n.pick('Edytuj LIVE', 'Edit LIVE')" [attr.aria-label]="i18n.pick('Edytuj LIVE', 'Edit LIVE')"><app-spoda-icon name="edit" [size]="15" /></button>
                  @if (canDeleteMatch(m)) {
                    <button type="button" class="btn btn--icon btn--danger" (click)="deleteMatchOut.emit(m.id)" [title]="i18n.pick('Usuń ten mecz', 'Delete match')" [attr.aria-label]="i18n.pick('Usuń ten mecz', 'Delete match')"><app-spoda-icon name="trash" [size]="15" /></button>
                  }
                }
              </div>
            </div>

            <div class="scoreboard-container">
              <app-match-banner
                [homeTeamName]="resolveSideDisplayName(m.homeSide)"
                [awayTeamName]="resolveSideDisplayName(m.awaySide)"
                [homeAssetId]="m.homeSide.assetId"
                [awayAssetId]="m.awaySide.assetId"
                [homeLogoUrl]="m.homeSide.logoUrl"
                [awayLogoUrl]="m.awaySide.logoUrl"
                [homeShield]="m.homeSide.shield"
                [awayShield]="m.awaySide.shield"
                [homeTeamId]="m.homeSide.teamId"
                [awayTeamId]="m.awaySide.teamId"
                [homeGoals]="m.homeSide.goals"
                [awayGoals]="m.awaySide.goals"
                [penaltyHomeGoals]="m.penaltyHomeGoals"
                [penaltyAwayGoals]="m.penaltyAwayGoals"
                [penaltyWinnerSide]="m.penaltyWinnerSide"
                [matchDate]="m.createdAt"
                [seasonLogoUrl]="season()?.logoUrl || season()?.image"
                [isFinished]="m.finished"
                [compact]="true"
                [homeDetails]="getFullTeamDetails(m.homeSide.teamId, resolveSideDisplayName(m.homeSide))"
                [awayDetails]="getFullTeamDetails(m.awaySide.teamId, resolveSideDisplayName(m.awaySide))"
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
                    <span class="player-alias" [title]="p.alias">{{ p.alias }}</span>
                    <span class="player-stats-mini">
                      @if (p.goals > 0) { <small><app-spoda-icon name="football" [size]="12" />{{ p.goals }}</small> }
                      @if (p.assists > 0) { <small><app-spoda-icon name="assist" [size]="12" />{{ p.assists }}</small> }
                    </span>
                  </div>
                }
                @for (og of m.awaySide.players; track og.playerId) {
                  @if (og.ownGoals > 0) {
                    <div class="player-entry player-entry--og" [title]="i18n.pick('Bramka samobójcza', 'Own goal')">
                      <span class="player-alias">{{ og.alias }}</span><span class="og-tag">({{ i18n.pick('s.', 'OG') }})@if (og.ownGoals > 1) { ×{{ og.ownGoals }} }</span>
                      <app-spoda-icon name="football" tone="red" [size]="13" />
                    </div>
                  }
                }
              </div>
              <div class="players-col away-players">
                @for (p of m.awaySide.players; track p.playerId) {
                  <div class="player-entry">
                    <span class="player-stats-mini">
                      @if (p.assists > 0) { <small><app-spoda-icon name="assist" [size]="12" />{{ p.assists }}</small> }
                      @if (p.goals > 0) { <small><app-spoda-icon name="football" [size]="12" />{{ p.goals }}</small> }
                    </span>
                    <span class="player-alias" [title]="p.alias">{{ p.alias }}</span>
                  </div>
                }
                @for (og of m.homeSide.players; track og.playerId) {
                  @if (og.ownGoals > 0) {
                    <div class="player-entry player-entry--og" [title]="i18n.pick('Bramka samobójcza', 'Own goal')">
                      <app-spoda-icon name="football" tone="red" [size]="13" />
                      <span class="player-alias">{{ og.alias }}</span><span class="og-tag">({{ i18n.pick('s.', 'OG') }})@if (og.ownGoals > 1) { ×{{ og.ownGoals }} }</span>
                    </div>
                  }
                }
              </div>
            </div>
          </div>
        } @empty {
          <div class="empty-box">
            <span class="empty-icon"><app-spoda-icon name="football" [size]="28" /></span>
            @if (hasActiveFilters() && matches().length > 0) {
              <p>{{ i18n.pick('Brak meczów pasujących do wybranych filtrów.', 'No matches found for the selected filters.') }}</p>
              <button type="button" class="btn btn--secondary btn--sm" (click)="resetFilters()">
                {{ i18n.pick('Wyczyść filtry', 'Reset filters') }}
              </button>
            } @else {
              <p>{{ i18n.pick('Brak rozegranych meczów w tym sezonie.', 'No matches played in this season yet.') }}</p>
            }
          </div>
        }
      </div>

      @if (totalPages() > 1) {
        <div class="pagination-wrapper">
            <button type="button" class="btn-page" (click)="prevPage()" [disabled]="effectivePage() === 1">◀</button>
            <span class="page-info">Strona <strong>{{ effectivePage() }}</strong> z {{ totalPages() }}</span>
            <button type="button" class="btn-page" (click)="nextPage()" [disabled]="effectivePage() === totalPages()">▶</button>
        </div>
      }
    </section>
  `,
  styles: [
    `
      .matches-header {
        flex-direction: column;
        align-items: stretch;
        gap: 10px;
      }

      .matches-header-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        width: 100%;

        h2 {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
          min-width: 0;
          margin: 0;
        }
      }

      .matches-header-actions {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
      }

      .match-filter-toggle-btn {
        position: relative;

        &.is-open,
        &.has-filters {
          background: var(--beer-gold-soft);
          border-color: var(--beer-gold);
          color: var(--heading-color);
        }
      }

      .match-filter-count-dot {
        position: absolute;
        top: -5px;
        right: -5px;
        min-width: 16px;
        height: 16px;
        padding: 0 4px;
        border-radius: 999px;
        background: var(--beer-gold);
        color: #1f140a;
        font-size: 0.65rem;
        font-weight: 900;
        line-height: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
      }

      .matches-filter-bar {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
        padding: 9px 11px;
        border-radius: 12px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
      }

      .match-search-box {
        position: relative;
        display: flex;
        align-items: center;
        gap: 7px;
        flex: 1 1 180px;
        min-width: 0;
        height: 34px;
        padding: 0 10px;
        border-radius: 9px;
        background: var(--card-bg);
        border: 1px solid var(--border-color);
        color: var(--text-muted);

        &:focus-within {
          border-color: var(--beer-gold);
          box-shadow: 0 0 0 2px var(--beer-gold-soft);
        }
      }

      .match-search-input {
        flex: 1;
        min-width: 0;
        min-height: 30px !important;
        height: 30px;
        padding: 0 !important;
        border: none !important;
        background: transparent !important;
        box-shadow: none !important;
        font-size: 0.82rem;
        font-weight: 600;
        color: var(--text-dark);
      }

      .match-search-clear {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 22px;
        height: 22px;
        border-radius: 6px;
        background: transparent;
        color: var(--text-muted);
        cursor: pointer;

        &:hover {
          background: var(--surface-hover);
          color: var(--heading-color);
        }
      }

      .match-week-select {
        height: 34px;
        min-height: 34px;
        padding: 0 30px 0 10px;
        border-radius: 9px;
        background: var(--card-bg);
        border: 1px solid var(--border-color);
        color: var(--text-dark);
        font-size: 0.78rem;
        font-weight: 700;
        cursor: pointer;
      }

      .match-reset-btn {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 34px;
        padding: 0 10px;
        border-radius: 9px;
        background: var(--beer-gold-soft);
        border: 1px solid color-mix(in srgb, var(--beer-gold) 45%, var(--border-color));
        color: var(--heading-color);
        font-size: 0.75rem;
        font-weight: 800;
        cursor: pointer;
        white-space: nowrap;

        &:hover {
          border-color: var(--beer-gold);
        }
      }

      .btn-add-match-inline {
        flex-shrink: 0;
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
        gap: 10px;

        &.match-list--grid {
          @media (min-width: 960px) {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 12px;
            align-items: start;

            .empty-box {
              grid-column: 1 / -1;
            }
          }
        }

        @media (max-width: 600px) {
          gap: 8px;
          padding: 8px 0;
          margin: -14px -14px -14px;
          background: var(--surface-bg);
          border-radius: 0 0 var(--radius-md) var(--radius-md);
        }
      }

      .match-element {
        display: flex;
        flex-direction: column;
        gap: 8px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        border-radius: var(--radius-md);
        padding: 12px 14px;
        cursor: pointer;
        transition: border-color 0.16s ease, background-color 0.16s ease;

        &.is-live {
          background: color-mix(in srgb, #22c55e 6%, var(--surface-bg));
          border-color: color-mix(in srgb, #22c55e 45%, var(--border-color));
          box-shadow: inset 4px 0 0 #22c55e;

          .spoda-badge--active {
            background: #16a34a;
            color: #ffffff;
            border-color: #15803d;
            font-weight: 800;
          }
        }

        &.finished {
          border-color: var(--border-color);
          box-shadow: none;
        }

        @media (max-width: 600px) {
          background: var(--card-bg);
          border: none;
          border-top: 1px solid var(--border-color);
          border-bottom: 1px solid var(--border-color);
          border-radius: 0;
          padding: 12px 14px;

          &:first-child {
            border-top: none;
          }

          &:last-child {
            border-bottom: none;
          }
        }
      }

      .match-header-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;

        @media (max-width: 600px) {
          align-items: flex-start;
          gap: 6px;
        }
      }

      .match-meta-left {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 4px 6px;
        min-width: 0;

        @media (max-width: 600px) {
          gap: 3px 5px;
          padding-top: 3px;
        }
      }

      .meta-chunk {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        white-space: nowrap;
      }

      .match-index-label {
        font-size: 0.74rem;
        font-weight: 800;
        color: var(--text-muted);
        font-variant-numeric: tabular-nums;
      }

      .match-week-label {
        font-size: 0.74rem;
        color: var(--heading-color);
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.03em;
      }

      .cup-stage-badge {
        display: inline-flex;
        align-items: center;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 0.7rem;
        font-weight: 800;
        letter-spacing: 0.03em;
        text-transform: uppercase;
        background: color-mix(in srgb, var(--beer-gold) 16%, var(--surface-bg));
        border: 1px solid color-mix(in srgb, var(--beer-gold) 45%, var(--border-color));
        color: var(--heading-color);
      }

      .cup-pk-inline {
        font-size: 0.7rem;
        font-weight: 800;
        color: var(--heading-color);
        font-variant-numeric: tabular-nums;
      }

      .meta-sep {
        color: var(--text-muted);
        opacity: 0.45;
        font-weight: 800;
      }

      .league-match-number-badge {
        font-size: 0.7rem;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        color: var(--text-muted);
        opacity: 0.72;
        padding: 1px 6px;
        border-radius: 6px;
        background: color-mix(in srgb, var(--surface-bg) 70%, transparent);
        border: 1px solid color-mix(in srgb, var(--border-color) 65%, transparent);
        line-height: 1.3;
        user-select: none;
      }

      .match-date-mini {
        font-size: 0.72rem;
        color: var(--text-muted);
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }

      .match-comments-badge {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        padding: 2px 7px;
        border-radius: 999px;
        font-size: 0.7rem;
        font-weight: 700;
        color: var(--text-muted);
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
      }

      .live-dot {
        display: inline-block;
        width: 7px;
        height: 7px;
        border-radius: 999px;
        background: #ffffff;
        box-shadow: 0 0 0 0 rgba(255, 255, 255, 0.75);
        animation: live-pulse 1.4s infinite ease-in-out;
      }

      @keyframes live-pulse {
        0%, 100% {
          transform: scale(0.92);
          box-shadow: 0 0 0 0 rgba(255, 255, 255, 0.7);
        }
        50% {
          transform: scale(1.12);
          box-shadow: 0 0 0 4px rgba(255, 255, 255, 0);
        }
      }

      .header-right-actions {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;

        .btn--icon {
          width: 32px;
          height: 32px;
          min-width: 32px;
          min-height: 32px;
          padding: 0;
          font-size: 0.88rem;
          border-radius: 9px;
        }

        @media (max-width: 600px) {
          gap: 4px;

          .btn--icon {
            width: 28px;
            height: 28px;
            min-width: 28px;
            min-height: 28px;
            border-radius: 8px;
          }
        }
      }

      .scoreboard-container {
        width: 100%;
      }

      .match-players-split {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        gap: 6px 12px;
        padding: 8px 4px 0;
        border-top: 1px dashed color-mix(in srgb, var(--border-color) 75%, transparent);
      }

      .players-col {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;

        &.home-players {
          align-items: flex-start;
        }
        &.away-players {
          align-items: flex-end;
        }

        .player-entry {
          display: flex;
          align-items: center;
          flex-wrap: nowrap;
          gap: 4px;
          max-width: 100%;
          min-width: 0;
        }

        .player-alias {
          font-size: 0.74rem;
          font-weight: 700;
          color: var(--text-dark);
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .player-stats-mini {
          display: inline-flex;
          align-items: center;
          flex-shrink: 0;
          gap: 3px;

          small {
            display: inline-flex;
            align-items: center;
            gap: 1.5px;
            font-size: 0.68rem;
            color: var(--beer-gold);
            font-weight: 800;
            white-space: nowrap;

            &.stat-yellow {
              color: #d97706;
            }

            &.stat-red {
              color: #dc2626;
            }
          }
        }

        .player-entry--og {
          flex-wrap: nowrap;
          gap: 4px;

          .og-tag {
            flex-shrink: 0;
            font-size: 0.72rem;
            font-weight: 600;
            color: var(--text-muted);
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
  private authService = inject(AuthService);
  matches = input<any[]>([]);
  season = input<any | null>(null);
  activeMatchweek = input<number>(1);
  canEdit = input<boolean>(false);
  canManageLeague = input<boolean>(false);
  showMatchForm = input<boolean>(false);
  fullWidth = input<boolean>(false);
  pageSize = input<number>(8);
  teams = input<any[]>([]);
  leagueTeamAliases = input<Record<string, string>>({});
  lastCupMatchId = input<string | null>(null);

  addMatchOut = output<void>();
  editMatchOut = output<any>();
  deleteMatchOut = output<string>();
  viewMatchOut = output<any>();

  currentPage = signal(1);
  activeTooltip = signal<string | null>(null);
  showFilters = signal(false);
  searchQuery = signal('');
  matchweekFilter = signal<number | 'ALL'>('ALL');

  availableMatchweeks = computed(() =>
    Array.from(
      new Set(
        this.matches()
          .map((m) => Number(m.matchweek))
          .filter((w) => !Number.isNaN(w)),
      ),
    ).sort((a, b) => b - a),
  );

  activeFiltersCount = computed(
    () => (this.searchQuery().trim() ? 1 : 0) + (this.matchweekFilter() !== 'ALL' ? 1 : 0),
  );

  hasActiveFilters = computed(() => this.activeFiltersCount() > 0);

  filteredMatches = computed(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const mw = this.matchweekFilter();
    return this.matches().filter((m) => {
      if (mw !== 'ALL' && Number(m.matchweek) !== mw) {
        return false;
      }
      if (!query) {
        return true;
      }
      const numMatch = m.leagueMatchNumber != null && `#${m.leagueMatchNumber}`.includes(query);
      if (numMatch) return true;

      const homeName = this.resolveSideDisplayName(m.homeSide).toLowerCase();
      const awayName = this.resolveSideDisplayName(m.awaySide).toLowerCase();
      if (homeName.includes(query) || awayName.includes(query)) {
        return true;
      }

      const players: Array<{ alias?: string }> = [
        ...(m.homeSide?.players ?? []),
        ...(m.awaySide?.players ?? []),
      ];
      return players.some((p) => (p.alias ?? '').toLowerCase().includes(query));
    });
  });

  totalPages = computed(() => Math.ceil(this.filteredMatches().length / Math.max(1, this.pageSize())));
  effectivePage = computed(() => Math.min(this.currentPage(), Math.max(1, this.totalPages())));
  teamsMap = computed(() => new Map<string, any>(this.teams().map((t) => [t.id, t])));

  paginatedMatches = computed(() => {
    const size = Math.max(1, this.pageSize());
    const startIndex = (this.effectivePage() - 1) * size;
    return this.filteredMatches().slice(startIndex, startIndex + size);
  });

  toggleFilters(): void {
    const next = !this.showFilters();
    this.showFilters.set(next);
    if (next) {
      setTimeout(() => {
        document.querySelector<HTMLInputElement>('.match-search-input')?.focus();
      }, 30);
    }
  }

  onSearchChange(value: string): void {
    this.searchQuery.set(value);
    this.currentPage.set(1);
  }

  onMatchweekFilterChange(value: number | 'ALL'): void {
    this.matchweekFilter.set(value);
    this.currentPage.set(1);
  }

  resetFilters(): void {
    this.searchQuery.set('');
    this.matchweekFilter.set('ALL');
    this.currentPage.set(1);
  }

  nextPage() {
    const current = this.effectivePage();
    if (current < this.totalPages()) {
      this.currentPage.set(current + 1);
    }
  }

  prevPage() {
    const current = this.effectivePage();
    if (current > 1) {
      this.currentPage.set(current - 1);
    }
  }

  canDeleteMatch(m: any): boolean {
    if (!this.canEdit() || this.season()?.status === 'FINISHED') return false;
    if (this.canManageLeague()) return true;
    const uid = this.authService.userId();
    return Boolean(uid && m?.createdBy && m.createdBy === uid);
  }

  isCupMatchDeleteBlocked(m: any): boolean {
    if (this.season()?.competitionType !== 'CUP' || !m?.finished) return false;
    return m?.id !== this.lastCupMatchId();
  }

  toggleTooltip(id: string, side: 'home' | 'away', event: Event) {
    event.stopPropagation();
    const key = `${id}-${side}`;
    this.activeTooltip.set(this.activeTooltip() === key ? null : key);
  }

  getFullTeamDetails(teamId: string, fallbackName: string) {
    if (!teamId) return { name: fallbackName, alias: null };
    const team = this.teamsMap().get(teamId);
    const leagueAlias = this.leagueTeamAliases()[teamId];
    return {
      name: this.i18n.resolveTeamName(team, null, fallbackName),
      alias: leagueAlias || team?.alias || null,
    };
  }

  resolveSideDisplayName(side: any): string {
    if (!side) return '';
    if (side.teamId || (side.teamName && side.teamName !== 'Unknown')) {
      return side.teamName || '';
    }
    if (Array.isArray(side.players) && side.players.length > 0) {
      return side.players.map((p: any) => p.alias).join(' / ');
    }
    return side.teamName || '';
  }

  getCupStageBadge(match: any): string | null {
    const s = this.season();
    if (!s || s.competitionType !== 'CUP' || !match?.cupStage) {
      return null;
    }
    const groups = s.cupConfig?.cupGroups || [];
    const groupName = match.cupGroupId
      ? groups.find((g: any) => g.groupId === match.cupGroupId)?.name || match.cupGroupId
      : null;
    const slots = s.cupConfig?.cupBracketSlots || [];
    const slot = match.cupTieId
      ? slots.find((sl: any) => (sl.tieId || sl.slotId) === match.cupTieId)
      : null;
    const isTwoLegged =
      Boolean(s.cupConfig?.twoLeggedKnockout) &&
      !(s.cupConfig?.singleMatchFinal && match.cupStage === 'FINAL') &&
      match.cupStage !== 'THIRD_PLACE';

    return formatCupStageLabel(match.cupStage, this.i18n.lang() === 'pl', {
      groupName,
      legNumber: match.legNumber,
      twoLegged: slot ? isTwoLegged : match.legNumber === 1 || match.legNumber === 2,
    });
  }
}
