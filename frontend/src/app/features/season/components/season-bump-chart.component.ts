import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Chart, ChartConfiguration } from 'chart.js';
import { ensureLineChartRegistered } from '../../../shared/utils/chart-setup';
import { I18nService } from '../../../core/services/i18n.service';
import { SpodaIconComponent } from '../../../shared/components/spoda-icon/spoda-icon.component';

ensureLineChartRegistered();

@Component({
  selector: 'app-season-bump-chart',
  standalone: true,
  imports: [CommonModule, FormsModule, SpodaIconComponent],
  template: `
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
  `,
  styles: [
    `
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
    `,
  ],
})
export class SeasonBumpChartComponent implements OnDestroy {
  public readonly i18n = inject(I18nService);
  private readonly cdr = inject(ChangeDetectorRef);

  tableData = input<any[]>([]);
  matches = input<any[]>([]);
  sortKey = input<string>('winRatio');
  sortedTable = input<any[]>([]);

  isChartFullScreen = signal<boolean>(false);
  showRotateHint = signal<boolean>(false);
  bumpChartInterval = signal<'match' | 'matchweek'>('match');

  @ViewChild('fullChartOverlay') private fullChartOverlay?: ElementRef<HTMLElement>;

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

  constructor() {
    effect(() => {
      const rows = this.tableData();
      this.matches();
      this.sortKey();
      this.sortedTable();
      if (rows.length > 0) {
        const animate = !this.hasDrawnInitialChart;
        setTimeout(() => this.updateBumpChart(animate), 0);
      }
    });
  }

  @HostListener('document:keydown.escape')
  onEscapeKey() {
    if (this.isChartFullScreen()) {
      this.toggleFullScreenChart();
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
    if (this.bumpChart) {
      this.bumpChart.destroy();
      this.bumpChart = null;
    }
  }

  toggleFullScreenChart() {
    const next = !this.isChartFullScreen();
    this.isChartFullScreen.set(next);
    if (next) {
      this.showRotateHint.set(false);
      this.cdr.detectChanges();
      if (this.isPortraitTouchDevice()) {
        this.showRotateHint.set(true);
      }
    } else {
      this.showRotateHint.set(false);
      setTimeout(() => this.updateBumpChart(false), 0);
    }
  }

  private isPortraitTouchDevice(): boolean {
    if (typeof window === 'undefined') return false;
    const isTouch = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    return isTouch && window.innerHeight > window.innerWidth;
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
