import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { CupBracketResponse, Season } from '../../../core/models/season.model';
import { I18nService } from '../../../core/services/i18n.service';
import { SeasonService } from '../../../core/services/season.service';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../core/services/toast.service';
import { ConfettiService } from '../../services/confetti.service';
import { SpodaIconComponent } from '../spoda-icon/spoda-icon.component';

@Component({
  selector: 'app-cup-champion-banner',
  standalone: true,
  imports: [CommonModule, SpodaIconComponent],
  template: `
    <div class="cup-champion-overlay" (click)="closeOut.emit()">
      <canvas #confettiCanvas class="cup-champion-canvas" aria-hidden="true"></canvas>

      <div
        class="cup-champion-card animate-in"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="i18n.pick('Zwycięzca Pucharu', 'Cup Champion')"
        (click)="$event.stopPropagation()"
      >
        <button
          type="button"
          class="cup-champion-close-x"
          (click)="closeOut.emit()"
          [attr.aria-label]="i18n.t('common.close')"
        >
          <app-spoda-icon name="x" [size]="18" />
        </button>

        <div class="cup-champion-eyebrow">
          <app-spoda-icon name="trophy" [size]="15" />
          <span>{{ i18n.pick('ZWYCIĘZCA PUCHARU!', 'CUP CHAMPION!') }}</span>
        </div>

        <div class="cup-champion-trophy" aria-hidden="true">
          <app-spoda-icon name="trophy" [size]="44" />
        </div>

        @if (season()?.name) {
          <p class="cup-champion-season">{{ season()?.name }}</p>
        }

        @if (isClubTeamsMode() && resolvedTeamChampionName()) {
          <div class="cup-champion-dual-label">
            {{ i18n.pick('Mistrz drużynowy', 'Team Champion') }}
          </div>
        }

        <h2 class="cup-champion-name">{{ resolvedChampionName() }}</h2>

        @if (resolvedPlayerChampionAlias()) {
          <div class="cup-champion-player-pill">
            <span aria-hidden="true">👑</span>
            <span>
              {{ i18n.pick('Mistrz graczy:', 'Player Champion:') }}
              <strong>{{ resolvedPlayerChampionAlias() }}</strong>
            </span>
          </div>
        }

        @if (!isReadOnly()) {
          <p class="cup-champion-hint">
            {{
              canFinish()
                ? i18n.pick(
                    'Finał został rozstrzygnięty. Możesz zamknąć overlay i zostawić puchar aktywny lub od razu go zakończyć.',
                    'The final is decided. You can close this banner and keep the cup active, or finish the cup now.'
                  )
                : i18n.pick('Finał rozstrzygnięty — gratulacje!', 'The cup final has been decided!')
            }}
          </p>

          <div class="cup-champion-actions">
            <button
              type="button"
              class="btn btn--secondary"
              [disabled]="finishing()"
              (click)="closeOut.emit()"
            >
              {{ i18n.pick('LEGANCKO, TEGO!', 'AWESOME!') }}
            </button>

            @if (canFinish()) {
              <button
                type="button"
                class="btn btn--primary"
                [disabled]="finishing()"
                (click)="onFinishCup()"
              >
                <app-spoda-icon name="check" [size]="16" />
                {{
                  finishing()
                    ? i18n.pick('Kończenie...', 'Finishing...')
                    : i18n.pick('ZAKOŃCZ PUCHAR', 'FINISH CUP')
                }}
              </button>
            }
          </div>
        }
      </div>
    </div>
  `,
  styles: [
    `
      .cup-champion-overlay {
        position: fixed;
        inset: 0;
        z-index: 1210;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        background: rgba(15, 23, 42, 0.74);
        backdrop-filter: blur(4px);
      }

      .cup-champion-canvas {
        position: fixed;
        inset: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
        z-index: 1211;
      }

      .cup-champion-card {
        position: relative;
        z-index: 1212;
        width: 100%;
        max-width: 460px;
        background: var(--card-bg);
        color: var(--text-dark);
        border-radius: 20px;
        border: 2px solid color-mix(in srgb, var(--beer-gold) 70%, var(--border-color));
        box-shadow: 0 24px 64px rgba(0, 0, 0, 0.42), 0 0 0 4px var(--beer-gold-soft);
        padding: 28px 24px 24px;
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
        gap: 14px;
      }

      .cup-champion-close-x {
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

      .cup-champion-eyebrow {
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

      :host-context([data-theme='dark']) .cup-champion-eyebrow {
        color: var(--beer-gold);
      }

      .cup-champion-trophy {
        width: 82px;
        height: 82px;
        border-radius: 22px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        background: var(--header-gradient);
        color: var(--beer-gold);
        box-shadow: 0 12px 28px rgba(53, 33, 16, 0.3);
        border: 1px solid color-mix(in srgb, var(--beer-gold) 55%, transparent);
      }

      .cup-champion-season {
        margin: 0;
        font-size: 0.85rem;
        font-weight: 700;
        color: var(--text-muted);
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }

      .cup-champion-name {
        margin: 0;
        font-size: 1.65rem;
        font-weight: 900;
        line-height: 1.2;
        color: var(--text-dark);
        word-break: break-word;
      }

      .cup-champion-dual-label {
        font-size: 0.72rem;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: var(--text-muted);
        margin-bottom: -8px;
      }

      .cup-champion-player-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 6px 12px;
        border-radius: 999px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        font-size: 0.85rem;
        color: var(--text-dark);
      }

      .cup-champion-hint {
        margin: 0;
        font-size: 0.88rem;
        line-height: 1.45;
        color: var(--text-muted);
      }

      .cup-champion-actions {
        width: 100%;
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 10px;
        margin-top: 4px;
      }
    `,
  ],
})
export class CupChampionBannerComponent implements AfterViewInit, OnDestroy {
  season = input<Season | null>(null);
  bracket = input<CupBracketResponse | null>(null);
  isReadOnly = input<boolean>(false);
  canFinish = input<boolean>(false);

