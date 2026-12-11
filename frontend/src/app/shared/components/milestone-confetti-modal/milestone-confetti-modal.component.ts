import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MilestoneEvent } from '../../../core/services/stats.service';
import { I18nService } from '../../../core/services/i18n.service';
import { PlayerAvatarComponent } from '../player-avatar/player-avatar.component';
import { SpodaIconComponent, SpodaIconName } from '../spoda-icon/spoda-icon.component';
import { ConfettiService } from '../../services/confetti.service';

const AUTO_CLOSE_MS = 10000;

@Component({
  selector: 'app-milestone-confetti-modal',
  standalone: true,
  imports: [CommonModule, PlayerAvatarComponent, SpodaIconComponent],
  template: `
    <div class="confetti-modal-overlay" (click)="closeOut.emit()">
      <canvas #confettiCanvas class="confetti-canvas" aria-hidden="true"></canvas>

      <div
        class="confetti-modal-card animate-in"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="i18n.pick('Jubileusz w rozgrywkach', 'Competition milestone')"
        (click)="$event.stopPropagation()"
      >
        <button
          type="button"
          class="confetti-close-x"
          (click)="closeOut.emit()"
          [attr.aria-label]="i18n.t('common.close')"
        >
          <app-spoda-icon name="x" [size]="18" />
        </button>

        <div class="confetti-eyebrow">
          <app-spoda-icon name="trophy" [size]="15" />
          <span>
            {{
              events().length > 1
                ? i18n.pick('JUBILEUSZE W ROZGRYWKACH!', 'COMPETITION MILESTONES!')
                : i18n.pick('JUBILEUSZ W ROZGRYWKACH!', 'COMPETITION MILESTONE!')
            }}
          </span>
        </div>

        @if (events().length === 1 && events()[0]; as ev) {
          <div class="single-milestone-hero">
            <div class="threshold-medallion">
              <span class="threshold-number">{{ ev.threshold }}</span>
              <span class="threshold-cat">
                <app-spoda-icon [name]="categoryIcon(ev.category)" [size]="14" />
                {{ categoryUnitLabel(ev.category, ev.threshold) }}
              </span>
            </div>

            <div class="hero-player">
              <app-player-avatar [alias]="ev.playerAlias" [imageUrl]="ev.imageUrl" fontSize="1.2rem" />
            </div>

            <h2 class="hero-headline">🎉 {{ formatHeadline(ev) }}</h2>
          </div>
        } @else {
          <h2 class="multi-title">🎉 {{ i18n.pick('Nowe jubileusze po meczu!', 'New post-match milestones!') }}</h2>
          <div class="multi-list">
            @for (ev of events(); track ev.id) {
              <div class="multi-item">
                <div class="multi-item-top">
                  <app-player-avatar [alias]="ev.playerAlias" [imageUrl]="ev.imageUrl" fontSize="1rem" />
                  <span class="multi-badge">
                    <app-spoda-icon [name]="categoryIcon(ev.category)" [size]="13" />
                    {{ ev.threshold }}
                  </span>
                </div>
                <p class="multi-msg">{{ formatHeadline(ev) }}</p>
              </div>
            }
          </div>
        }

        <div class="confetti-footer">
          <div class="countdown-track" aria-hidden="true">
            <div class="countdown-fill" [style.width.%]="progressPercent()"></div>
          </div>
          <div class="footer-actions">
            <span class="countdown-text">
              {{ i18n.pick('Zamknięcie za', 'Closing in') }} {{ remainingSeconds() }}s
            </span>
            <button type="button" class="btn btn--primary btn--sm" (click)="closeOut.emit()">
              {{ i18n.pick('Zamknij', 'Close') }}
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .confetti-modal-overlay {
        position: fixed;
        inset: 0;
        z-index: 1200;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        background: rgba(15, 23, 42, 0.72);
        backdrop-filter: blur(4px);
      }

      .confetti-canvas {
        position: fixed;
        inset: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
        z-index: 1201;
      }

      .confetti-modal-card {
        position: relative;
        z-index: 1202;
        width: 100%;
        max-width: 460px;
        background: var(--card-bg);
        color: var(--text-dark);
        border-radius: 20px;
        border: 2px solid color-mix(in srgb, var(--beer-gold) 65%, var(--border-color));
        box-shadow: 0 24px 64px rgba(0, 0, 0, 0.38), 0 0 0 4px var(--beer-gold-soft);
        padding: 26px 24px 20px;
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
        gap: 16px;
        overflow: hidden;
      }

      .confetti-close-x {
        position: absolute;
        top: 12px;
        right: 12px;
        width: 34px;
        height: 34px;
        border-radius: 999px;
        border: 1px solid var(--border-color);
        background: var(--surface-bg);
        color: var(--text-muted);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;

        &:hover {
          color: var(--text-dark);
          border-color: var(--beer-gold);
        }
      }

      .confetti-eyebrow {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 5px 12px;
        border-radius: 999px;
        font-size: 0.74rem;
        font-weight: 800;
        letter-spacing: 0.06em;
        background: var(--beer-gold-soft);
        color: #b45309;
        border: 1px solid rgba(217, 119, 6, 0.32);
      }

      :host-context([data-theme='dark']) .confetti-eyebrow {
        color: var(--beer-gold);
      }

      .single-milestone-hero {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 14px;
        width: 100%;
      }

      .threshold-medallion {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        min-width: 118px;
        padding: 14px 20px;
        border-radius: 16px;
        background: var(--header-gradient);
        color: #ffffff;
        box-shadow: 0 10px 24px rgba(53, 33, 16, 0.28);
        border: 1px solid color-mix(in srgb, var(--beer-gold) 50%, transparent);
      }

      .threshold-number {
        font-size: 2.35rem;
        font-weight: 900;
        line-height: 1;
        color: var(--beer-gold);
        font-variant-numeric: tabular-nums;
      }

      .threshold-cat {
        margin-top: 6px;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 0.78rem;
        font-weight: 700;
        opacity: 0.92;
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }

      .hero-player {
        padding: 6px 14px;
        border-radius: 999px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        max-width: 100%;
      }

      .hero-headline {
        margin: 0;
        font-size: 1.15rem;
        line-height: 1.38;
        font-weight: 800;
        color: var(--text-dark);
      }

      .multi-title {
        margin: 0;
        font-size: 1.15rem;
        font-weight: 800;
        color: var(--text-dark);
      }

      .multi-list {
        width: 100%;
        max-height: 260px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 10px;
        text-align: left;
      }

      .multi-item {
        padding: 10px 12px;
        border-radius: 12px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .multi-item-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .multi-badge {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 3px 9px;
        border-radius: 999px;
        font-size: 0.78rem;
        font-weight: 800;
        background: var(--beer-gold-soft);
        color: #b45309;
      }

      :host-context([data-theme='dark']) .multi-badge {
        color: var(--beer-gold);
      }

      .multi-msg {
        margin: 0;
        font-size: 0.88rem;
        font-weight: 600;
        color: var(--text-dark);
      }

      .confetti-footer {
        width: 100%;
        display: flex;
        flex-direction: column;
        gap: 10px;
        margin-top: 4px;
      }

      .countdown-track {
        width: 100%;
        height: 5px;
        border-radius: 999px;
        background: var(--surface-bg);
        overflow: hidden;
      }

      .countdown-fill {
        height: 100%;
        border-radius: 999px;
        background: linear-gradient(90deg, var(--beer-gold), #fbbf24);
        transition: width 0.1s linear;
      }

      .footer-actions {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }

      .countdown-text {
        font-size: 0.78rem;
        font-weight: 600;
        color: var(--text-muted);
        font-variant-numeric: tabular-nums;
      }
    `,
  ],
})
export class MilestoneConfettiModalComponent implements AfterViewInit, OnDestroy {
  events = input.required<MilestoneEvent[]>();
  closeOut = output<void>();

