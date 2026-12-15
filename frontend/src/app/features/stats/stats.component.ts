import {
  Component,
  DestroyRef,
  ElementRef,
  Input,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Chart, ChartConfiguration, ChartDataset } from 'chart.js';
import {
  CompetitionTypeFilter,
  EloPoint,
  FavoriteTeam,
  PlayerRelations,
  Relation,
  StatsMatchFormatFilter,
  StatsResponse,
  StatsService,
} from '../../core/services/stats.service';
import { PLAYER_INDIVIDUAL_STATS_SINCE } from '../../core/config/app-stats.config';
import { CommonService } from '../../core/services/common.service';
import { I18nService } from '../../core/services/i18n.service';
import { SpodaLoaderComponent } from '../../shared/components/spoda-loader/spoda-loader.component';
import { PlayerProfileModalComponent } from '../../shared/components/player-profile-modal/player-profile-modal.component';
import { TeamCrestComponent } from '../../shared/components/team-crest/team-crest.component';
import { ensureLineChartRegistered } from '../../shared/utils/chart-setup';

ensureLineChartRegistered();

type PartnerSortKey =
  | 'matches'
  | 'winRatio'
  | 'drawRatio'
  | 'lossRatio'
  | 'avgScored'
  | 'avgConceded';
type TeamSortKey = 'matches' | 'winRatio' | 'avgScored' | 'avgConceded';

interface EloLineDataset extends ChartDataset<'line', number[]> {
  originalColor: string;
}

@Component({
  selector: 'app-stats',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    SpodaLoaderComponent,
    PlayerProfileModalComponent,
    TeamCrestComponent,
  ],
  templateUrl: './stats.component.html',
  styleUrls: ['./stats.component.scss'],
})
export class StatsComponent implements OnChanges, OnDestroy {
  @Input() leagueId?: string | null;
  @Input() seasonId?: string | null;
  @Input() seasonCode?: string | null;
  @Input() refreshTrigger: number = 0;

  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingVisibilityRefresh = false;
  private readonly visibilityHandler = () => {
    if (document.visibilityState === 'visible' && this.pendingVisibilityRefresh) {
      this.pendingVisibilityRefresh = false;
      this.loadStats();
    }
  };

  constructor() {
    document.addEventListener('visibilitychange', this.visibilityHandler);
  }

