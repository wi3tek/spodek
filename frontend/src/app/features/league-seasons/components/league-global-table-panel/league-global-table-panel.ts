import {
  Component,
  HostListener,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  GlobalLeagueTableResponse,
  GlobalTableEntry,
  League,
} from '../../../../core/models/league.model';
import { I18nService } from '../../../../core/services/i18n.service';
import { PlayerAvatarComponent } from '../../../../shared/components/player-avatar/player-avatar.component';
import { SpodaIconComponent } from '../../../../shared/components/spoda-icon/spoda-icon.component';
import { InfoTooltipComponent } from '../../../../shared/components/info-tooltip/info-tooltip.component';
import { EloHowToModalComponent } from '../../../../shared/components/elo-how-to-modal/elo-how-to-modal.component';
import {
  PLAYER_INDIVIDUAL_STATS_SINCE,
  PLAYER_OWN_GOALS_STATS_SINCE,
  getStatsCutoffFootnote,
} from '../../../../core/config/app-stats.config';
import {
  ELO_CHART_PALETTE,
  EloComparePreset,
  LeagueEloTimelineChartComponent,
} from '../../../../shared/components/league-elo-timeline-chart/league-elo-timeline-chart';


export type GlobalTableSortKey =
  | 'alias'
  | 'matchesPlayed'
  | 'wins'
  | 'draws'
  | 'losses'
  | 'individualGoals'
  | 'assists'
  | 'ownGoals'
  | 'goalsScored'
  | 'goalsLost'
  | 'goalDifference'
  | 'yellowCards'
  | 'redCards'
  | 'currentElo'
  | 'points'
  | 'winRatio';

@Component({
  selector: 'app-league-global-table-panel',
  standalone: true,
  imports: [
    CommonModule,
    PlayerAvatarComponent,
    SpodaIconComponent,
    InfoTooltipComponent,
    EloHowToModalComponent,
    LeagueEloTimelineChartComponent,
  ],
  templateUrl: './league-global-table-panel.html',
  styleUrls: ['./league-global-table-panel.scss'],
})
export class LeagueGlobalTablePanelComponent {
  public readonly i18n = inject(I18nService);
  readonly individualStatsSince = PLAYER_INDIVIDUAL_STATS_SINCE;
  readonly ownGoalsStatsSince = PLAYER_OWN_GOALS_STATS_SINCE;
  readonly cutoffFootnote = computed(() =>
    getStatsCutoffFootnote(this.i18n.pick('pl', 'en') as 'pl' | 'en', true),
  );

  leagueId = input.required<string>();
  league = input<League | null>(null);
  data = input<GlobalLeagueTableResponse | null>(null);
  isLoading = input<boolean>(false);

  playerClickOut = output<string>();

  selectedCompetitionType = signal<'SEASON' | 'CUP' | 'ALL'>('SEASON');
  selectedMatchFormat = signal<string>('TWO_VS_TWO');
  sortKey = signal<GlobalTableSortKey>('currentElo');
  sortDirection = signal<'asc' | 'desc'>('desc');

  hiddenPlayerIds = signal<string[]>([]);
  hideProvisionalElo = signal<boolean>(false);
  showHiddenModal = signal<boolean>(false);
  showEloHowToModal = signal<boolean>(false);
  expandedPlayerId = signal<string | null>(null);

  comparePreset = signal<EloComparePreset>('top8');
  customComparedIds = signal<string[]>([]);

  availableCompetitionTypes = computed<('SEASON' | 'CUP' | 'ALL')[]>(
    () => this.data()?.availableCompetitionTypes ?? ['SEASON'],
  );

  showCompetitionSwitcher = computed(() => this.availableCompetitionTypes().length > 1);

  availableFormats = computed<string[]>(() => {
    const map = this.data()?.formatsByCompetitionType;
    const comp = this.selectedCompetitionType();
    return map?.[comp] ?? ['TWO_VS_TWO'];
  });

  showFormatSwitcher = computed(() => this.availableFormats().length > 1);

  isEloColumnVisible = computed(() => {
    const respFlag = this.data()?.playerEloEnabled;
    if (typeof respFlag === 'boolean') {
      return respFlag;
    }
    return this.league()?.playerEloEnabled !== false;
  });

  livePlayerSet = computed(() => new Set<string>(this.data()?.livePlayerIds ?? []));
  hiddenSet = computed(() => new Set<string>(this.hiddenPlayerIds()));

  activeRawRows = computed<GlobalTableEntry[]>(() => {
    const d = this.data();
    if (!d) return [];
    const key = `${this.selectedCompetitionType()}:${this.selectedMatchFormat()}`;
    return d.tables?.[key] ?? [];
  });

  hasAnyOwnGoal = computed(() => this.activeRawRows().some((r) => (r.ownGoals || 0) > 0));

