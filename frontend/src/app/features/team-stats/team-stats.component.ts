import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Input,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  ViewChild,
  ViewEncapsulation,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import * as L from 'leaflet';
import {
  TeamStatEntry,
  TeamStatsResponse,
  TeamStatsService,
} from '../../core/services/team-stats.service';
import { CommonService } from '../../core/services/common.service';
import { I18nService } from '../../core/services/i18n.service';
import { SpodaLoaderComponent } from '../../shared/components/spoda-loader/spoda-loader.component';
import { TeamCrestComponent } from '../../shared/components/team-crest/team-crest.component';
import {
  SpodaIconComponent,
  SpodaIconName,
  SpodaIconTone,
} from '../../shared/components/spoda-icon/spoda-icon.component';
import { buildTeamShieldSvgHtml } from '../../shared/components/team-shield/team-shield-svg.util';

export type TeamLeaderboardKey =
  | 'highestWinRatio'
  | 'lowestWinRatio'
  | 'highestAvgScored'
  | 'lowestAvgConceded'
  | 'highestAvgConceded'
  | 'mostDraws'
  | 'mostPlayed';

export interface TeamLeaderboardCard {
  key: TeamLeaderboardKey;
  icon: SpodaIconName;
  tone: SpodaIconTone;
  title: string;
  subtitle: string;
  featured: boolean;
  highlightTopThree: boolean;
  valueVariant: 'win' | 'lose' | 'default';
  visibleEntries: TeamStatEntry[];
  totalCount: number;
  expanded: boolean;
  hasMore: boolean;
  hiddenCount: number;
}

const DEFAULT_VISIBLE_ROWS = 10;
const MIN_QUALIFIED_MATCHES = 5;