  public i18n = inject(I18nService);
  private confetti = inject(ConfettiService);

  @ViewChild('confettiCanvas') canvasRef?: ElementRef<HTMLCanvasElement>;

  remainingSeconds = signal(10);
  progressPercent = signal(100);

  private countdownTimer: ReturnType<typeof setInterval> | null = null;
  private viewReady = false;
  private lastBurstKey = '';

  constructor() {
    effect(() => {
      const list = this.events();
      if (!list || list.length === 0) return;
      const key = list.map((e) => e.id).join('|');
      if (key !== this.lastBurstKey) {
        this.lastBurstKey = key;
        this.startCountdown();
        if (this.viewReady) {
          this.confetti.launchConfetti(this.canvasRef?.nativeElement);
        }
      }
    });
  }

  ngAfterViewInit(): void {
    this.viewReady = true;
    this.confetti.launchConfetti(this.canvasRef?.nativeElement);
  }

  ngOnDestroy(): void {
    this.stopCountdown();
    this.confetti.stopConfetti();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeOut.emit();
  }

  private startCountdown(): void {
    this.stopCountdown();
    const startedAt = Date.now();
    this.remainingSeconds.set(10);
    this.progressPercent.set(100);

    this.countdownTimer = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const remaining = Math.max(0, AUTO_CLOSE_MS - elapsed);
      this.remainingSeconds.set(Math.ceil(remaining / 1000));
      this.progressPercent.set((remaining / AUTO_CLOSE_MS) * 100);
      if (remaining <= 0) {
        this.stopCountdown();
        this.closeOut.emit();
      }
    }, 100);
  }

  private stopCountdown(): void {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
  }

  categoryIcon(category: string): SpodaIconName {
    switch (category) {
      case 'MATCHES':
      case 'DUO_MATCHES':
        return 'football';
      case 'WINS':
      case 'DUO_WINS':
        return 'trophy';
      case 'GOALS':
      case 'DUO_TEAM_GOALS':
        return 'target';
      case 'ASSISTS':
        return 'assist';
      default:
        return 'star';
    }
  }

  categoryUnitLabel(category: string, threshold: number): string {
    switch (category) {
      case 'MATCHES':
        return this.i18n.pick(`${threshold}. mecz`, `${threshold}th match`);
      case 'WINS':
        return this.i18n.pick(`${threshold}. wygrana`, `${threshold}th win`);
      case 'GOALS':
        return this.i18n.pick(`${threshold}. gol`, `${threshold}th goal`);
      case 'ASSISTS':
        return this.i18n.pick(`${threshold}. asysta`, `${threshold}th assist`);
      case 'DUO_MATCHES':
        return this.i18n.pick(`${threshold}. wspólny mecz`, `${threshold}th shared match`);
      case 'DUO_WINS':
        return this.i18n.pick(`${threshold}. wspólna wygrana`, `${threshold}th shared win`);
      case 'DUO_TEAM_GOALS':
        return this.i18n.pick(`${threshold}. gol drużyny`, `${threshold}th team goal`);
      default:
        return `${threshold}`;
    }
  }

  formatHeadline(ev: MilestoneEvent): string {
    if (this.i18n.lang() === 'en') {
      const compName = this.extractCompetitionName(ev.message);
      const suffix = compName ? ` in ${compName}!` : '!';
      switch (ev.category) {
        case 'MATCHES':
          return `${ev.playerAlias} played their ${ev.threshold}th match${suffix}`;
        case 'WINS':
          return `${ev.playerAlias} reached ${ev.threshold} wins${suffix}`;
        case 'GOALS':
          return `${ev.playerAlias} scored their ${ev.threshold}th goal${suffix}`;
        case 'ASSISTS':
          return `${ev.playerAlias} recorded their ${ev.threshold}th assist${suffix}`;
        case 'DUO_MATCHES':
          return `${ev.playerAlias} played their ${ev.threshold}th shared match${suffix}`;
        case 'DUO_WINS':
          return `${ev.playerAlias} reached ${ev.threshold} shared wins${suffix}`;
        case 'DUO_TEAM_GOALS':
          return `${ev.playerAlias} scored their ${ev.threshold}th team goal${suffix}`;
        default:
          return ev.message;
      }
    }

    if (ev.message && ev.message.trim().length > 0) {
      return ev.message;
    }

    switch (ev.category) {
      case 'MATCHES':
        return `${ev.playerAlias} rozegrał ${ev.threshold}. mecz!`;
      case 'WINS':
        return `${ev.playerAlias} odniósł ${ev.threshold}. wygraną!`;
      case 'GOALS':
        return `${ev.playerAlias} zdobył ${ev.threshold}. gola!`;
      case 'ASSISTS':
        return `${ev.playerAlias} zaliczył ${ev.threshold}. asystę!`;
      case 'DUO_MATCHES':
        return `${ev.playerAlias} rozegrali ${ev.threshold}. wspólny mecz!`;
      case 'DUO_WINS':
        return `${ev.playerAlias} odnieśli ${ev.threshold}. wspólną wygraną!`;
      case 'DUO_TEAM_GOALS':
        return `${ev.playerAlias} zdobyli ${ev.threshold}. gola drużyny!`;
      default:
        return `${ev.playerAlias} osiągnął kamień milowy (${ev.threshold})!`;
    }
  }

  private extractCompetitionName(message?: string): string | null {
    if (!message) return null;
    const marker = ' w rozgrywkach: ';
    const idx = message.indexOf(marker);
    if (idx === -1) return null;
    return message.slice(idx + marker.length).replace(/!+$/, '').trim() || null;
  }
}
