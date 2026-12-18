import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { CommonService } from '../../../core/services/common.service';
import { I18nService } from '../../../core/services/i18n.service';
import { TeamShieldStyle } from '../../../core/models/team.model';
import { TeamCrestComponent } from '../team-crest/team-crest.component';

export interface TeamTooltipDetails {
  name: string;
  alias?: string;
}

@Component({
  selector: 'app-match-banner',
  standalone: true,
  imports: [CommonModule, DatePipe, TeamCrestComponent],
  template: `
    <div
      class="spoda-banner"
      [class.is-live]="!isFinished()"
      [class.spoda-banner--compact]="compact()"
    >
      <!-- Górny pasek meta: Emblemat sezonu + Data i godzina -->
      @if (!compact()) {
        <div class="banner-meta">
          <div class="meta-brand">
            <img
              [src]="commonService.getLogoUrl(seasonLogoUrl())"
              (error)="commonService.onImageError($event)"
              alt="Logo sezonu"
              class="season-emblem"
            />
            @if (!isFinished()) {
              <span class="meta-tag">{{ i18n.pick('NA ŻYWO', 'LIVE') }}</span>
            }
          </div>

          @if (matchDate()) {
            <time class="meta-datetime">{{ matchDate() | date: 'dd MMM yyyy • HH:mm' }}</time>
          }
        </div>
      }

      <!-- Główna arena wyniku -->
      <div class="banner-stage">
        <!-- Gospodarze -->
        <div
          class="side-slot home"
          [class.is-winner]="winner() === 'home'"
          [class.has-alias]="!!homeDetails()?.alias"
          (click)="onTeamClick('home', $event)"
        >
          <span class="crest-plate">
            <app-team-crest
              [shield]="homeShield()"
              [assetId]="homeAssetId()"
              [logoUrl]="homeLogoUrl()"
              [teamName]="homeTeamName()"
              [teamId]="homeTeamId() || 'banner-home'"
              [size]="38"
            />
          </span>
          <span class="team-label" [title]="homeTeamName()">{{ homeTeamName() }}</span>

          @if (internalTooltipSide() === 'home' && homeDetails()?.alias; as alias) {
            <div class="team-popover home-pop" role="tooltip">
              <div class="pop-alias">"{{ alias }}"</div>
            </div>
          }
        </div>

        <!-- Centralna kapsuła wyniku ŚPODA•FC -->
        <div class="score-pill-wrap">
          <div class="score-pill" [class.live-pill]="!isFinished()">
            <span class="spoda-score-digit" [class.leading]="winner() === 'home'">
              {{ homeGoals() }}
            </span>
            <span class="score-divider" aria-hidden="true"></span>
            <span class="spoda-score-digit" [class.leading]="winner() === 'away'">
              {{ awayGoals() }}
            </span>
          </div>
          @if (penaltyHomeGoals() != null && penaltyAwayGoals() != null) {
            <span class="penalty-pill" [title]="i18n.pick('Rzuty karne (PK)', 'Penalty shootout')">
              ({{ i18n.pick('k.', 'pen.') }} {{ penaltyHomeGoals() }}:{{ penaltyAwayGoals() }})
            </span>
          } @else if (penaltyWinnerSide()) {
            <span class="penalty-pill">
              ({{ i18n.pick('k.', 'pen.') }} {{ penaltyWinnerSide() === 'HOME' ? '←' : '→' }})
            </span>
          }
        </div>

        <!-- Goście -->
        <div
          class="side-slot away"
          [class.is-winner]="winner() === 'away'"
          [class.has-alias]="!!awayDetails()?.alias"
          (click)="onTeamClick('away', $event)"
        >
          <span class="team-label" [title]="awayTeamName()">{{ awayTeamName() }}</span>
          <span class="crest-plate">
            <app-team-crest
              [shield]="awayShield()"
              [assetId]="awayAssetId()"
              [logoUrl]="awayLogoUrl()"
              [teamName]="awayTeamName()"
              [teamId]="awayTeamId() || 'banner-away'"
              [size]="38"
            />
          </span>

          @if (internalTooltipSide() === 'away' && awayDetails()?.alias; as alias) {
            <div class="team-popover away-pop" role="tooltip">
              <div class="pop-alias">"{{ alias }}"</div>
            </div>
          }
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
      }

      .spoda-banner {
        position: relative;
        width: 100%;
        border-radius: 14px;
        background: linear-gradient(
          135deg,
          var(--card-bg) 0%,
          color-mix(in srgb, var(--surface-bg) 82%, var(--beer-gold) 6%) 100%
        );
        border: 1px solid var(--border-color);
        box-shadow: var(--shadow-sm);
        overflow: visible;
        user-select: none;
        transition:
          border-color 0.2s ease,
          box-shadow 0.2s ease;

        &::before {
          content: '';
          position: absolute;
          top: 0;
          left: 16px;
          right: 16px;
          height: 2px;
          border-radius: 0 0 4px 4px;
          background: linear-gradient(
            90deg,
            transparent,
            var(--beer-gold),
            var(--sash-red),
            transparent
          );
          opacity: 0.55;
        }

        &.is-live {
          border-color: color-mix(in srgb, var(--beer-gold) 55%, var(--border-color));
          box-shadow: 0 4px 18px rgba(245, 158, 11, 0.14);
        }

        &--compact {
          background: transparent;
          border: none;
          box-shadow: none;
          border-radius: 0;

          &::before {
            display: none;
          }

          &.is-live {
            border-color: transparent;
            box-shadow: none;
          }

          .banner-stage {
            padding: 4px 2px;
          }
        }
      }

      .banner-meta {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 7px 12px;
        border-bottom: 1px solid color-mix(in srgb, var(--border-color) 75%, transparent);
        background: color-mix(in srgb, var(--surface-bg) 70%, transparent);
        border-radius: 14px 14px 0 0;
      }

      .meta-brand {
        display: flex;
        align-items: center;
        gap: 7px;
        min-width: 0;
      }

      .season-emblem {
        width: 22px;
        height: 22px;
        border-radius: 6px;
        object-fit: contain;
        background: var(--card-bg);
        padding: 2px;
        border: 1px solid var(--border-color);
        flex-shrink: 0;
      }

      .meta-tag {
        font-size: 0.65rem;
        font-weight: 800;
        letter-spacing: 0.08em;
        color: var(--text-muted);
        text-transform: uppercase;
      }

      .is-live .meta-tag {
        color: var(--sash-red);
      }

      .meta-datetime {
        font-size: 0.72rem;
        font-weight: 700;
        color: var(--text-muted);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }

      .banner-stage {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
        align-items: center;
        gap: 12px;
        padding: 12px 14px;
      }

      .side-slot {
        position: relative;
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
        background: transparent;
        border: none;
        padding: 4px 6px;
        border-radius: 10px;
        cursor: default;
        text-align: left;
        color: var(--text-dark);
        transition: background-color 0.15s ease;

        &.has-alias {
          cursor: pointer;

          &:hover {
            background: var(--surface-hover);

            .crest-plate {
              transform: scale(1.06);
            }
          }
        }

        &.home {
          justify-content: flex-start;
        }

        &.away {
          justify-content: flex-end;
          text-align: right;
        }

        &.is-winner .team-label {
          color: var(--heading-color);
          font-weight: 900;
        }

        &.is-winner .crest-plate {
          filter: drop-shadow(0 0 6px color-mix(in srgb, var(--beer-gold) 45%, transparent));
        }
      }

      .crest-plate {
        width: 40px;
        height: 40px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        background: transparent;
        border: none;
        padding: 0;
        transition:
          transform 0.16s ease,
          filter 0.16s ease;
      }

      .team-label {
        font-family: 'Montserrat', 'Inter', sans-serif;
        font-size: 0.9rem;
        font-weight: 700;
        letter-spacing: -0.01em;
        line-height: 1.2;
        color: var(--text-dark);
        overflow: hidden;
        text-overflow: ellipsis;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        word-break: break-word;
      }

      .score-pill-wrap {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
      }

      .penalty-pill {
        font-size: 0.7rem;
        font-weight: 800;
        font-variant-numeric: tabular-nums;
        color: var(--heading-color);
        background: color-mix(in srgb, var(--beer-gold) 18%, var(--surface-bg));
        border: 1px solid color-mix(in srgb, var(--beer-gold) 45%, var(--border-color));
        padding: 1px 7px;
        border-radius: 999px;
        white-space: nowrap;
      }

      .score-pill {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
        min-width: 92px;
        padding: 8px 16px;
        border-radius: 12px;
        background: var(--header-gradient);
        border: 1px solid color-mix(in srgb, var(--beer-gold) 45%, transparent);
        box-shadow:
          0 6px 16px rgba(53, 33, 16, 0.25),
          inset 0 1px 0 rgba(255, 255, 255, 0.12);
        flex-shrink: 0;

        &.live-pill {
          border-color: rgba(34, 197, 94, 0.72);
          box-shadow:
            0 6px 18px rgba(22, 163, 74, 0.24),
            inset 0 1px 0 rgba(255, 255, 255, 0.14);
        }
      }

      .spoda-score-digit {
        font-family: 'Montserrat', sans-serif;
        font-size: 1.55rem;
        font-weight: 900;
        line-height: 1;
        color: rgba(255, 255, 255, 0.84);
        min-width: 22px;
        text-align: center;

        &.leading {
          color: #fbbf24;
          text-shadow: 0 0 12px rgba(251, 191, 36, 0.35);
        }
      }

      .score-divider {
        width: 4px;
        height: 16px;
        border-radius: 99px;
        background: linear-gradient(180deg, rgba(251, 191, 36, 0.9), rgba(251, 191, 36, 0.25));
      }

      /* Popover z aliasem */
      .team-popover {
        position: absolute;
        bottom: calc(100% + 8px);
        background: #1c1917;
        color: #ffffff;
        padding: 8px 12px;
        border-radius: 10px;
        border: 1px solid rgba(251, 191, 36, 0.35);
        z-index: 120;
        min-width: 140px;
        max-width: 230px;
        text-align: center;
        box-shadow: 0 10px 24px rgba(0, 0, 0, 0.35);
        pointer-events: none;
        animation: popFade 0.16s ease-out;

        &.home-pop {
          left: 0;
        }

        &.away-pop {
          right: 0;
        }

        .pop-alias {
          font-size: 0.73rem;
          color: #fbbf24;
          font-style: italic;
        }
      }

      @keyframes popFade {
        from {
          opacity: 0;
          transform: translateY(4px);
        }
        to {
          opacity: 1;
          transform: translateY(0);
        }
      }

      /* Mobile RWD: kompaktowy układ pionowy herb + nazwa po bokach wyniku */
      @media (max-width: 560px) {
        .banner-meta {
          padding: 6px 10px;
        }

        .meta-datetime {
          font-size: 0.68rem;
        }

        .banner-stage {
          gap: 8px;
          padding: 10px 8px;
        }

        .side-slot {
          flex-direction: column;
          justify-content: center;
          gap: 5px;
          text-align: center !important;
          padding: 4px 2px;

          &.away {
            flex-direction: column-reverse;
          }
        }

        .crest-plate {
          width: 38px;
          height: 38px;
        }

        .team-label {
          font-size: 0.76rem;
          line-height: 1.15;
        }

        .score-pill {
          min-width: 74px;
          padding: 7px 10px;
          gap: 7px;
        }

        .spoda-score-digit {
          font-size: 1.35rem;
          min-width: 18px;
        }

        .team-popover.home-pop,
        .team-popover.away-pop {
          left: 50%;
          right: auto;
          transform: translateX(-50%);
        }
      }
    `,
  ],
})
export class MatchBannerComponent {
  public commonService = inject(CommonService);
  public i18n = inject(I18nService);
  private hostEl = inject(ElementRef<HTMLElement>);
  private destroyRef = inject(DestroyRef);