  hiddenPlayersList = computed<GlobalTableEntry[]>(() => {
    const set = this.hiddenSet();
    if (set.size === 0) return [];
    return this.activeRawRows().filter((r) => set.has(r.playerId));
  });

  visibleSortedRows = computed<GlobalTableEntry[]>(() => {
    const hidden = this.hiddenSet();
    const hideProvisional = this.hideProvisionalElo();
    const rows = this.activeRawRows().filter(
      (r) => !hidden.has(r.playerId) && (!hideProvisional || !this.isEloProvisional(r)),
    );
    const key = this.sortKey();
    const dir = this.sortDirection();

    return [...rows].sort((a, b) => {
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

      if (b.currentElo !== a.currentElo) return b.currentElo - a.currentElo;
      if (b.winRatio !== a.winRatio) return b.winRatio - a.winRatio;
      if (b.points !== a.points) return b.points - a.points;
      if (b.goalDifference !== a.goalDifference) return b.goalDifference - a.goalDifference;
      return String(a.alias ?? '').localeCompare(String(b.alias ?? ''), 'pl', {
        sensitivity: 'base',
      });
    });
  });

  // Stały kolor dla każdego gracza niezależny od sortowania tabeli i zaznaczenia
  playerColorMap = computed(() => {
    const byElo = [...this.activeRawRows()].sort(
      (a, b) =>
        b.currentElo - a.currentElo ||
        b.matchesPlayed - a.matchesPlayed ||
        String(a.alias ?? '').localeCompare(String(b.alias ?? ''), 'pl', {
          sensitivity: 'base',
        }),
    );
    const map = new Map<string, string>();
    byElo.forEach((row, idx) => {
      map.set(row.playerId, ELO_CHART_PALETTE[idx % ELO_CHART_PALETTE.length]);
    });
    return map;
  });

  effectiveComparedIds = computed(() => {
    const visible = this.visibleSortedRows();
    const preset = this.comparePreset();
    if (preset === 'all') {
      return new Set(visible.map((r) => r.playerId));
    }
    if (preset === 'top5' || preset === 'top8') {
      const count = preset === 'top5' ? 5 : 8;
      const byElo = [...visible].sort(
        (a, b) => b.currentElo - a.currentElo || b.matchesPlayed - a.matchesPlayed,
      );
      return new Set(byElo.slice(0, count).map((r) => r.playerId));
    }
    const visibleSet = new Set(visible.map((r) => r.playerId));
    return new Set(this.customComparedIds().filter((id) => visibleSet.has(id)));
  });

