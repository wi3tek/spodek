import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { CommonService, PlayerAvatarShape } from '../../../core/services/common.service';
import { SpodaIconComponent } from '../spoda-icon/spoda-icon.component';

const SHAPE_PATHS: Record<Exclude<PlayerAvatarShape, 'CIRCLE'>, string> = {
  HEXAGON:
    'M 44 5.4 Q 50 2 56 5.4 L 87 22.6 Q 93 26 93 33 L 93 67 Q 93 74 87 77.4 L 56 94.6 Q 50 98 44 94.6 L 13 77.4 Q 7 74 7 67 L 7 33 Q 7 26 13 22.6 Z',
  SHIELD:
    'M 14 14 Q 14 6 22 6 L 78 6 Q 86 6 86 14 L 86 48 C 86 73 66 87 50 96 C 34 87 14 73 14 48 Z',
  SQUIRCLE:
    'M 50 4 C 86 4 96 14 96 50 C 96 86 86 96 50 96 C 14 96 4 86 4 50 C 4 14 14 4 50 4 Z',
};

@Component({
  selector: 'app-player-avatar',
  standalone: true,
  imports: [SpodaIconComponent],
  template: `
    <div
      class="player-avatar-wrapper"
      [class.is-reverse]="reverse()"
      [class.is-avatar-only]="!showAlias()"
      [class.alias-len--medium]="aliasLengthTier() === 'medium'"
      [class.alias-len--compact]="aliasLengthTier() === 'compact'"
      [style.font-size]="fontSize()"
    >
      <div
        class="avatar-frame"
        [class]="'avatar-frame avatar-frame--' + effectiveShape().toLowerCase()"
        [style.width]="avatarSize() || null"
        [style.height]="avatarSize() || null"
      >
        <div class="avatar-media">
          @if (effectiveImageUrl() && !imageFailed()) {
            <img
              [src]="effectiveImageUrl()!"
              [alt]="showAlias() ? '' : alias()"
              class="avatar-img"
              (error)="onAvatarError()"
            />
          } @else {
            <div class="avatar-placeholder" aria-hidden="true">
              <app-spoda-icon name="user" [size]="placeholderIconSize()" />
            </div>
          }
        </div>
        @if (borderPath(); as pathD) {
          <svg class="avatar-stroke" viewBox="0 0 100 100" aria-hidden="true">
            <path [attr.d]="pathD" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round" />
          </svg>
        }
      </div>
      @if (showAlias()) {
        <strong class="player-alias" [title]="alias()">{{ alias() }}</strong>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        max-width: 100%;
        min-width: 0;
        vertical-align: middle;
      }

      .player-avatar-wrapper {
        display: inline-flex;
        align-items: center;
        gap: 0.42em;
        flex-direction: row;
        white-space: nowrap;
        max-width: 100%;
        min-width: 0;

        &.is-reverse {
          flex-direction: row-reverse;
        }
      }

      .avatar-frame {
        position: relative;
        width: 1.85em;
        height: 1.85em;
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: color-mix(in srgb, var(--beer-gold, #f59e0b) 42%, var(--border-color, #cbd5e1));
      }

      .avatar-media {
        width: 100%;
        height: 100%;
        overflow: hidden;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--surface-bg, #f1f5f9);
      }

      .avatar-frame--circle .avatar-media {
        border-radius: 50%;
        border: 1.5px solid color-mix(in srgb, var(--beer-gold, #f59e0b) 42%, var(--border-color, #cbd5e1));
        box-sizing: border-box;
      }

      .avatar-frame--hexagon .avatar-media {
        -webkit-mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Cpath d='M 44 5.4 Q 50 2 56 5.4 L 87 22.6 Q 93 26 93 33 L 93 67 Q 93 74 87 77.4 L 56 94.6 Q 50 98 44 94.6 L 13 77.4 Q 7 74 7 67 L 7 33 Q 7 26 13 22.6 Z' fill='black'/%3E%3C/svg%3E");
        mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Cpath d='M 44 5.4 Q 50 2 56 5.4 L 87 22.6 Q 93 26 93 33 L 93 67 Q 93 74 87 77.4 L 56 94.6 Q 50 98 44 94.6 L 13 77.4 Q 7 74 7 67 L 7 33 Q 7 26 13 22.6 Z' fill='black'/%3E%3C/svg%3E");
        -webkit-mask-size: 100% 100%;
        mask-size: 100% 100%;
        -webkit-mask-repeat: no-repeat;
        mask-repeat: no-repeat;
      }

      .avatar-frame--shield .avatar-media {
        -webkit-mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Cpath d='M 14 14 Q 14 6 22 6 L 78 6 Q 86 6 86 14 L 86 48 C 86 73 66 87 50 96 C 34 87 14 73 14 48 Z' fill='black'/%3E%3C/svg%3E");
        mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Cpath d='M 14 14 Q 14 6 22 6 L 78 6 Q 86 6 86 14 L 86 48 C 86 73 66 87 50 96 C 34 87 14 73 14 48 Z' fill='black'/%3E%3C/svg%3E");
        -webkit-mask-size: 100% 100%;
        mask-size: 100% 100%;
        -webkit-mask-repeat: no-repeat;
        mask-repeat: no-repeat;
      }

      .avatar-frame--squircle .avatar-media {
        -webkit-mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Cpath d='M 50 4 C 86 4 96 14 96 50 C 96 86 86 96 50 96 C 14 96 4 86 4 50 C 4 14 14 4 50 4 Z' fill='black'/%3E%3C/svg%3E");
        mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Cpath d='M 50 4 C 86 4 96 14 96 50 C 96 86 86 96 50 96 C 14 96 4 86 4 50 C 4 14 14 4 50 4 Z' fill='black'/%3E%3C/svg%3E");
        -webkit-mask-size: 100% 100%;
        mask-size: 100% 100%;
        -webkit-mask-repeat: no-repeat;
        mask-repeat: no-repeat;
      }

      .avatar-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .avatar-placeholder {
        width: 100%;
        height: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--text-muted, #94a3b8);
      }

      .avatar-stroke {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
      }

      .player-alias {
        font-size: 1em;
        line-height: 1.25;
        margin: 0;
        padding: 0;
        color: var(--text-dark, #1e293b);
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        transition: font-size 0.15s ease;
      }

      .player-avatar-wrapper.alias-len--medium .player-alias {
        font-size: 0.9em;
        letter-spacing: -0.01em;
      }

      .player-avatar-wrapper.alias-len--compact .player-alias {
        font-size: 0.8em;
        letter-spacing: -0.015em;
      }
    `,
  ],
})
export class PlayerAvatarComponent {
  private readonly commonService = inject(CommonService);

