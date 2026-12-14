import { CommonModule } from '@angular/common';
import {
  Component,
  OnDestroy,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  CupDrawStateDto,
  Season,
} from '../../../core/models/season.model';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { I18nService } from '../../../core/services/i18n.service';
import { SeasonService } from '../../../core/services/season.service';
import { ToastService } from '../../../core/services/toast.service';
import { SpodaIconComponent } from '../../../shared/components/spoda-icon/spoda-icon.component';
import { TeamCrestComponent } from '../../../shared/components/team-crest/team-crest.component';

@Component({
  selector: 'app-cup-live-draw-panel',
  standalone: true,
  imports: [CommonModule, SpodaIconComponent, TeamCrestComponent],
  templateUrl: './cup-live-draw-panel.component.html',
  styleUrls: ['./cup-live-draw-panel.component.scss'],
})
export class CupLiveDrawPanelComponent implements OnDestroy {
  private readonly seasonService = inject(SeasonService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);
  public readonly i18n = inject(I18nService);

  seasonId = input.required<string>();
  season = input<Season | null>(null);
  isReadOnly = input<boolean>(false);
  canEdit = input<boolean>(false);
  isSeasonFinished = input<boolean>(false);
  refreshTrigger = input<number>(0);
  liveDrawState = input<CupDrawStateDto | null>(null);
  hasPlayedMatches = input<boolean>(false);
  autoRedirectSeconds = input<number | null>(null);

  drawChangedOut = output<CupDrawStateDto>();
  goToGroupsOut = output<void>();
  goToBracketOut = output<void>();

  state = signal<CupDrawStateDto | null>(null);
  loading = signal<boolean>(false);
  acting = signal<boolean>(false);
  error = signal<string | null>(null);
  ballRevealActive = signal<boolean>(false);

  private lastSeenBallKey: string | null = null;
  private revealTimer: ReturnType<typeof setTimeout> | null = null;

  readonly effectiveState = computed<CupDrawStateDto | null>(() => {
    if (this.isReadOnly()) {
      return this.liveDrawState() ?? this.state();
    }
    return this.state() ?? this.liveDrawState();
  });

  readonly drawStatus = computed<'PENDING' | 'IN_PROGRESS' | 'COMPLETED'>(() => {
    const raw = this.effectiveState()?.drawStatus ?? this.season()?.cupConfig?.drawStatus;
    if (raw === 'PENDING' || raw === 'IN_PROGRESS') return raw;
    return 'COMPLETED';
  });

  readonly progressPercent = computed<number>(() => {
    const st = this.effectiveState();
    if (!st || st.totalBalls <= 0) return 0;
    return Math.min(100, Math.round((st.drawnBalls / st.totalBalls) * 100));
  });

  readonly canControlDraw = computed<boolean>(
    () => !this.isReadOnly() && this.canEdit() && !this.isSeasonFinished() && !this.hasPlayedMatches(),
  );

  constructor() {
    effect(() => {
      const sid = this.seasonId();
      const _trigger = this.refreshTrigger();
      const readOnly = this.isReadOnly();
      if (!readOnly && sid) {
        this.loadDrawState(sid);
      }
    });

    effect(() => {
      const lastBall = this.effectiveState()?.lastDrawnBall;
      const key = lastBall ? `${lastBall.ballNumber}:${lastBall.entryId}` : null;
      if (key && key !== this.lastSeenBallKey) {
        const isSubsequent = this.lastSeenBallKey !== null;
        this.lastSeenBallKey = key;
        if (isSubsequent || this.drawStatus() === 'IN_PROGRESS') {
          this.triggerRevealAnimation();
        }
      } else if (!key) {
        this.lastSeenBallKey = null;
      }
    });
  }

  ngOnDestroy(): void {
    if (this.revealTimer) {
      clearTimeout(this.revealTimer);
      this.revealTimer = null;
    }
  }

  private triggerRevealAnimation(): void {
    if (this.revealTimer) {
      clearTimeout(this.revealTimer);
    }
    this.ballRevealActive.set(false);
    setTimeout(() => {
      this.ballRevealActive.set(true);
      this.revealTimer = setTimeout(() => {
        this.ballRevealActive.set(false);
        this.revealTimer = null;
      }, 1500);
    }, 20);
  }

