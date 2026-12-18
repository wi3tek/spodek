import {
  Component,
  ElementRef,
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
import { Chart, ChartConfiguration, ChartDataset } from 'chart.js';
import { SpodaLoaderComponent } from '../spoda-loader/spoda-loader.component';
import {
  EloTimelineLine,
  EloTimelinePoint,
  EloTimelineResponse,
  StatsService,
} from '../../../core/services/stats.service';
import { I18nService } from '../../../core/services/i18n.service';
import { GlobalTableEntry } from '../../../core/models/league.model';
import { ensureLineChartRegistered } from '../../utils/chart-setup';
import {InfoTooltipComponent} from '../info-tooltip/info-tooltip.component';

ensureLineChartRegistered();

export type EloGranularity = 'month' | 'quarter' | 'year' | 'season' | 'day' | 'match';
export type EloChartMode = 'value' | 'delta';
export type EloComparePreset = 'top5' | 'top8' | 'all' | 'custom';

interface TimelineBucket {
  key: string;
  label: string;
  fullTitle: string;
}

interface PlayerBucketCell {
  elo: number | null;
  delta: number;
  matches: number;
  isDebut: boolean;
  prevElo: number;
}

interface TimelineChartDataset extends ChartDataset<'line', (number | null)[]> {
  originalColor: string;
  meta: PlayerBucketCell[];
  isDeltaMode: boolean;
  granularity: EloGranularity;
  playerId: string;
}

export const ELO_CHART_PALETTE = [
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
  '#06b6d4',
  '#e11d48',
  '#a855f7',
  '#22c55e',
  '#eab308',
  '#0ea5e9',
];

@Component({
  selector: 'app-league-elo-timeline-chart',
  standalone: true,
  imports: [CommonModule, SpodaLoaderComponent,InfoTooltipComponent],
  templateUrl: './league-elo-timeline-chart.html',
  styleUrls: ['./league-elo-timeline-chart.scss'],
})
export class LeagueEloTimelineChartComponent implements OnDestroy {
  private readonly statsService = inject(StatsService);
  public readonly i18n = inject(I18nService);

  leagueId = input.required<string>();
  competitionType = input.required<'SEASON' | 'CUP' | 'ALL'>();
  matchFormat = input.required<string>();
  visibleRows = input<GlobalTableEntry[]>([]);
  selectedPlayerIds = input(new Set<string>());
  comparePreset = input<EloComparePreset>('top8');
  playerColorMap = input(new Map<string, string>());
  isTableLoading = input<boolean>(false);

  togglePlayerOut = output<string>();
  presetChangeOut = output<'top5' | 'top8' | 'all' | 'none'>();

  private canvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('eloCanvas') set eloCanvas(ref: ElementRef<HTMLCanvasElement> | undefined) {
    this.canvasRef = ref;
    if (ref) {
      this.renderChart();
    } else {
      this.destroyChart();
    }
  }

  private chart: Chart<'line', (number | null)[], string> | null = null;
  private readonly cache = new Map<string, EloTimelineResponse>();
  private lastLeagueId: string | null = null;
  private themeObserver: MutationObserver | null = null;
  private readonly darkModeTick = signal(0);

  granularity = signal<EloGranularity>('month');
  chartMode = signal<EloChartMode>('value');
  rangeLimit = signal<number | 'all'>('all');
  isExpanded = signal<boolean>(true);
  isLoading = signal<boolean>(false);
  loadError = signal<boolean>(false);
  timeline = signal<EloTimelineResponse | null>(null);

  hasSeasons = computed(() => (this.timeline()?.seasons?.length ?? 0) > 0);

  availableRanges = computed<{ value: number | 'all'; label: string }[]>(() => {
    const g = this.granularity();
    if (g === 'match') {
      return [
        { value: 10, label: '10' },
        { value: 30, label: '30' },
        { value: 50, label: '50' },
        { value: 100, label: '100' },
        { value: 'all', label: this.i18n.pick('Wszystko', 'All') },
      ];
    }
    if (g === 'day') {
      return [
        { value: 10, label: '10' },
        { value: 20, label: '20' },
        { value: 30, label: '30' },
        { value: 50, label: '50' },
        { value: 'all', label: this.i18n.pick('Wszystko', 'All') },
      ];
    }
    if (g === 'month') {
      return [
        { value: 6, label: this.i18n.pick('6 mies.', '6 mo') },
        { value: 12, label: this.i18n.pick('12 mies.', '12 mo') },
        { value: 24, label: this.i18n.pick('24 mies.', '24 mo') },
        { value: 'all', label: this.i18n.pick('Wszystko', 'All') },
      ];
    }
    if (g === 'quarter') {
      return [
        { value: 4, label: this.i18n.pick('4 kw.', '4Q') },
        { value: 8, label: this.i18n.pick('8 kw.', '8Q') },
        { value: 'all', label: this.i18n.pick('Wszystko', 'All') },
      ];
    }
    if (g === 'season') {
      return [
        { value: 5, label: this.i18n.pick('5 sez.', '5 seas.') },
        { value: 10, label: this.i18n.pick('10 sez.', '10 seas.') },
        { value: 'all', label: this.i18n.pick('Wszystko', 'All') },
      ];
    }
    return [];
  });

  chipPlayers = computed<{ playerId: string; alias: string; color: string; selected: boolean }[]>(() => {
    const tl = this.timeline();
    if (!tl) return [];
    const linesById = new Set(tl.lines.map((l) => l.playerId));
    const selected = this.selectedPlayerIds();
    const colorMap = this.playerColorMap();

    return this.visibleRows()
      .filter((r) => linesById.has(r.playerId))
      .sort((a, b) => b.currentElo - a.currentElo || b.matchesPlayed - a.matchesPlayed)
      .map((r, idx) => ({
        playerId: r.playerId,
        alias: r.alias,
        color: colorMap.get(r.playerId) ?? ELO_CHART_PALETTE[idx % ELO_CHART_PALETTE.length],
        selected: selected.has(r.playerId),
      }));
  });

  selectedCount = computed(() => this.chipPlayers().filter((p) => p.selected).length);

  constructor() {
    if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
      this.themeObserver = new MutationObserver(() => {
        this.darkModeTick.update((v) => v + 1);
      });
      this.themeObserver.observe(document.body, {
        attributes: true,
        attributeFilter: ['class'],
      });
    }

    effect((onCleanup) => {
      const leagueId = this.leagueId();
      const comp = this.competitionType();
      const fmt = this.matchFormat();
      if (!leagueId) return;

      if (this.lastLeagueId && this.lastLeagueId !== leagueId) {
        this.cache.clear();
      }
      this.lastLeagueId = leagueId;

      const cacheKey = `${leagueId}|${comp}|${fmt}`;
      const cached = this.cache.get(cacheKey);
      if (cached) {
        this.timeline.set(cached);
        this.isLoading.set(false);
        this.loadError.set(false);
        this.ensureValidGranularity(cached);
        return;
      }

      this.isLoading.set(true);
      this.loadError.set(false);

      const sub = this.statsService.getEloTimeline(leagueId, comp, fmt).subscribe({
        next: (resp) => {
          this.cache.set(cacheKey, resp);
          this.timeline.set(resp);
          this.isLoading.set(false);
          this.ensureValidGranularity(resp);
        },
        error: () => {
          this.timeline.set(null);
          this.isLoading.set(false);
          this.loadError.set(true);
        },
      });

      onCleanup(() => sub.unsubscribe());
    });

    effect(() => {
      this.timeline();
      this.visibleRows();
      this.selectedPlayerIds();
      this.playerColorMap();
      this.granularity();
      this.chartMode();
      this.rangeLimit();
      this.isExpanded();
      this.darkModeTick();
      this.i18n.pick('pl', 'en');

      this.renderChart();
    });
  }

  ngOnDestroy(): void {
    this.themeObserver?.disconnect();
    this.destroyChart();
  }

  retryLoad(): void {
    const leagueId = this.leagueId();
    const comp = this.competitionType();
    const fmt = this.matchFormat();
    if (!leagueId) return;
    const cacheKey = `${leagueId}|${comp}|${fmt}`;
    this.cache.delete(cacheKey);
    this.isLoading.set(true);
    this.loadError.set(false);

    this.statsService.getEloTimeline(leagueId, comp, fmt).subscribe({
      next: (resp) => {
        this.cache.set(cacheKey, resp);
        this.timeline.set(resp);
        this.isLoading.set(false);
        this.ensureValidGranularity(resp);
      },
      error: () => {
        this.isLoading.set(false);
        this.loadError.set(true);
      },
    });
  }

  setGranularity(g: EloGranularity): void {
    if (this.granularity() === g) return;
    this.granularity.set(g);
    if (g === 'match') {
      this.rangeLimit.set(30);
    } else if (g === 'day') {
      this.rangeLimit.set(20);
    } else {
      this.rangeLimit.set('all');
    }
  }

  setChartMode(mode: EloChartMode): void {
    if (this.chartMode() === mode) return;
    this.chartMode.set(mode);
  }

  setRangeLimit(limit: number | 'all'): void {
    this.rangeLimit.set(limit);
  }

  toggleExpanded(): void {
    this.isExpanded.update((v) => !v);
  }

  private ensureValidGranularity(resp: EloTimelineResponse): void {
    if (this.granularity() === 'season' && (!resp.seasons || resp.seasons.length === 0)) {
      this.granularity.set('month');
      this.rangeLimit.set('all');
    }
  }

  private destroyChart(): void {
    if (this.chart) {
      this.chart.destroy();
      this.chart = null;
    }
  }

  private renderChart(): void {
    const tl = this.timeline();
    if (!this.isExpanded() || !this.canvasRef || !tl || tl.lines.length === 0) {
      this.destroyChart();
      return;
    }

    const selectedIds = this.selectedPlayerIds();
    const visibleIds = new Set(this.visibleRows().map((r) => r.playerId));
    const activeLines = tl.lines.filter(
      (l) => visibleIds.has(l.playerId) && selectedIds.has(l.playerId),
    );

    if (activeLines.length === 0) {
      this.destroyChart();
      return;
    }

    const granularity = this.granularity();
    const locale = this.i18n.pick('pl-PL', 'en-US');
    const allBuckets = this.buildBuckets(tl, granularity, locale);
    if (allBuckets.length === 0) {
      this.destroyChart();
      return;
    }

    const limit = this.rangeLimit();
    const sliceStartIdx =
      limit === 'all' || granularity === 'year' || allBuckets.length <= limit
        ? 0
        : allBuckets.length - limit;
    const visibleBuckets = allBuckets.slice(sliceStartIdx);

    const activeDotRadius =
      visibleBuckets.length > 80 ? 1.5 : visibleBuckets.length > 40 ? 2.5 : 3.5;
    const debutDotRadius =
      visibleBuckets.length > 80 ? 3.5 : visibleBuckets.length > 40 ? 4 : 5;
    const hoverDotRadius = visibleBuckets.length > 80 ? 5 : 6;

    const colorMap = this.playerColorMap();
    const isDeltaMode = this.chartMode() === 'delta';
    const isDark = this.isDarkTheme();

    const datasets: TimelineChartDataset[] = activeLines.map((line, fallbackIdx) => {
      const fullCells = this.computePlayerCells(line, allBuckets, granularity);
      const visibleCells = fullCells.slice(sliceStartIdx);

      let deltaBaseline: number | null = null;
      const firstVisibleActive = visibleCells.find((c) => c.elo !== null);
      if (firstVisibleActive) {
        deltaBaseline = firstVisibleActive.prevElo;
      }

      const dataPoints = visibleCells.map((cell) => {
        if (cell.elo === null) return null;
        if (isDeltaMode) {
          return Math.round((cell.elo - (deltaBaseline ?? 1000)) * 10) / 10;
        }
        return Math.round(cell.elo * 10) / 10;
      });

      const pointRadii = visibleCells.map((cell) => {
        if (cell.elo === null) return 0;
        if (cell.isDebut) return debutDotRadius;
        return cell.matches > 0 ? activeDotRadius : 0;
      });

      const color =
        colorMap.get(line.playerId) ??
        ELO_CHART_PALETTE[fallbackIdx % ELO_CHART_PALETTE.length];

      return {
        label: line.alias,
        playerId: line.playerId,
        data: dataPoints,
        borderColor: color,
        backgroundColor: color + '22',
        borderWidth: 2.2,
        tension: granularity === 'match' ? 0.08 : 0.16,
        spanGaps: false,
        pointRadius: pointRadii,
        pointHoverRadius: hoverDotRadius,
        pointBackgroundColor: color,
        pointBorderColor: isDark ? '#0f172a' : '#ffffff',
        pointBorderWidth: visibleBuckets.length > 80 ? 1 : 1.5,
        originalColor: color,
        meta: visibleCells,
        isDeltaMode,
        granularity,
      };
    });

    const tickColor = isDark ? '#cbd5e1' : '#475569';
    const gridColor = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)';
    const zeroGridColor = isDark ? 'rgba(226, 232, 240, 0.45)' : 'rgba(30, 41, 59, 0.35)';

    const yAxisTitle = isDeltaMode
      ? this.i18n.pick('Zmiana ELO od startu zakresu', 'ELO change from range start')
      : granularity === 'match'
        ? this.i18n.pick('Poziom ELO (po meczu)', 'ELO rating (after match)')
        : granularity === 'day'
          ? this.i18n.pick('Poziom ELO (koniec kolejki)', 'ELO rating (end of matchweek)')
          : this.i18n.pick('Poziom ELO (koniec okresu)', 'ELO rating (end of period)');

    this.destroyChart();
    const ctx = this.canvasRef.nativeElement.getContext('2d');
    if (!ctx) return;

    let hoveredDatasetIndex: number | null = null;

    const config: ChartConfiguration<'line', (number | null)[], string> = {
      type: 'line',
      data: {
        labels: visibleBuckets.map((b) => b.label),
        datasets,
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 220 },
        interaction: { mode: 'index', intersect: false },
        onHover: (event, _elements, chart) => {
          if (!event.native) return;
          const exact = chart.getElementsAtEventForMode(
            event.native,
            'nearest',
            { intersect: true },
            false,
          );
          const nextIdx = exact.length > 0 ? exact[0].datasetIndex : null;
          if (hoveredDatasetIndex !== nextIdx) {
            hoveredDatasetIndex = nextIdx;
            chart.data.datasets.forEach((ds, idx) => {
              const typed = ds as TimelineChartDataset;
              if (hoveredDatasetIndex === null) {
                typed.borderWidth = 2.2;
                typed.borderColor = typed.originalColor;
              } else if (idx === hoveredDatasetIndex) {
                typed.borderWidth = 3.8;
                typed.borderColor = typed.originalColor;
              } else {
                typed.borderWidth = 1.2;
                typed.borderColor = typed.originalColor + '33';
              }
            });
            chart.update('none');
          }
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: isDark ? 'rgba(15, 23, 42, 0.94)' : 'rgba(255, 255, 255, 0.96)',
            titleColor: isDark ? '#f8fafc' : '#0f172a',
            bodyColor: isDark ? '#e2e8f0' : '#1e293b',
            borderColor: isDark ? 'rgba(148, 163, 184, 0.35)' : 'rgba(15, 23, 42, 0.14)',
            borderWidth: 1,
            padding: 10,
            filter: (item) =>
              item.raw !== null &&
              (hoveredDatasetIndex === null || item.datasetIndex === hoveredDatasetIndex),
            itemSort: (a, b) => Number(b.raw ?? -Infinity) - Number(a.raw ?? -Infinity),
            callbacks: {
              title: (items) => {
                const idx = items[0]?.dataIndex ?? 0;
                return visibleBuckets[idx]?.fullTitle ?? '';
              },
              label: (item) => {
                const ds = item.dataset as TimelineChartDataset;
                const cell = ds.meta[item.dataIndex];
                if (!cell || cell.elo === null) return '';

                const eloRounded = Math.round(cell.elo);
                const periodDelta = Math.round(cell.delta);
                const periodDeltaStr = `${periodDelta > 0 ? '+' : ''}${periodDelta}`;
                const noMatchLabel =
                  ds.granularity === 'match'
                    ? this.i18n.pick('nie grał', 'did not play')
                    : this.i18n.pick('brak meczów', 'no matches');

                const detailParts: string[] = [];
                if (cell.isDebut) detailParts.push(this.i18n.pick('debiut', 'debut'));
                if (cell.matches > 0) {
                  detailParts.push(periodDeltaStr);
                  if (ds.granularity !== 'match' || cell.matches > 1) {
                    detailParts.push(`${cell.matches} ${this.i18n.pick('m.', 'mat.')}`);
                  }
                } else {
                  detailParts.push(noMatchLabel);
                }

                if (ds.isDeltaMode) {
                  const cum = Math.round(Number(item.raw ?? 0));
                  const cumStr = `${cum > 0 ? '+' : ''}${cum}`;
                  return ` ${ds.label}: ${cumStr} (${detailParts.join(', ')} • ELO ${eloRounded})`;
                }

                return ` ${ds.label}: ${eloRounded} (${detailParts.join(', ')})`;
              },
            },
          },
        },
        scales: {
          y: {
            ticks: {
              color: tickColor,
              font: { weight: 'bold', size: 11 },
              callback: (value) => {
                const n = Number(value);
                if (isDeltaMode && n > 0) return `+${n}`;
                return `${n}`;
              },
            },
            grid: {
              color: (ctx) =>
                isDeltaMode && ctx.tick?.value === 0 ? zeroGridColor : gridColor,
              lineWidth: (ctx) => (isDeltaMode && ctx.tick?.value === 0 ? 1.8 : 1),
            },
            title: {
              display: true,
              color: tickColor,
              text: yAxisTitle,
              font: { weight: 'bold', size: 11 },
            },
          },
          x: {
            ticks: {
              color: tickColor,
              font: { size: 11 },
              autoSkip: true,
              maxTicksLimit: 14,
              maxRotation: 35,
            },
            grid: { display: false },
          },
        },
      },
    };

    this.chart = new Chart(ctx, config);
  }

  private computePlayerCells(
    line: EloTimelineLine,
    buckets: TimelineBucket[],
    granularity: EloGranularity,
  ): PlayerBucketCell[] {
    const ptsByKey = new Map<string, EloTimelinePoint[]>();
    for (const pt of line.points) {
      const key = this.getBucketKey(pt, granularity);
      if (!key) continue;
      const list = ptsByKey.get(key) ?? [];
      list.push(pt);
      ptsByKey.set(key, list);
    }

    const cells: PlayerBucketCell[] = [];
    let hasDebuted = false;
    let lastElo = 1000;

    for (const bucket of buckets) {
      const pts = ptsByKey.get(bucket.key) ?? [];
      if (pts.length === 0) {
        if (!hasDebuted) {
          cells.push({
            elo: null,
            delta: 0,
            matches: 0,
            isDebut: false,
            prevElo: 1000,
          });
        } else {
          cells.push({
            elo: lastElo,
            delta: 0,
            matches: 0,
            isDebut: false,
            prevElo: lastElo,
          });
        }
        continue;
      }

      const endElo = Number(pts[pts.length - 1].elo);
      const isDebut = !hasDebuted;
      const prevElo = isDebut ? Number(pts[0].eloBefore ?? 1000) : lastElo;

      cells.push({
        elo: endElo,
        delta: endElo - prevElo,
        matches: pts.length,
        isDebut,
        prevElo,
      });

      hasDebuted = true;
      lastElo = endElo;
    }

    return cells;
  }

  private buildBuckets(
    tl: EloTimelineResponse,
    granularity: EloGranularity,
    locale: string,
  ): TimelineBucket[] {
    if (granularity === 'season') {
      return (tl.seasons ?? []).map((s) => {
        const isCup = s.competitionType === 'CUP';
        const prefix = this.competitionType() === 'ALL' && isCup ? '🏆 ' : '';
        const rawLabel = `${prefix}${s.name}`;
        const shortLabel =
          rawLabel.length > 16 ? `${rawLabel.slice(0, 15).trimEnd()}…` : rawLabel;
        const typeSuffix = isCup
          ? this.i18n.pick(' (Puchar)', ' (Cup)')
          : this.i18n.pick(' (Sezon)', ' (Season)');
        return {
          key: s.seasonId,
          label: shortLabel,
          fullTitle: `${s.name}${this.competitionType() === 'ALL' ? typeSuffix : ''}`,
        };
      });
    }

    if (granularity === 'day' || granularity === 'match') {
      const bucketMeta = new Map<string, { timestamp: number; date: Date }>();

      for (const line of tl.lines) {
        for (const pt of line.points) {
          const d = this.parseDate(pt.date);
          if (!d) continue;
          const key = this.getBucketKey(pt, granularity);
          if (!key) continue;

          const ts = d.getTime();
          const existing = bucketMeta.get(key);
          if (!existing || ts < existing.timestamp) {
            bucketMeta.set(key, { timestamp: ts, date: d });
          }
        }
      }

      const sortedEntries = Array.from(bucketMeta.entries()).sort(
        (a, b) => a[1].timestamp - b[1].timestamp || a[0].localeCompare(b[0]),
      );

      if (granularity === 'day') {
        return sortedEntries.map(([key, info]) => {
          const short = info.date.toLocaleDateString(locale, {
            day: 'numeric',
            month: 'short',
            year: '2-digit',
          });
          const full = info.date.toLocaleDateString(locale, {
            weekday: 'short',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          });
          return {
            key,
            label: short,
            fullTitle: `${this.i18n.t('season.matchweek')} • ${full}`,
          };
        });
      }

      const matchPrefix = this.i18n.pick('Mecz', 'Match');
      return sortedEntries.map(([key, info], idx) => {
        const shortDate = info.date.toLocaleDateString(locale, {
          day: 'numeric',
          month: 'short',
        });
        const shortTime = info.date.toLocaleTimeString(locale, {
          hour: '2-digit',
          minute: '2-digit',
        });
        const fullDate = info.date.toLocaleDateString(locale, {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        });
        return {
          key,
          label: `${shortDate} ${shortTime}`,
          fullTitle: `${matchPrefix} #${idx + 1} • ${fullDate}, ${shortTime}`,
        };
      });
    }

    const keysSet = new Set<string>();
    let minDate: Date | null = null;
    let maxDate: Date | null = null;

    for (const line of tl.lines) {
      for (const pt of line.points) {
        const d = this.parseDate(pt.date);
        if (!d) continue;
        const k = this.getBucketKey(pt, granularity);
        if (k) keysSet.add(k);
        if (!minDate || d < minDate) minDate = d;
        if (!maxDate || d > maxDate) maxDate = d;
      }
    }

    if (!minDate || !maxDate) return [];

    if (granularity === 'month') {
      const startTotal = minDate.getFullYear() * 12 + minDate.getMonth();
      const endTotal = maxDate.getFullYear() * 12 + maxDate.getMonth();
      const keys =
        endTotal - startTotal <= 120
          ? Array.from({ length: endTotal - startTotal + 1 }, (_, i) => {
            const t = startTotal + i;
            const y = Math.floor(t / 12);
            const m = (t % 12) + 1;
            return `${y}-${String(m).padStart(2, '0')}`;
          })
          : Array.from(keysSet).sort();

      return keys.map((key) => {
        const [y, m] = key.split('-').map(Number);
        const dt = new Date(y, m - 1, 1);
        const short = dt.toLocaleDateString(locale, { month: 'short', year: 'numeric' });
        const full = dt.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
        return {
          key,
          label: short,
          fullTitle: full.charAt(0).toUpperCase() + full.slice(1),
        };
      });
    }

    if (granularity === 'quarter') {
      const startQ = minDate.getFullYear() * 4 + Math.floor(minDate.getMonth() / 3);
      const endQ = maxDate.getFullYear() * 4 + Math.floor(maxDate.getMonth() / 3);
      const keys =
        endQ - startQ <= 80
          ? Array.from({ length: endQ - startQ + 1 }, (_, i) => {
            const t = startQ + i;
            const y = Math.floor(t / 4);
            const q = (t % 4) + 1;
            return `${y}-Q${q}`;
          })
          : Array.from(keysSet).sort();

      return keys.map((key) => {
        const [y, qPart] = key.split('-');
        const label = `${qPart} ${y}`;
        return { key, label, fullTitle: label };
      });
    }

    const startY = minDate.getFullYear();
    const endY = maxDate.getFullYear();
    const years =
      endY - startY <= 50
        ? Array.from({ length: endY - startY + 1 }, (_, i) => String(startY + i))
        : Array.from(keysSet).sort();

    return years.map((y) => ({ key: y, label: y, fullTitle: y }));
  }

  private getBucketKey(pt: EloTimelinePoint, granularity: EloGranularity): string | null {
    if (granularity === 'season') {
      return pt.seasonId ?? null;
    }
    if (granularity === 'match') {
      return pt.matchId ?? pt.date ?? null;
    }
    const d = this.parseDate(pt.date);
    if (!d) return null;
    const y = d.getFullYear();
    if (granularity === 'year') return String(y);
    if (granularity === 'quarter') return `${y}-Q${Math.floor(d.getMonth() / 3) + 1}`;
    if (granularity === 'day') {
      return `${y}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    return `${y}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  private parseDate(raw: string | undefined | null): Date | null {
    if (!raw) return null;
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  private isDarkTheme(): boolean {
    return typeof document !== 'undefined' && document.body.classList.contains('theme-dark');
  }
}
