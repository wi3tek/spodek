import { Component, computed, inject, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CommonService } from '../../../core/services/common.service';
import { TeamShieldStyle } from '../../../core/models/team.model';
import { TeamShieldComponent } from '../team-shield/team-shield.component';
import { extractTeamShield } from '../team-shield/team-shield-svg.util';

@Component({
  selector: 'app-team-crest',
  standalone: true,
  imports: [CommonModule, TeamShieldComponent],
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
        [src]="commonService.getTeamCrestUrl(resolvedAssetId(), resolvedLogoUrl())"
        (error)="commonService.onImageError($event)"
        [alt]="resolvedAlt()"
        [style.width.px]="size()"
        [style.height.px]="size()"
        class="crest-fallback-img"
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

      .crest-fallback-img {
        display: block;
        object-fit: contain;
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
