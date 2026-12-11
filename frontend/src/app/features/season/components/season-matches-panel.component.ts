import { Component, computed, inject, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatchBannerComponent } from '../../../shared/components/match-banner/match-banner.component';
import { I18nService } from '../../../core/services/i18n.service';
import { AuthService } from '../../../core/services/auth.service';
import { SpodaIconComponent } from '../../../shared/components/spoda-icon/spoda-icon.component';
import { formatCupStageLabel } from '../../../core/models/season.model';

@Component({
  selector: 'app-season-matches-panel',
  standalone: true,
  imports: [CommonModule, MatchBannerComponent, SpodaIconComponent],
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

          @if (canEdit() && !showMatchForm() && season()?.status !== 'FINISHED' && season()?.competitionType !== 'CUP') {
            <button type="button" class="btn btn--primary btn--sm btn-add-match-inline" (click)="addMatchOut.emit()">
              <app-spoda-icon name="plus" [size]="14" /> {{ i18n.pick('Dodaj', 'Add') }}
            </button>
          }
        </div>
        <p class="panel-subtitle">{{ i18n.pick('Kliknij ikonę oka na karcie meczu, aby zobaczyć szczegóły i komentarze', 'Click the eye icon on a match card to view details and commentary') }}</p>
      </div>

      <div class="match-list">
        @for (m of paginatedMatches(); track m.id) {
          <div class="match-element animate-in" [attr.data-match-id]="m.id" [class.finished]="m.finished">
            <div class="match-header-row">
              <div class="match-meta-left">
                <span class="match-index-label">#{{ $index + 1 + (currentPage() - 1) * pageSize }}</span>
                @if (getCupStageBadge(m); as stageBadge) {
                  <span class="meta-sep" aria-hidden="true">•</span>
                  <span class="cup-stage-badge">{{ stageBadge }}</span>
                }
                <span class="meta-sep" aria-hidden="true">•</span>
                <span class="match-week-label">{{ i18n.pick('Kol.', 'MW') }} {{ m.matchweek }}</span>
                <span class="meta-sep" aria-hidden="true">•</span>
                @if (m.finished) {
                  <span class="spoda-badge">{{ i18n.pick('Koniec', 'FT') }}</span>
                } @else if (m.live || m.started) {
                  <span class="spoda-badge spoda-badge--active">
                    <span class="blinking-ball"><img src="/trionda.png" alt="" /></span>
                    {{ i18n.pick('Na żywo', 'Live') }}
                  </span>
                } @else {
                  <span class="spoda-badge spoda-badge--scheduled">{{ i18n.pick('Zaplanowany', 'Scheduled') }}</span>
                }
                @if (m.createdAt) {
                  <span class="meta-sep" aria-hidden="true">•</span>
                  <time class="match-date-mini">{{ m.createdAt | date:'dd.MM, HH:mm' }}</time>
                }
                @if (m.penaltyHomeGoals != null && m.penaltyAwayGoals != null) {
                  <span class="cup-pk-inline">
                    {{ m.homeSide.goals }}:{{ m.awaySide.goals }} ({{ i18n.pick('k.', 'pen.') }} {{ m.penaltyHomeGoals }}:{{ m.penaltyAwayGoals }})
                  </span>
                }
              </div>

              <div class="header-right-actions">
                <button type="button" class="btn btn--icon" (click)="viewMatchOut.emit(m)" [title]="i18n.pick('Szczegóły meczu', 'Match details')" [attr.aria-label]="i18n.pick('Szczegóły meczu', 'Match details')"><app-spoda-icon name="eye" [size]="15" /></button>
                @if (m.finished) {
                  @if (canDeleteMatch(m)) {
                    @if (isCupMatchDeleteBlocked(m)) {
                      <button type="button" class="btn btn--icon btn--danger" disabled [title]="i18n.pick('Cofnąć można tylko ostatni mecz', 'Only the last played match can be undone')" [attr.aria-label]="i18n.pick('Cofnąć można tylko ostatni mecz', 'Only the last played match can be undone')"><app-spoda-icon name="trash" [size]="15" /></button>
                    } @else {
                      <button type="button" class="btn btn--icon btn--danger" (click)="deleteMatchOut.emit(m.id)" [title]="i18n.pick('Usuń ten mecz', 'Delete match')" [attr.aria-label]="i18n.pick('Usuń ten mecz', 'Delete match')"><app-spoda-icon name="trash" [size]="15" /></button>
                    }
                  }
                } @else if (canEdit() && season()?.status !== 'FINISHED') {
                  <button type="button" class="btn btn--icon" (click)="editMatchOut.emit(m)" [title]="i18n.pick('Edytuj mecz', 'Edit match')" [attr.aria-label]="i18n.pick('Edytuj mecz', 'Edit match')"><app-spoda-icon name="edit" [size]="15" /></button>
                  @if (canDeleteMatch(m)) {
                    <button type="button" class="btn btn--icon btn--danger" (click)="deleteMatchOut.emit(m.id)" [title]="i18n.pick('Usuń ten mecz', 'Delete match')" [attr.aria-label]="i18n.pick('Usuń ten mecz', 'Delete match')"><app-spoda-icon name="trash" [size]="15" /></button>
                  }
                }
              </div>
            </div>

            @if (!m.finished && !m.live && !m.started) {
              <div class="scheduled-teams-row">
                <span class="team-name team-name--home" [title]="resolveSideDisplayName(m.homeSide)">
                  {{ resolveSideDisplayName(m.homeSide) }}
                </span>
                <span class="vs-pill">vs</span>
                <span class="team-name team-name--away" [title]="resolveSideDisplayName(m.awaySide)">
                  {{ resolveSideDisplayName(m.awaySide) }}
                </span>
              </div>
            } @else {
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
            }

            @if (!m.finished && canEdit() && season()?.status !== 'FINISHED') {
              <div class="match-bottom-actions">
                <button type="button" class="btn btn--primary btn--sm" (click)="editMatchOut.emit(m)">
                  <app-spoda-icon name="football" [size]="14" />
                  <span>{{ i18n.pick('Zagraj', 'Play') }}</span>
                </button>
                <button type="button" class="btn btn--secondary btn--sm" (click)="advanceMatchOut.emit(m)">
                  <span>{{ i18n.pick('Przesuń dalej', 'Advance') }}</span>
                </button>
              </div>
            }

            <div class="match-players-split">
              <div class="players-col home-players">
                @for (p of m.homeSide.players; track p.playerId) {
                  <div class="player-entry">
                    <span class="player-alias" [title]="p.alias">{{ p.alias }}</span>
                    <span class="player-stats-mini">
                      @if (p.goals > 0) { <small><app-spoda-icon name="football" [size]="12" />{{ p.goals }}</small> }
                      @if (p.assists > 0) { <small><app-spoda-icon name="assist" [size]="12" />{{ p.assists }}</small> }
                      @if (p.yellowCards > 0) { <small class="stat-yellow"><app-spoda-icon name="card-yellow" [size]="12" />{{ p.yellowCards }}</small> }
                      @if (p.redCards > 0) { <small class="stat-red"><app-spoda-icon name="card-red" [size]="12" />{{ p.redCards }}</small> }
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
                      @if (p.redCards > 0) { <small class="stat-red"><app-spoda-icon name="card-red" [size]="12" />{{ p.redCards }}</small> }
                      @if (p.yellowCards > 0) { <small class="stat-yellow"><app-spoda-icon name="card-yellow" [size]="12" />{{ p.yellowCards }}</small> }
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
      .matches-header {
        flex-direction: column;
        align-items: stretch;
        gap: 4px;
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
        border: 1px solid color-mix(in srgb, var(--beer-gold) 45%, var(--border-color));
        border-radius: var(--radius-md);
        padding: 12px 14px;
        transition: border-color 0.16s ease, background-color 0.16s ease;

        &.finished {
          border-color: var(--border-color);
        }

        @media (max-width: 600px) {
          background: var(--card-bg);
          border: none;
          border-top: 1px solid var(--border-color);
          border-bottom: 1px solid var(--border-color);
          border-radius: 0;
          padding: 14px;
          box-shadow: inset 3px 0 0 var(--beer-gold);

          &.finished {
            box-shadow: none;
          }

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
      }

      .match-meta-left {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 5px 6px;
        min-width: 0;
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

      .spoda-badge--scheduled {
        background: color-mix(in srgb, var(--text-muted) 12%, var(--surface-bg));
        border: 1px solid var(--border-color);
        color: var(--text-muted);
        font-size: 0.68rem;
        padding: 2px 7px;
        border-radius: 999px;
        font-weight: 700;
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

      .match-date-mini {
        font-size: 0.72rem;
        color: var(--text-muted);
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }

      .blinking-ball {
        display: inline-flex;
        align-items: center;
        animation: heartbeat-ball 1.2s infinite ease-in-out;

        img {
          height: 14px;
          width: 14px;
          object-fit: contain;
        }
      }

      @keyframes heartbeat-ball {
        0%,
        100% {
          transform: scale(1);
          opacity: 1;
        }
        50% {
          transform: scale(1.22);
          opacity: 0.75;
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
          font-size: 0.88rem;
          border-radius: 9px;
        }
      }

      .scheduled-teams-row {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
        align-items: center;
        gap: 10px;
        padding: 6px 2px;

        .team-name {
          font-size: 0.92rem;
          font-weight: 800;
          color: var(--heading-color);
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;

          &--home {
            text-align: right;
          }

          &--away {
            text-align: left;
          }
        }

        .vs-pill {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          padding: 2px 8px;
          border-radius: 999px;
          font-size: 0.7rem;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          background: var(--surface-bg);
          border: 1px solid var(--border-color);
          color: var(--text-muted);
          flex-shrink: 0;
        }
      }

      .scoreboard-container {
        width: 100%;
      }

      .match-bottom-actions {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
        width: 100%;
        padding-top: 6px;
        border-top: 1px dashed color-mix(in srgb, var(--border-color) 75%, transparent);

        .btn {
          width: 100%;
          min-width: 0;
          height: 36px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 0 10px;
          box-sizing: border-box;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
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
  teams = input<any[]>([]);
  leagueTeamAliases = input<Record<string, string>>({});
  lastCupMatchId = input<string | null>(null);

  addMatchOut = output<void>();
  editMatchOut = output<any>();
  advanceMatchOut = output<any>();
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
    const team = this.teams().find((t) => t.id === teamId);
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