  constructor() {
    effect(() => {
      const id = this.leagueId();
      if (!id) return;
      this.hiddenPlayerIds.set(this.loadHiddenFromStorage(id));
      this.expandedPlayerId.set(null);
      this.comparePreset.set('top8');
      this.customComparedIds.set([]);
    });

    effect(() => {
      const d = this.data();
      if (!d) return;
      const availComps = d.availableCompetitionTypes ?? ['SEASON'];
      if (!availComps.includes(this.selectedCompetitionType())) {
        this.selectedCompetitionType.set(availComps[0] ?? 'SEASON');
      }
      const formats = d.formatsByCompetitionType?.[this.selectedCompetitionType()] ?? [
        'TWO_VS_TWO',
      ];
      if (!formats.includes(this.selectedMatchFormat())) {
        const preferred = formats.includes('TWO_VS_TWO') ? 'TWO_VS_TWO' : formats[0];
        this.selectedMatchFormat.set(preferred);
      }
    });
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.showEloHowToModal()) {
      this.showEloHowToModal.set(false);
    } else if (this.showHiddenModal()) {
      this.showHiddenModal.set(false);
    }
  }

  selectCompetitionType(type: 'SEASON' | 'CUP' | 'ALL'): void {
    if (this.selectedCompetitionType() === type) return;
    this.selectedCompetitionType.set(type);
    this.expandedPlayerId.set(null);

    const formats = this.data()?.formatsByCompetitionType?.[type] ?? ['TWO_VS_TWO'];
    if (!formats.includes(this.selectedMatchFormat())) {
      this.selectedMatchFormat.set(formats.includes('TWO_VS_TWO') ? 'TWO_VS_TWO' : formats[0]);
    }
  }

  selectMatchFormat(fmt: string): void {
    if (this.selectedMatchFormat() === fmt) return;
    this.selectedMatchFormat.set(fmt);
    this.expandedPlayerId.set(null);
  }

  toggleSort(key: GlobalTableSortKey): void {
    if (this.sortKey() === key) {
      this.sortDirection.update((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      this.sortKey.set(key);
      this.sortDirection.set(key === 'alias' ? 'asc' : 'desc');
    }
  }

  onRowClick(playerId: string): void {
    if (typeof window !== 'undefined') {
      if (window.matchMedia('(max-width: 559px)').matches) {
        this.toggleRowExpand(playerId);
        return;
      }
      if (window.getSelection()?.toString()) {
        return;
      }
    }
    if (this.isEloColumnVisible()) {
      this.togglePlayerCompare(playerId);
    }
  }

  toggleRowExpand(playerId: string): void {
    this.expandedPlayerId.update((curr) => (curr === playerId ? null : playerId));
  }

  togglePlayerCompare(playerId: string, event?: Event): void {
    event?.stopPropagation();
    const next = new Set(this.effectiveComparedIds());
    if (next.has(playerId)) {
      next.delete(playerId);
    } else {
      next.add(playerId);
    }
    this.comparePreset.set('custom');
    this.customComparedIds.set([...next]);
  }

  applyComparePreset(preset: 'top5' | 'top8' | 'all' | 'none'): void {
    if (preset === 'none') {
      this.comparePreset.set('custom');
      this.customComparedIds.set([]);
      return;
    }
    this.comparePreset.set(preset);
  }

  getPlayerColor(playerId: string): string {
    return this.playerColorMap().get(playerId) ?? ELO_CHART_PALETTE[0];
  }

  hidePlayer(playerId: string, event?: Event): void {
    event?.stopPropagation();
    const id = this.leagueId();
    if (!id || !playerId) return;
    this.hiddenPlayerIds.update((list) => {
      if (list.includes(playerId)) return list;
      const next = [...list, playerId];
      this.saveHiddenToStorage(id, next);
      return next;
    });
    if (this.expandedPlayerId() === playerId) {
      this.expandedPlayerId.set(null);
    }
  }

  unhidePlayer(playerId: string): void {
    const id = this.leagueId();
    if (!id) return;
    this.hiddenPlayerIds.update((list) => {
      const next = list.filter((item) => item !== playerId);
      this.saveHiddenToStorage(id, next);
      if (next.length === 0) {
        this.showHiddenModal.set(false);
      }
      return next;
    });
  }

  unhideAllPlayers(): void {
    const id = this.leagueId();
    if (!id) return;
    this.hiddenPlayerIds.set([]);
    this.saveHiddenToStorage(id, []);
    this.showHiddenModal.set(false);
  }

  getCompetitionLabel(type: 'SEASON' | 'CUP' | 'ALL'): string {
    if (type === 'SEASON') return this.i18n.pick('Sezony', 'Seasons');
    if (type === 'CUP') return this.i18n.pick('Puchary', 'Cups');
    return this.i18n.pick('Zbiorczo', 'All');
  }

  getFormatLabel(fmt: string): string {
    return fmt === 'ONE_VS_ONE' ? '1v1' : '2v2';
  }

  toggleHideProvisionalElo(): void {
    this.hideProvisionalElo.update((v) => !v);
  }

  isEloProvisional(row: GlobalTableEntry): boolean {
    if (typeof row.eloProvisional === 'boolean') {
      return row.eloProvisional;
    }
    return typeof row.matchesInFormat === 'number' && row.matchesInFormat < 10;
  }

  eloProvisionalTooltip(row: GlobalTableEntry): string {
    const count = row.matchesInFormat ?? 0;
    const fmtLabel = this.getFormatLabel(this.selectedMatchFormat());
    return this.i18n.pick(
      `Kalibracja rankingu (${fmtLabel}): ${count}/10 meczów (wyższe K=40)`,
      `Rating calibrating (${fmtLabel}): ${count}/10 matches (higher K=40)`,
    );
  }

  formatPerMatch(value: number | undefined, matches: number | undefined): string {
    if (!matches || matches <= 0) return '—';
    return ((value ?? 0) / matches).toFixed(2);
  }

  individualAvgTitle(
    labelPl: string,
    labelEn: string,
    value: number | undefined,
    matches: number | undefined,
    since: string,
  ): string {
    const val = value ?? 0;
    const avg = this.formatPerMatch(val, matches);
    return this.i18n.pick(
      `${labelPl}: ${val} (${avg} / mecz od ${since})`,
      `${labelEn}: ${val} (${avg} / match since ${since})`,
    );
  }

  private getStorageKey(leagueId: string): string {
    return `spoda_global_table_hidden_${leagueId}`;
  }

  private loadHiddenFromStorage(leagueId: string): string[] {
    try {
      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem(this.getStorageKey(leagueId));
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  private saveHiddenToStorage(leagueId: string, ids: string[]): void {
    try {
      if (typeof localStorage === 'undefined') return;
      if (ids.length === 0) {
        localStorage.removeItem(this.getStorageKey(leagueId));
      } else {
        localStorage.setItem(this.getStorageKey(leagueId), JSON.stringify(ids));
      }
    } catch {
      // Ignorujemy ograniczenia storage (np. tryb prywatny)
    }
  }
}