  homeTeamName = input.required<string>();
  awayTeamName = input.required<string>();
  homeAssetId = input<string | number | null | undefined>(null);
  awayAssetId = input<string | number | null | undefined>(null);
  homeLogoUrl = input<string | null | undefined>(null);
  awayLogoUrl = input<string | null | undefined>(null);
  homeShield = input<TeamShieldStyle | null | undefined>(null);
  awayShield = input<TeamShieldStyle | null | undefined>(null);
  homeTeamId = input<string | null | undefined>(null);
  awayTeamId = input<string | null | undefined>(null);
  homeGoals = input.required<number>();
  awayGoals = input.required<number>();
  penaltyHomeGoals = input<number | null | undefined>(null);
  penaltyAwayGoals = input<number | null | undefined>(null);
  penaltyWinnerSide = input<string | null | undefined>(null);
  matchDate = input<string | Date | null | undefined>(null);
  seasonLogoUrl = input<string | null | undefined>(null);
  isFinished = input<boolean>(false);
  compact = input<boolean>(false);

  homeDetails = input<TeamTooltipDetails | null>(null);
  awayDetails = input<TeamTooltipDetails | null>(null);
  activeTooltipSide = input<'home' | 'away' | null>(null);

  teamClick = output<{ side: 'home' | 'away'; event: Event }>();