  alias = input.required<string>();
  imageUrl = input<string | null | undefined>(null);
  fontSize = input<string>('inherit');
  avatarSize = input<string | null>(null);
  showAlias = input<boolean>(true);
  reverse = input<boolean>(false);
  shape = input<PlayerAvatarShape | null>(null);

  imageFailed = signal(false);
  useMediaProxy = signal(false);

  effectiveShape = computed<PlayerAvatarShape>(
    () => this.shape() ?? this.commonService.playerAvatarShape(),
  );

  safeImageUrl = computed<string | null>(() => {
    const raw = this.imageUrl();
    return this.commonService.isSafeImageUrl(raw) ? raw!.trim() : null;
  });

  effectiveImageUrl = computed<string | null>(() => {
    const safe = this.safeImageUrl();
    if (!safe) return null;
    if (this.useMediaProxy()) {
      return this.commonService.getMediaFallbackUrl(safe) ?? safe;
    }
    return safe;
  });

  borderPath = computed<string | null>(() => {
    const s = this.effectiveShape();
    return s === 'CIRCLE' ? null : SHAPE_PATHS[s];
  });

  aliasLengthTier = computed<'normal' | 'medium' | 'compact'>(() => {
    const len = (this.alias() || '').trim().length;
    if (len >= 20) return 'compact';
    if (len >= 15) return 'medium';
    return 'normal';
  });

  placeholderIconSize = computed<number>(() => {
    const explicit = this.avatarSize();
    if (explicit) {
      const px = Number.parseFloat(explicit);
      if (Number.isFinite(px) && px > 0) {
        return Math.max(12, Math.round(px * 0.48));
      }
    }
    return 13;
  });

  constructor() {
    effect(() => {
      this.imageUrl();
      this.imageFailed.set(false);
      this.useMediaProxy.set(false);
    });
  }

  onAvatarError(): void {
    const safe = this.safeImageUrl();
    if (!this.useMediaProxy() && safe && this.commonService.getMediaFallbackUrl(safe)) {
      this.useMediaProxy.set(true);
      return;
    }
    this.imageFailed.set(true);
  }
}