  closeOut = output<void>();
  cupFinished = output<Season>();

  public i18n = inject(I18nService);
  private seasonService = inject(SeasonService);
  private confirmDialog = inject(ConfirmDialogService);
  private toast = inject(ToastService);
  private confetti = inject(ConfettiService);

  @ViewChild('confettiCanvas') canvasRef?: ElementRef<HTMLCanvasElement>;

  finishing = signal(false);

  isClubTeamsMode = computed(
    () =>
      (this.bracket()?.bracketMode || this.season()?.cupConfig?.bracketMode) === 'CLUB_TEAMS',
  );

  resolvedTeamChampionName = computed(
    () => this.bracket()?.championName || this.season()?.cupChampionName || null,
  );

  resolvedPlayerChampionAlias = computed(
    () =>
      this.bracket()?.cupPlayerChampionAlias ||
      this.season()?.cupPlayerChampionAlias ||
      null,
  );

  resolvedChampionName = computed(
    () =>
      this.resolvedTeamChampionName() ||
      this.resolvedPlayerChampionAlias() ||
      this.i18n.pick('Zwycięzca', 'Champion'),
  );

  ngAfterViewInit(): void {
    this.confetti.launchConfetti(this.canvasRef?.nativeElement);
  }

  ngOnDestroy(): void {
    this.confetti.stopConfetti();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (!this.finishing()) {
      this.closeOut.emit();
    }
  }

  async onFinishCup(): Promise<void> {
    const currentSeason = this.season();
    if (!currentSeason?.id || this.finishing() || this.isReadOnly() || !this.canFinish()) return;

    const ok = await this.confirmDialog.confirm({
      title: this.i18n.pick('Zakończyć puchar?', 'Finish cup?'),
      message: this.i18n.pick(
        'Po zakończeniu pucharu nie będzie można dodawać ani cofać meczów, a tabela końcowa zostanie zamknięta.',
        'Once finished, matches can no longer be added or undone and final standings will be locked.',
      ),
      confirmText: this.i18n.pick('Zakończ puchar', 'Finish cup'),
      variant: 'primary',
    });
    if (!ok) return;

    this.finishing.set(true);
    this.seasonService.finishSeason(currentSeason).subscribe({
      next: (updated) => {
        this.finishing.set(false);
        this.toast.show(this.i18n.pick('Puchar został zakończony.', 'Cup finished.'));
        this.cupFinished.emit(updated);
      },
      error: (err) => {
        this.finishing.set(false);
        this.toast.show(
          err?.error?.message || this.i18n.pick('Nie udało się zakończyć pucharu.', 'Failed to finish cup.'),
          'error',
        );
      },
    });
  }
}