@Component({
  selector: 'app-team-stats',
  standalone: true,
  imports: [SpodaLoaderComponent, TeamCrestComponent, SpodaIconComponent],
  templateUrl: './team-stats.component.html',
  styleUrls: ['../../../../node_modules/leaflet/dist/leaflet.css', './team-stats.component.scss'],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TeamStatsComponent implements OnChanges, OnDestroy {
  @Input() leagueId?: string | null;
  @Input() seasonId?: string | null;
  @Input() seasonCode?: string | null;
  @Input() refreshTrigger = 0;

  @ViewChild('mapContainer', { static: false }) mapContainer?: ElementRef<HTMLElement>;

  private readonly destroyRef = inject(DestroyRef);
  private readonly teamStatsService = inject(TeamStatsService);
  private readonly router = inject(Router);
  public readonly commonService = inject(CommonService);
  public readonly i18n = inject(I18nService);

  get isReadOnlyMode(): boolean {
    return this.router.url.includes('/live/');
  }

  readonly isLoading = signal(false);
  readonly statsData = signal<TeamStatsResponse | null>(null);
  private readonly expandedBoards = signal<Partial<Record<TeamLeaderboardKey, boolean>>>({});

  readonly minMatchesThreshold = computed<number>(() => {
    const mostPlayed = this.statsData()?.leaderboards?.mostPlayed ?? [];
    const maxMatches = mostPlayed.reduce((max, item) => Math.max(max, item.matches), 0);
    return maxMatches < MIN_QUALIFIED_MATCHES ? 0 : MIN_QUALIFIED_MATCHES;
  });

  readonly leaderboardCards = computed<TeamLeaderboardCard[]>(() => {
    const lb = this.statsData()?.leaderboards;
    if (!lb) return [];

    const expandedMap = this.expandedBoards();
    const specs: Array<{
      key: TeamLeaderboardKey;
      icon: SpodaIconName;
      tone: SpodaIconTone;
      title: string;
      subtitle: string;
      featured?: boolean;
      highlightTopThree?: boolean;
      valueVariant?: 'win' | 'lose' | 'default';
      entries: TeamStatEntry[];
    }> = [
      {
        key: 'highestWinRatio',
        icon: 'trophy',
        tone: 'gold',
        title: this.i18n.pick('KS Wygrywy', 'Win Leaders'),
        subtitle: this.i18n.pick('Najwyższy % wygranych', 'Highest win %'),
        highlightTopThree: true,
        valueVariant: 'win',
        entries: lb.highestWinRatio ?? [],
      },
      {
        key: 'lowestWinRatio',
        icon: 'alert',
        tone: 'red',
        title: this.i18n.pick('KS Przegrywy', 'Strugglers'),
        subtitle: this.i18n.pick('Najniższy % wygranych', 'Lowest win %'),
        highlightTopThree: true,
        valueVariant: 'lose',
        entries: lb.lowestWinRatio ?? [],
      },
      {
        key: 'highestAvgScored',
        icon: 'football',
        tone: 'green',
        title: this.i18n.pick('Do przodka', 'Goal Machines'),
        subtitle: this.i18n.pick('Średnia goli strzelonych', 'Avg goals scored'),
        entries: lb.highestAvgScored ?? [],
      },
      {
        key: 'lowestAvgConceded',
        icon: 'shield',
        tone: 'teal',
        title: this.i18n.pick('Mur obronny', 'Iron Defense'),
        subtitle: this.i18n.pick('Najmniej traconych goli (śr.)', 'Lowest avg goals conceded'),
        entries: lb.lowestAvgConceded ?? [],
      },
      {
        key: 'highestAvgConceded',
        icon: 'flame',
        tone: 'orange',
        title: this.i18n.pick('Top ręczniki', 'Leaky Defense'),
        subtitle: this.i18n.pick('Najwięcej traconych goli (śr.)', 'Highest avg goals conceded'),
        entries: lb.highestAvgConceded ?? [],
      },
      {
        key: 'mostDraws',
        icon: 'handshake',
        tone: 'blue',
        title: this.i18n.pick('Gramy na remis', 'Draw Specialists'),
        subtitle: this.i18n.pick('Najwięcej remisów (% meczów)', 'Most draws (% of matches)'),
        entries: lb.mostDraws ?? [],
      },
      {
        key: 'mostPlayed',
        icon: 'star',
        tone: 'gold',
        title: this.i18n.pick('Ulubione kluby', 'Most Picked'),
        subtitle: this.i18n.pick('Najczęściej wybierane drużyny', 'Most frequently picked teams'),
        featured: true,
        entries: lb.mostPlayed ?? [],
      },
    ];

    return specs.map((spec) => {
      const expanded = Boolean(expandedMap[spec.key]);
      const limit = spec.featured ? 12 : DEFAULT_VISIBLE_ROWS;
      const totalCount = spec.entries.length;
      const visibleEntries = expanded ? spec.entries : spec.entries.slice(0, limit);
      return {
        key: spec.key,
        icon: spec.icon,
        tone: spec.tone,
        title: spec.title,
        subtitle: spec.subtitle,
        featured: Boolean(spec.featured),
        highlightTopThree: Boolean(spec.highlightTopThree),
        valueVariant: spec.valueVariant ?? 'default',
        visibleEntries,
        totalCount,
        expanded,
        hasMore: totalCount > limit,
        hiddenCount: Math.max(0, totalCount - limit),
      };
    });
  });

  private map: L.Map | null = null;
  private tileLayer: L.TileLayer | null = null;
  private markersLayer: L.LayerGroup | null = null;
  private lastMarkersSignature = '';

  private mapInitTimer: ReturnType<typeof setTimeout> | null = null;
  private mapResizeTimer: ReturnType<typeof setTimeout> | null = null;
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

    effect(() => {
      const stats = this.statsData();
      this.commonService.useTeamShield();
      this.i18n.lang();

      if (this.mapInitTimer) clearTimeout(this.mapInitTimer);
      if (stats?.mapPoints?.length) {
        this.mapInitTimer = setTimeout(() => this.syncMap(), 0);
      } else {
        this.destroyMap();
      }
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    const contextChanged = Boolean(
      changes['leagueId'] || changes['seasonId'] || changes['seasonCode'],
    );
    if (contextChanged) {
      this.expandedBoards.set({});
      this.lastMarkersSignature = '';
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

  ngOnDestroy(): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    if (this.mapInitTimer) clearTimeout(this.mapInitTimer);
    if (this.mapResizeTimer) clearTimeout(this.mapResizeTimer);
    document.removeEventListener('visibilitychange', this.visibilityHandler);
    this.destroyMap();
  }

  loadStats(): void {
    if (!this.leagueId) return;
    if (this.isReadOnlyMode && !this.seasonCode) return;
    if (!this.statsData()) {
      this.isLoading.set(true);
    }

    this.teamStatsService
      .getStats(this.leagueId, this.seasonId || '', this.isReadOnlyMode, this.seasonCode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.statsData.set(data);
          this.isLoading.set(false);
        },
        error: () => this.isLoading.set(false),
      });
  }

  toggleBoardExpanded(key: TeamLeaderboardKey): void {
    this.expandedBoards.update((current) => ({
      ...current,
      [key]: !current[key],
    }));
  }

  formatCardValue(key: TeamLeaderboardKey, entry: TeamStatEntry): string {
    switch (key) {
      case 'highestWinRatio':
      case 'lowestWinRatio':
        return `${Math.round((entry.winRatio ?? 0) * 100)}%`;
      case 'highestAvgScored':
        return (entry.avgScored ?? 0).toFixed(1);
      case 'lowestAvgConceded':
      case 'highestAvgConceded':
        return (entry.avgConceded ?? 0).toFixed(1);
      case 'mostDraws': {
        const pct = entry.matches > 0 ? Math.round((entry.draws / entry.matches) * 100) : 0;
        return `${entry.draws} (${pct}%)`;
      }
      case 'mostPlayed':
        return `${entry.matches}`;
    }
  }

  getTeamCrest(assetId: number, logoUrl?: string | null): string {
    return this.commonService.getTeamCrestUrl(assetId, logoUrl);
  }

  private destroyMap(): void {
    if (this.map) {
      this.map.off();
      this.map.remove();
      this.map = null;
    }
    this.tileLayer = null;
    this.markersLayer = null;
    this.lastMarkersSignature = '';
  }

  private syncMapTileLayer(): void {
    if (!this.map || this.tileLayer) return;

    this.tileLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(this.map);
  }

  private escapeHtml(value: unknown): string {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private syncMap(): void {
    const mapElement = this.mapContainer?.nativeElement;
    const stats = this.statsData();
    if (!mapElement || !stats?.mapPoints?.length) {
      this.destroyMap();
      return;
    }

    const isNewInstance = !this.map || this.map.getContainer() !== mapElement;
    if (isNewInstance) {
      this.destroyMap();
      this.map = L.map(mapElement, {
        zoomControl: true,
        attributionControl: true,
      }).setView([52.0693, 19.4803], 5);
      this.markersLayer = L.layerGroup().addTo(this.map);
    }

    this.syncMapTileLayer();

    const useShieldPref = this.commonService.useTeamShield();
    const lang = this.i18n.lang();
    const statsByTeamId = new Map<string, TeamStatEntry>(
      (stats.leaderboards?.mostPlayed ?? []).map((t) => [t.teamId, t]),
    );

    const signature = [
      lang,
      useShieldPref ? '1' : '0',
      stats.mapPoints
        .map((p) => {
          const st = statsByTeamId.get(p.teamId);
          return `${p.teamId}:${p.lat}:${p.lng}:${st?.matches ?? 0}:${st?.wins ?? 0}:${st?.draws ?? 0}`;
        })
        .join('|'),
    ].join('#');

    if (!isNewInstance && signature === this.lastMarkersSignature) {
      return;
    }
    this.lastMarkersSignature = signature;

    this.markersLayer?.clearLayers();
    const markers: L.Marker[] = [];

    const matchesLbl = this.escapeHtml(this.i18n.pick('Mecze:', 'Matches:'));
    const wrpLbl = this.escapeHtml(this.i18n.pick('W/R/P:', 'W/D/L:'));
    const goalsLbl = this.escapeHtml(this.i18n.pick('Bramki (śr.):', 'Goals (avg):'));

    for (const point of stats.mapPoints) {
      if (point.lat == null || point.lng == null) continue;
      const lat = Number(point.lat);
      const lng = Number(point.lng);
      if (Number.isNaN(lat) || Number.isNaN(lng)) continue;

      const teamStats = statsByTeamId.get(point.teamId);
      const matches = teamStats?.matches ?? 0;
      const wRatio = teamStats && matches > 0 ? Math.round((teamStats.wins / matches) * 100) : 0;
      const dRatio = teamStats && matches > 0 ? Math.round((teamStats.draws / matches) * 100) : 0;
      const lRatio = teamStats && matches > 0 ? Math.round((teamStats.losses / matches) * 100) : 0;
      const scored = teamStats ? teamStats.avgScored.toFixed(1) : '0.0';
      const conceded = teamStats ? teamStats.avgConceded.toFixed(1) : '0.0';

      const safeAlias = this.escapeHtml(point.alias);
      const initials = this.escapeHtml((point.alias || '?').trim().slice(0, 2).toUpperCase());
      const fallbackGraphic = point.shield
        ? buildTeamShieldSvgHtml(point.shield, point.alias, 22, `map-${point.teamId}`)
        : `<span class="map-club-initials">${initials}</span>`;

      const useShield = useShieldPref && Boolean(point.shield);
      const crestUrl = this.getTeamCrest(point.assetId, point.logoUrl);
      const markerGraphicHtml =
        useShield || !crestUrl
          ? fallbackGraphic
          : `<img class="map-club-img" src="${this.escapeHtml(crestUrl)}" alt="" loading="lazy" decoding="async"><span class="map-club-fallback" style="display:none;">${fallbackGraphic}</span>`;

      const customIcon = L.divIcon({
        className: 'custom-leaflet-marker',
        html: `<div class="map-club-pin">${markerGraphicHtml}</div>`,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
        popupAnchor: [0, -17],
      });

      const marker = L.marker([lat, lng], {
        icon: customIcon,
        zIndexOffset: matches,
      }).bindTooltip(
        `
          <div class="map-tooltip-card">
            <div class="map-tooltip-title">${safeAlias}</div>
            <div class="map-tooltip-row"><span>${matchesLbl}</span><b>${matches}</b></div>
            <div class="map-tooltip-row">
              <span>${wrpLbl}</span>
              <b>
                <span class="t-win">${wRatio}%</span> /
                <span class="t-draw">${dRatio}%</span> /
                <span class="t-loss">${lRatio}%</span>
              </b>
            </div>
            <div class="map-tooltip-row">
              <span>${goalsLbl}</span>
              <b><span class="t-gf">${scored}</span> : <span class="t-ga">${conceded}</span></b>
            </div>
          </div>
        `,
        { direction: 'top', offset: [0, -18], className: 'custom-map-tooltip' },
      );

      if (!useShield && crestUrl) {
        marker.on('add', () => {
          const el = marker.getElement();
          const img = el?.querySelector<HTMLImageElement>('img.map-club-img');
          const fallback = el?.querySelector<HTMLElement>('.map-club-fallback');
          if (img && fallback) {
            img.addEventListener(
              'error',
              () => {
                img.style.display = 'none';
                fallback.style.display = 'flex';
              },
              { once: true },
            );
          }
        });
      }

      markers.push(marker);
      marker.addTo(this.markersLayer!);
    }

    if (markers.length > 0 && isNewInstance) {
      const group = L.featureGroup(markers);
      this.map!.fitBounds(group.getBounds(), { padding: [24, 24] });
    }

    if (this.mapResizeTimer) clearTimeout(this.mapResizeTimer);
    this.mapResizeTimer = setTimeout(() => this.map?.invalidateSize(), 150);
  }
}
