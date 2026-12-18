import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { CommonService } from '../../../core/services/common.service';
import { getNationalTeamFlagAssetId, TeamShieldStyle } from '../../../core/models/team.model';
import { TeamShieldComponent } from '../team-shield/team-shield.component';
import { extractTeamShield } from '../team-shield/team-shield-svg.util';

@Component({
  selector: 'app-team-crest',
  standalone: true,
  imports: [TeamShieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[style.width.px]': 'size()',
    '[style.height.px]': 'size()',
  },
  template: `
    @if (shouldShowShield()) {
      @let s = resolvedShield()!;
      <app-team-shield
        [teamId]="resolvedTeamId()"
        [shape]="s.shapeType"
        [pattern]="s.patternType"
        [topElement]="s.topElement || 'NONE'"
        [centerElement]="s.centerElement || 'NONE'"
        [initial]="resolvedInitial()"
        [centerText]="s.centerText || null"
        [borderStyle]="s.borderStyle || 'DOUBLE'"
        [color1]="s.primaryColor"
        [color2]="s.secondaryColor"
        [color3]="s.tertiaryColor"
        [color4]="s.quaternaryColor"
        [color5]="s.quinaryColor"
        [topColor]="s.topElementColor"
        [centerColor]="s.centerElementColor"
        [size]="shieldRenderSize()"
      />
    } @else {
      <img
        [src]="primaryCrestUrl()"
        (error)="onImageError($event)"
        [alt]="resolvedAlt()"
        loading="lazy"
        decoding="async"
        class="crest-img"
        [class.crest-img--flag]="isFlag()"
      />
    }
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        line-height: 0;
      }

      .crest-img {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: contain;
        filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.16));
      }

      :host-context(body.theme-dark) .crest-img:not(.crest-img--flag) {
        filter: drop-shadow(0 0 1px rgba(255, 255, 255, 0.24))
          drop-shadow(0 2px 4px rgba(0, 0, 0, 0.45));
      }

      .crest-img--flag {
        width: 100%;
        height: auto;
        max-height: 100%;
        border-radius: 3px;
        filter: none;
        box-shadow:
          0 0 0 1px rgba(15, 23, 42, 0.14),
          0 1px 3px rgba(0, 0, 0, 0.16);
      }

      :host-context(body.theme-dark) .crest-img--flag {
        box-shadow:
          0 0 0 1px rgba(255, 255, 255, 0.16),
          0 2px 5px rgba(0, 0, 0, 0.42);
      }
    `,
  ],
})
export class TeamCrestComponent {
  public commonService = inject(CommonService);

  team = input<any | null | undefined>(null);
  shield = input<TeamShieldStyle | null | undefined>(null);
  assetId = input<string | number | null | undefined>(null);
  logoUrl = input<string | null | undefined>(null);
  teamName = input<string | null | undefined>(null);
  teamId = input<string | null | undefined>(null);
  size = input<number>(28);
  forceMode = input<'auto' | 'shield' | 'logo'>('auto');

  resolvedShield = computed<TeamShieldStyle | null>(() => {
    const direct = extractTeamShield(this.shield());
    if (direct) return direct;
    return extractTeamShield(this.team());
  });

  shouldShowShield = computed<boolean>(() => {
    const mode = this.forceMode();
    if (mode === 'logo') return false;
    const hasShield = Boolean(this.resolvedShield());
    if (mode === 'shield') return hasShield;
    return this.commonService.useTeamShield() && hasShield;
  });

  resolvedAssetId = computed(() => this.assetId() ?? this.team()?.assetId ?? null);

  resolvedLogoUrl = computed(() => this.logoUrl() ?? this.team()?.logoUrl ?? null);

  nationalFlagFallbackUrl = computed<string | null>(() => {
    const t = this.team();
    if (!t || (t.type !== 1 && t.type !== 3)) return null;
    const flagAssetId = getNationalTeamFlagAssetId(t);
    if (!flagAssetId) return null;
    return `/logos/light/${flagAssetId}.png`;
  });

  primaryCrestUrl = computed<string>(() => {
    const logo = this.resolvedLogoUrl();
    const asset = this.resolvedAssetId();
    if (!logo && (asset === null || asset === undefined || String(asset).trim() === '')) {
      const flagFallback = this.nationalFlagFallbackUrl();
      if (flagFallback) return flagFallback;
    }
    return this.commonService.getTeamCrestUrl(asset, logo);
  });

  isFlag = computed<boolean>(() => {
    const t = this.team();
    if (t && (t.type === 1 || t.type === 3)) return true;
    const url = this.primaryCrestUrl().toLowerCase();
    return url.includes('flagcdn.com') || url.includes('/flags/');
  });

  onImageError(event: Event): void {
    const img = event.target as HTMLImageElement | null;
    const currentSrc = img?.getAttribute('src') || img?.src || '';
    if (img && img.dataset['proxyTried'] !== '1') {
      const proxyUrl = this.commonService.getMediaFallbackUrl(currentSrc);
      if (proxyUrl) {
        img.dataset['proxyTried'] = '1';
        img.src = proxyUrl;
        return;
      }
    }
    const fallbackUrl = this.nationalFlagFallbackUrl();
    const primary = this.primaryCrestUrl();
    if (img && fallbackUrl && img.dataset['flagFallbackFor'] !== primary && !primary.endsWith(fallbackUrl)) {
      img.dataset['flagFallbackFor'] = primary;
      img.src = fallbackUrl;
      return;
    }
    this.commonService.onImageError(event);
  }

  resolvedAlt = computed(() => {
    const t = this.team();
    return this.teamName() || t?.teamName || t?.alias || t?.name || '';
  });

  resolvedInitial = computed(() => {
    const t = this.team();
    const raw = (this.teamName() || t?.alias || t?.teamName || t?.name || '').trim();
    return raw ? raw.charAt(0).toUpperCase() : null;
  });

  resolvedTeamId = computed(() => {
    const t = this.team();
    return String(
      this.teamId() || t?.id || t?.teamId || this.resolvedAssetId() || this.resolvedAlt() || 'crest',
    );
  });

  // ViewBox TeamShield ma proporcję 112x146 (~0.77), więc 0.78*size utrzymuje wysokość zbliżoną do size() px.
  shieldRenderSize = computed(() => Math.max(14, Math.round(this.size() * 0.78)));
}