  ngOnDestroy(): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    document.removeEventListener('visibilitychange', this.visibilityHandler);
    if (this.chart) this.chart.destroy();
  }

  private _eloChartCanvas!: ElementRef<HTMLCanvasElement>;

  @ViewChild('eloChartCanvas') set eloChartCanvas(content: ElementRef<HTMLCanvasElement>) {
    if (content) {
      this._eloChartCanvas = content;
      this.updateChart();
    }
  }

  private destroyRef = inject(DestroyRef);
  private statsService = inject(StatsService);
  private router = inject(Router);
  public commonService = inject(CommonService);
  public i18n = inject(I18nService);
  readonly individualStatsSince = PLAYER_INDIVIDUAL_STATS_SINCE;

  showPlayerProfileModal = signal(false);

  get isReadOnlyMode(): boolean {
    return this.router.url.includes('/live/');
  }

  private chart: Chart<'line', number[], string> | null = null;

  isLoading = signal(false);
  statsData = signal<StatsResponse | null>(null);
  selectedPlayerId = signal<string>('');

  selectedChartType = signal<'day' | 'match'>('day');
  selectedChartPeriod = signal<string>('50');

  partnerSort = signal<{ key: PartnerSortKey; asc: boolean }>({ key: 'matches', asc: false });
  againstSort = signal<{ key: PartnerSortKey; asc: boolean }>({ key: 'matches', asc: false });
  teamSort = signal<{ key: TeamSortKey; asc: boolean }>({ key: 'matches', asc: false });

  scope = signal<'SEASON' | 'ALL_TIME'>('SEASON');
  competitionType = signal<CompetitionTypeFilter>('ALL');
  matchFormat = signal<StatsMatchFormatFilter>('ALL');

  selectedPlayerRelations = computed<PlayerRelations | null>(() => {
    const id = this.selectedPlayerId();
    const data = this.statsData();
    if (!id || !data || !data.relations) return null;
    return data.relations.find((r) => r.playerId === id) || null;
  });

  sortedPlayedWith = computed<Relation[]>(() => {
    const rels = this.selectedPlayerRelations();
    if (!rels) return [];
    const sort = this.partnerSort();
    return [...rels.playedWith].sort((a, b) => this.compareRelations(a, b, sort.key, sort.asc));
  });

  sortedPlayedAgainst = computed<Relation[]>(() => {
    const rels = this.selectedPlayerRelations();
    if (!rels) return [];
    const sort = this.againstSort();
    return [...rels.playedAgainst].sort((a, b) => this.compareRelations(a, b, sort.key, sort.asc));
  });

  sortedFavoriteTeams = computed<FavoriteTeam[]>(() => {
    const rels = this.selectedPlayerRelations();
    if (!rels) return [];
    const sort = this.teamSort();
    return [...rels.favoriteTeams].sort((a, b) => this.compareTeams(a, b, sort.key, sort.asc));
  });

  ngOnChanges(changes: SimpleChanges): void {
    const contextChanged = Boolean(changes['leagueId'] || changes['seasonId'] || changes['seasonCode']);
    if (contextChanged) {
      this.loadStats();
      return;
    }

    if (changes['refreshTrigger'] && !changes['refreshTrigger'].firstChange) {
      if (this.isReadOnlyMode && document.visibilityState === 'hidden') {
        this.pendingVisibilityRefresh = true;
        return;
      }

      if (this.refreshTimer) clearTimeout(this.refreshTimer);
      const jitterMs = this.isReadOnlyMode ? Math.floor(Math.random() * 2500) : 0;
      this.refreshTimer = setTimeout(() => this.loadStats(), jitterMs);
    }
  }

  loadStats(): void {
    if (!this.leagueId) return;
    if (this.competitionType() === 'ALL' && !this.seasonId) return;
    if (this.isReadOnlyMode && !this.seasonCode) return;

    if (!this.statsData()) {
      this.isLoading.set(true);
    }

    const effectiveMatchFormat: StatsMatchFormatFilter =
      this.scope() === 'ALL_TIME' && !this.isReadOnlyMode ? this.matchFormat() : 'ALL';

    this.statsService
      .getStats(
        this.leagueId,
        this.seasonId ?? '',
        this.isReadOnlyMode,
        this.scope(),
        this.seasonCode,
        this.competitionType(),
        effectiveMatchFormat,
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.statsData.set(data);
          this.isLoading.set(false);

          if (data && data.relations && data.relations.length > 0) {
            const currentId = this.selectedPlayerId();
            const exists = data.relations.some((r) => r.playerId === currentId);
            if (!currentId || !exists) {
              this.selectedPlayerId.set(data.relations[0].playerId);
            }
          } else {
            this.selectedPlayerId.set('');
          }

          setTimeout(() => this.updateChart(), 0);
        },
        error: () => this.isLoading.set(false),
      });
  }

  changeScope(newScope: 'SEASON' | 'ALL_TIME'): void {
    if (this.scope() === newScope) return;
    this.scope.set(newScope);
    if (newScope === 'SEASON') {
      this.matchFormat.set('ALL');
    }
    this.loadStats();
  }

  changeCompetitionType(newType: CompetitionTypeFilter): void {
    if (this.competitionType() === newType) return;
    this.competitionType.set(newType);
    this.loadStats();
  }

  changeMatchFormat(newFormat: StatsMatchFormatFilter): void {
    if (this.matchFormat() === newFormat) return;
    this.matchFormat.set(newFormat);
    this.loadStats();
  }

  onTypeChange(type: 'day' | 'match'): void {
    this.selectedChartType.set(type);
    this.selectedChartPeriod.set(type === 'day' ? '50' : '10');
    this.updateChart();
  }

  onPeriodChange(period: string): void {
    this.selectedChartPeriod.set(period);
    this.updateChart();
  }

  togglePartnerSort(key: PartnerSortKey): void {
    this.partnerSort.update((s) => ({ key, asc: s.key === key ? !s.asc : false }));
  }

  toggleAgainstSort(key: PartnerSortKey): void {
    this.againstSort.update((s) => ({ key, asc: s.key === key ? !s.asc : false }));
  }

  toggleTeamSort(key: TeamSortKey): void {
    this.teamSort.update((s) => ({ key, asc: s.key === key ? !s.asc : false }));
  }

  private compareRelations(a: Relation, b: Relation, key: PartnerSortKey, asc: boolean): number {
    let valA = 0;
    let valB = 0;

    if (key === 'matches') {
      valA = a.matches;
      valB = b.matches;
    } else if (key === 'winRatio') {
      valA = a.wins / a.matches;
      valB = b.wins / b.matches;
    } else if (key === 'drawRatio') {
      valA = a.draws / a.matches;
      valB = b.draws / b.matches;
    } else if (key === 'lossRatio') {
      valA = a.losses / a.matches;
      valB = b.losses / b.matches;
    } else if (key === 'avgScored') {
      valA = a.goalsScoredForTeam / a.matches;
      valB = b.goalsScoredForTeam / b.matches;
    } else if (key === 'avgConceded') {
      valA = a.goalsLostForTeam / a.matches;
      valB = b.goalsLostForTeam / b.matches;
    }

    return asc ? valA - valB : valB - valA;
  }

  private compareTeams(a: FavoriteTeam, b: FavoriteTeam, key: TeamSortKey, asc: boolean): number {
    let valA = 0;
    let valB = 0;

    if (key === 'matches') {
      valA = a.matches;
      valB = b.matches;
    } else if (key === 'winRatio') {
      valA = a.wins / a.matches;
      valB = b.wins / b.matches;
    } else if (key === 'avgScored') {
      valA = a.goalsScored / a.matches;
      valB = b.goalsScored / b.matches;
    } else if (key === 'avgConceded') {
      valA = a.goalsConceded / a.matches;
      valB = b.goalsConceded / b.matches;
    }

    return asc ? valA - valB : valB - valA;
  }

  updateChart(): void {
    const stats = this.statsData();
    if (!stats || !stats.eloChart || stats.eloChart.length === 0 || !this._eloChartCanvas) {
      if (this.chart) {
        this.chart.destroy();
        this.chart = null;
      }
      return;
    }
    if (this.chart) this.chart.destroy();

    const chartType = this.selectedChartType();

    const allKeysStr = new Set<string>();
    stats.eloChart.forEach((line) =>
      line.history.forEach((pt: EloPoint) => {
        const d = new Date(pt.date);
        if (chartType === 'day') {
          allKeysStr.add(
            `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
          );
        } else {
          allKeysStr.add(pt.date);
        }
      }),
    );
    const sortedKeys = Array.from(allKeysStr).sort(
      (a, b) => new Date(a).getTime() - new Date(b).getTime(),
    );

    const period = this.selectedChartPeriod();
    let filteredKeys = sortedKeys;

    if (period !== 'all') {
      const matchdaysCount = parseInt(period, 10);
      filteredKeys = sortedKeys.slice(-matchdaysCount);
    }

    const firstFilteredKeyTime = filteredKeys.length > 0 ? new Date(filteredKeys[0]).getTime() : 0;

    const labels = [
      'Start',
      ...filteredKeys.map((keyStr) => {
        const d = new Date(keyStr);
        if (chartType === 'day') {
          return d.toLocaleDateString('pl-PL', { year: 'numeric', month: 'short', day: 'numeric' });
        } else {
          return `${d.toLocaleDateString('pl-PL', { month: 'short', day: 'numeric' })} ${d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}`;
        }
      }),
    ];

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

    const datasets: EloLineDataset[] = stats.eloChart.map((line, idx) => {
      let startingElo = 1000;

      if (firstFilteredKeyTime > 0) {
        const pastHistory = line.history
          .filter((pt: EloPoint) => new Date(pt.date).getTime() < firstFilteredKeyTime)
          .sort((a: EloPoint, b: EloPoint) => new Date(a.date).getTime() - new Date(b.date).getTime());

        if (pastHistory.length > 0) {
          startingElo = pastHistory[pastHistory.length - 1].elo;
        }
      }

      const dataPoints: number[] = [startingElo];
      let currentElo = startingElo;

      for (const keyStr of filteredKeys) {
        const matchesAtKey = line.history.filter((pt: EloPoint) => {
          if (chartType === 'day') {
            const d = new Date(pt.date);
            return (
              `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` ===
              keyStr
            );
          } else {
            return pt.date === keyStr;
          }
        });

        if (matchesAtKey.length > 0) {
          matchesAtKey.sort(
            (a: EloPoint, b: EloPoint) => new Date(a.date).getTime() - new Date(b.date).getTime(),
          );
          currentElo = matchesAtKey[matchesAtKey.length - 1].elo;
        }
        dataPoints.push(currentElo);
      }

      const color = colors[idx % colors.length];
      return {
        label: line.alias,
        data: dataPoints,
        borderColor: color,
        backgroundColor: color + '20',
        borderWidth: 2,
        tension: 0.1,
        pointRadius: 3,
        pointHoverRadius: 8,
        originalColor: color,
      };
    });

    let hoveredDatasetIndex: number | null = null;
    const config: ChartConfiguration<'line', number[], string> = {
      type: 'line',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        onHover: (event, _elements, chart) => {
          if (!event.native) return;
          const exactPoints = chart.getElementsAtEventForMode(
            event.native,
            'nearest',
            { intersect: true },
            false,
          );
          const newHoveredIndex = exactPoints.length > 0 ? exactPoints[0].datasetIndex : null;
          if (hoveredDatasetIndex !== newHoveredIndex) {
            hoveredDatasetIndex = newHoveredIndex;
            chart.data.datasets.forEach((ds, i: number) => {
              const typedDs = ds as EloLineDataset;
              if (hoveredDatasetIndex === null) {
                typedDs.borderWidth = 2;
                typedDs.borderColor = typedDs.originalColor;
              } else if (i === hoveredDatasetIndex) {
                typedDs.borderWidth = 4;
                typedDs.borderColor = typedDs.originalColor;
              } else {
                typedDs.borderWidth = 1;
                typedDs.borderColor = typedDs.originalColor + '30';
              }
            });
            chart.update();
          }
        },
        plugins: {
          legend: { position: 'top', labels: { font: { weight: 'bold' } } },
          tooltip: {
            filter: (tooltipItem) =>
              hoveredDatasetIndex === null
                ? true
                : tooltipItem.datasetIndex === hoveredDatasetIndex,
            itemSort: (a, b) => (b.raw as number) - (a.raw as number),
          },
        },
        scales: {
          y: {
            grid: { color: '#f1f5f9' },
            ticks: { font: { weight: 'bold' } },
            title: {
              display: true,
              text: chartType === 'day' ? 'Punkty ELO (koniec dnia)' : 'Punkty ELO (po meczu)',
              font: { weight: 'bold' },
            },
          },
          x: { ticks: { autoSkip: true, maxTicksLimit: 20 }, grid: { display: false } },
        },
      },
    };

    const ctx = this._eloChartCanvas.nativeElement.getContext('2d');
    if (ctx) this.chart = new Chart(ctx, config);
  }
}