  loadDrawState(seasonId: string): void {
    this.loading.set(this.state() === null);
    this.error.set(null);
    this.seasonService.getCupDrawState(seasonId, true).subscribe({
      next: (res) => {
        this.state.set(res);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(
          err?.error?.message ||
            this.i18n.pick('Nie udało się pobrać stanu losowania.', 'Failed to load draw state.'),
        );
      },
    });
  }

  drawNextBall(): void {
    const sid = this.seasonId();
    if (!sid || this.acting() || !this.canControlDraw() || this.drawStatus() === 'COMPLETED') return;
    this.acting.set(true);
    this.seasonService.drawNextCupBall(sid).subscribe({
      next: (res) => {
        this.state.set(res);
        this.acting.set(false);
        this.drawChangedOut.emit(res);
        if (res.drawStatus === 'COMPLETED') {
          this.toast.show(
            this.i18n.pick('Losowanie zakończone! Mecze zostały odblokowane.', 'Draw completed! Matches are now unlocked.'),
          );
        }
      },
      error: (err) => {
        this.acting.set(false);
        this.toast.show(
          err?.error?.message || this.i18n.pick('Nie udało się wylosować kuli.', 'Failed to draw ball.'),
          'error',
        );
      },
    });
  }

  drawNextPot(): void {
    const sid = this.seasonId();
    if (!sid || this.acting() || !this.canControlDraw() || this.drawStatus() === 'COMPLETED') return;
    this.acting.set(true);
    this.seasonService.drawNextCupPot(sid).subscribe({
      next: (res) => {
        this.state.set(res);
        this.acting.set(false);
        this.drawChangedOut.emit(res);
        if (res.drawStatus === 'COMPLETED') {
          this.toast.show(
            this.i18n.pick('Losowanie zakończone! Mecze zostały odblokowane.', 'Draw completed! Matches are now unlocked.'),
          );
        }
      },
      error: (err) => {
        this.acting.set(false);
        this.toast.show(
          err?.error?.message || this.i18n.pick('Nie udało się wylosować koszyka.', 'Failed to draw pot.'),
          'error',
        );
      },
    });
  }

  async drawAllRemaining(): Promise<void> {
    const sid = this.seasonId();
    if (!sid || this.acting() || !this.canControlDraw() || this.drawStatus() === 'COMPLETED') return;
    this.acting.set(true);
    this.seasonService.drawAllCupRemaining(sid).subscribe({
      next: (res) => {
        this.state.set(res);
        this.acting.set(false);
        this.drawChangedOut.emit(res);
        this.toast.show(
          this.i18n.pick('Wylosowano wszystkie pozostałe kule.', 'All remaining balls drawn.'),
        );
      },
      error: (err) => {
        this.acting.set(false);
        this.toast.show(
          err?.error?.message || this.i18n.pick('Nie udało się dokończyć losowania.', 'Failed to complete draw.'),
          'error',
        );
      },
    });
  }

  async resetDraw(): Promise<void> {
    const sid = this.seasonId();
    if (!sid || this.acting() || !this.canControlDraw()) return;
    const ok = await this.confirmDialog.confirm({
      title: this.i18n.pick('Resetowanie losowania', 'Reset draw'),
      message: this.i18n.pick(
        'Czy na pewno chcesz wyczyścić dotychczasowe wyniki losowania i wrócić wszystkie kule do koszyków?',
        'Are you sure you want to clear current draw results and return all balls to pots?',
      ),
      confirmText: this.i18n.pick('Resetuj losowanie', 'Reset draw'),
      variant: 'danger',
    });
    if (!ok) return;

    this.acting.set(true);
    this.seasonService.resetCupDraw(sid).subscribe({
      next: (res) => {
        this.state.set(res);
        this.acting.set(false);
        this.drawChangedOut.emit(res);
        this.toast.show(this.i18n.pick('Losowanie zostało zresetowane.', 'Draw has been reset.'));
      },
      error: (err) => {
        this.acting.set(false);
        this.toast.show(
          err?.error?.message || this.i18n.pick('Nie udało się zresetować losowania.', 'Failed to reset draw.'),
          'error',
        );
      },
    });
  }

  emptySlotsRange(current: number, max: number): number[] {
    const rem = Math.max(0, max - current);
    return Array.from({ length: rem }, (_, i) => i);
  }
}
