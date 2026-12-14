import {
  Component,
  DestroyRef,
  Input,
  OnChanges,
  SimpleChanges,
  effect,
  inject,
  signal,
  AfterViewInit,
  ViewChild,
  ElementRef,
  OnDestroy,
  ViewEncapsulation,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule, DecimalPipe } from '@angular/common';
import { TeamStatsResponse, TeamStatsService } from '../../core/services/team-stats.service';
import { CommonService } from '../../core/services/common.service';
import { SpodaLoaderComponent } from '../../shared/components/spoda-loader/spoda-loader.component';
import { TeamCrestComponent } from '../../shared/components/team-crest/team-crest.component';
import { buildTeamShieldSvgHtml } from '../../shared/components/team-shield/team-shield-svg.util';
import { I18nService } from '../../core/services/i18n.service';
import * as L from 'leaflet';
import { Router } from '@angular/router';

@Component({
  selector: 'app-team-stats',
  standalone: true,
  imports: [CommonModule, SpodaLoaderComponent, TeamCrestComponent],
  providers: [DecimalPipe],
  templateUrl: './team-stats.component.html',
  styleUrls: ['../../../../node_modules/leaflet/dist/leaflet.css', './team-stats.component.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class TeamStatsComponent implements OnChanges, AfterViewInit, OnDestroy {
  @Input() leagueId?: string | null;
  @Input() seasonId?: string | null;
  @Input() seasonCode?: string | null;
  @Input() refreshTrigger: number = 0;

  @ViewChild('mapContainer', { static: false }) mapContainer!: ElementRef;

  private destroyRef = inject(DestroyRef);
  private teamStatsService = inject(TeamStatsService);
  private router = inject(Router);
  public commonService = inject(CommonService);
  public i18n = inject(I18nService);

  get isReadOnlyMode(): boolean {
    return this.router.url.includes('/live/');
  }
  isLoading = signal(false);
  statsData = signal<TeamStatsResponse | null>(null);

  private map: L.Map | null = null;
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
      this.commonService.useTeamShield();
      if (this.statsData()) {
        setTimeout(() => this.initMap(), 0);
      }
    });
  }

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

  ngAfterViewInit() {
    // Inicjalizacja następuje w callbacku gdy załadujemy dane i zniknie loader
  }

  ngOnDestroy() {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    document.removeEventListener('visibilitychange', this.visibilityHandler);
    if (this.map) {
      this.map.off();
      this.map.remove();
      this.map = null;
    }
  }

  loadStats() {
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

  getTeamCrest(assetId: number, logoUrl?: string | null): string {
    return this.commonService.getTeamCrestUrl(assetId, logoUrl);
  }

  private escapeHtml(value: unknown): string {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private initMap(): void {
    const mapElement = this.mapContainer?.nativeElement;
    if (!mapElement) return;

    if (this.map) {
      this.map.off();
      this.map.remove();
      this.map = null;
    }

    this.map = L.map(mapElement, {
      zoomControl: true,
      attributionControl: true,
    }).setView([52.0693, 19.4803], 6);

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(this.map);

    const stats = this.statsData();

    if (stats?.mapPoints && stats.leaderboards) {
      const markers: L.Marker[] = [];

      const allAvailableStats = [
        ...stats.leaderboards.mostPlayed,
        ...stats.leaderboards.highestWinRatio,
        ...stats.leaderboards.lowestWinRatio,
        ...stats.leaderboards.highestAvgScored,
        ...stats.leaderboards.highestAvgConceded,
        ...stats.leaderboards.lowestAvgConceded,
        ...stats.leaderboards.mostDraws,
      ];

      stats.mapPoints.forEach((point) => {
        if (point.lat && point.lng) {
          const lat = typeof point.lat === 'string' ? parseFloat(point.lat) : point.lat;
          const lng = typeof point.lng === 'string' ? parseFloat(point.lng) : point.lng;

          if (!isNaN(lat) && !isNaN(lng)) {
            const teamStats = allAvailableStats.find((t) => t.teamId === point.teamId);
            const matches = teamStats ? teamStats.matches : 0;

            const wRatio =
              teamStats && matches > 0 ? Math.round((teamStats.wins / matches) * 100) : 0;
            const dRatio =
              teamStats && matches > 0 ? Math.round((teamStats.draws / matches) * 100) : 0;
            const lRatio =
              teamStats && matches > 0 ? Math.round((teamStats.losses / matches) * 100) : 0;

            const scored = teamStats ? teamStats.avgScored.toFixed(1) : '0.0';
            const conceded = teamStats ? teamStats.avgConceded.toFixed(1) : '0.0';

            const safeAlias = this.escapeHtml(point.alias);
            const useShield = this.commonService.useTeamShield() && Boolean(point.shield);
            const markerGraphicHtml = useShield
              ? buildTeamShieldSvgHtml(point.shield!, point.alias, 24, `map-${point.teamId}`)
              : `<img src="${this.escapeHtml(this.getTeamCrest(point.assetId, point.logoUrl))}" style="width: 30px; height: 30px; object-fit: contain;">`;

            const customIcon = L.divIcon({
              className: 'custom-leaflet-marker',
              html: `
                <div style="
                  background-color: var(--surface-bg, #f1f5f9);
                  width: 38px;
                  height: 38px;
                  border-radius: 50%;
                  display: flex;
                  justify-content: center;
                  align-items: center;
                  box-shadow: 0 2px 6px rgba(0,0,0,0.15);
                ">
                  ${markerGraphicHtml}
                </div>
              `,
              iconSize: [38, 38],
              iconAnchor: [19, 19],
              popupAnchor: [0, -19],
            });

            const marker = L.marker([lat, lng], { icon: customIcon }).bindTooltip(
              `
                <div style="text-align: center; min-width: 150px;">
                  <div style="font-weight: 800; font-size: 1rem; color: var(--primary-brown, #2A398D); border-bottom: 1px dashed #cbd5e1; padding-bottom: 6px; margin-bottom: 6px;">
                    ${safeAlias}
                  </div>
                  <div style="font-size: 0.85rem; color: var(--text-dark, #0f172a); line-height: 1.6; text-align: left;">
                    Mecze: <b style="float: right;">${matches}</b><br>
                    W/R/P: <b style="float: right;">
                      <span style="color: #3CAC3B;">${wRatio}%</span> /
                      <span style="color: #64748b;">${dRatio}%</span> /
                      <span style="color: #ef4444;">${lRatio}%</span>
                    </b><br>
                    Bramki (śr): <b style="float: right;"><span style="color: #0284c7;">${scored}</span> : <span style="color: #b45309;">${conceded}</span></b>
                  </div>
                </div>
              `,
              { direction: 'top', offset: [0, -20], className: 'custom-map-tooltip' },
            );

            markers.push(marker);
            marker.addTo(this.map!);
          }
        }
      });

      if (markers.length > 0) {
        const group = L.featureGroup(markers);
        this.map.fitBounds(group.getBounds(), { padding: [20, 20] });
      }
    }
  }
}