  internalTooltipSide = signal<'home' | 'away' | null>(null);

  winner = computed<'home' | 'away' | 'draw'>(() => {
    const h = Number(this.homeGoals() ?? 0);
    const a = Number(this.awayGoals() ?? 0);
    if (h > a) return 'home';
    if (a > h) return 'away';
    const pkSide = this.penaltyWinnerSide()?.toUpperCase();
    if (pkSide === 'HOME') return 'home';
    if (pkSide === 'AWAY') return 'away';
    return 'draw';
  });

  constructor() {
    if (typeof document !== 'undefined') {
      const onDocClick = (event: Event) => {
        if (!this.internalTooltipSide()) return;
        const target = event.target instanceof Element ? event.target : null;
        const clickedAliasSlot = target?.closest('.side-slot.has-alias');
        if (!clickedAliasSlot || !this.hostEl.nativeElement.contains(clickedAliasSlot)) {
          this.internalTooltipSide.set(null);
        }
      };

      document.addEventListener('click', onDocClick, true);
      this.destroyRef.onDestroy(() => {
        document.removeEventListener('click', onDocClick, true);
      });
    }
  }

  onTeamClick(side: 'home' | 'away', event: Event) {
    const alias = side === 'home' ? this.homeDetails()?.alias : this.awayDetails()?.alias;
    if (alias) {
      event.stopPropagation();
      this.internalTooltipSide.update((curr) => (curr === side ? null : side));
    }
    this.teamClick.emit({ side, event });
  }
}
