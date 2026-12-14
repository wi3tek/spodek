import { CommonModule } from '@angular/common';
import { Component, HostListener, inject, output } from '@angular/core';
import { I18nService } from '../../../core/services/i18n.service';
import { SpodaIconComponent } from '../spoda-icon/spoda-icon.component';

@Component({
  selector: 'app-elo-how-to-modal',
  standalone: true,
  imports: [CommonModule, SpodaIconComponent],
  template: `
    <div class="spoda-modal-overlay" (click)="closeOut.emit()">
      <div
        class="spoda-modal-card animate-in"
        style="max-width: 640px; width: min(94vw, 640px);"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="i18n.pick('Jak działa ranking ELO?', 'How does the ELO rating work?')"
        (click)="$event.stopPropagation()"
      >
        <div class="spoda-modal-header">
          <h3>
            <app-spoda-icon name="sliders" [size]="18" />
            {{ i18n.pick('Jak działa ranking ELO?', 'How does ELO work?') }}
          </h3>
          <button
            type="button"
            class="btn btn--icon"
            (click)="closeOut.emit()"
            [attr.aria-label]="i18n.t('common.close')"
          >
            <app-spoda-icon name="x" [size]="16" />
          </button>
        </div>

        <div class="spoda-modal-body elo-help-body">
          <div class="elo-help-card">
            <h4>{{ i18n.pick('1. Adaptacyjne K (czułość zmian wg stażu)', '1. Adaptive K (experience-based sensitivity)') }}</h4>
            <p>
              {{
                i18n.pick(
                  'Każdy gracz startuje z poziomu 1000 pkt. Im więcej ukończonych meczów w danym formacie w lidze, tym stabilniejszy ranking:',
                  'Every player starts at 1000 pts. The more finished matches played in a given format in the league, the more stable the rating:'
                )
              }}
            </p>
            <ul class="elo-k-list">
              <li>
                <strong>&lt; 10</strong> {{ i18n.pick('meczów', 'matches') }} → <code>K = 40</code>
                <span class="elo-k-note">{{ i18n.pick('(faza kalibracji)', '(calibration phase)') }}</span>
              </li>
              <li>
                <strong>10–24</strong> {{ i18n.pick('meczów', 'matches') }} → <code>K = 28</code>
              </li>
              <li>
                <strong>25–99</strong> {{ i18n.pick('meczów', 'matches') }} → <code>K = 18</code>
              </li>
              <li>
                <strong>&ge; 100</strong> {{ i18n.pick('meczów', 'matches') }} → <code>K = 15</code>
              </li>
            </ul>
          </div>

          <div class="elo-help-card">
            <h4>{{ i18n.pick('2. Oznaczenie "?" przy ELO (< 10 meczów)', '2. "?" badge next to ELO (< 10 matches)') }}</h4>
            <p>
              {{
                i18n.pick(
                  'Symbol "?" przy wyniku ELO oznacza ranking w trakcie kalibracji — gracz rozegrał mniej niż 10 ukończonych meczów w danym formacie. Kliknij lub najedź na "?", aby zobaczyć postęp (np. X/10 meczów).',
                  'A "?" next to an ELO value means the rating is still calibrating — the player has fewer than 10 finished matches in that format. Click or hover "?" to see progress (e.g. X/10 matches).'
                )
              }}
            </p>
          </div>

          <div class="elo-help-card">
            <h4>{{ i18n.pick('3. Re-kalibracja po długiej przerwie (>= 180 dni)', '3. Re-calibration after a long break (>= 180 days)') }}</h4>
            <p>
              {{
                i18n.pick(
                  'Jeśli od poprzedniego ukończonego meczu gracza w tym formacie minęło co najmniej 180 dni, ranking nie jest ścinany przed meczem, ale przez 5 kolejnych meczów gracz otrzymuje wyższą czułość K = max(K_stażowe, 30), aby szybciej wrócić do aktualnego poziomu. Rywale punktują normalnie bez tłumienia.',
                  'If at least 180 days have passed since the player\'s previous finished match in this format, no pre-match points are deducted, and for the next 5 matches their sensitivity rises to K = max(tenure_K, 30) to re-adjust faster. Opponents gain/lose points normally without damping.'
                )
              }}
            </p>
          </div>

          <div class="elo-help-card">
            <h4>{{ i18n.pick('4. Osobny ranking 1v1 i 2v2', '4. Separate 1v1 and 2v2 ratings') }}</h4>
            <p>
              {{
                i18n.pick(
                  'Ranking ELO, liczba meczów do kalibracji i historia przerw są liczone całkowicie osobno dla formatu 1v1 oraz 2v2 w każdej lidze.',
                  'ELO rating, calibration match counts, and break history are tracked completely separately for 1v1 and 2v2 formats in each league.'
                )
              }}
            </p>
          </div>

          <div class="elo-help-card elo-help-card--example">
            <h4>{{ i18n.pick('5. Przykład liczbowy meczu 2v2 (wynik 3:1)', '5. Worked 2v2 match example (score 3:1)') }}</h4>
            <p>
              {{
                i18n.pick(
                  'Drużyna A (średnio 1000 ELO: Gracz A1 z 6 meczami K=40 oraz Gracz A2 z 40 meczami K=18) pokonuje 3:1 Drużynę B (średnio 1000 ELO, obaj K=18):',
                  'Team A (avg 1000 ELO: Player A1 with 6 matches K=40 and Player A2 with 40 matches K=18) beats Team B 3:1 (avg 1000 ELO, both K=18):'
                )
              }}
            </p>
            <ul class="elo-example-steps">
              <li>
                {{
                  i18n.pick(
                    'Równe średnie ELO (1000 vs 1000) → oczekiwany wynik E = 0.50 (50% szans).',
                    'Equal average ELO (1000 vs 1000) → expected score E = 0.50 (50% chance).'
                  )
                }}
              </li>
              <li>
                {{
                  i18n.pick(
                    'Wygrana różnicą 2 goli → wynik S = 1.0, mnożnik bramkowy G = 1.5.',
                    'Win by 2 goals → actual score S = 1.0, goal multiplier G = 1.5.'
                  )
                }}
              </li>
              <li>
                <strong>{{ i18n.pick('Gracz A1 (K=40):', 'Player A1 (K=40):') }}</strong>
                <code>40 × 1.5 × (1.0 − 0.50) = +30 pkt</code> → <strong>1030</strong>
              </li>
              <li>
                <strong>{{ i18n.pick('Gracz A2 (K=18):', 'Player A2 (K=18):') }}</strong>
                <code>18 × 1.5 × (1.0 − 0.50) = +14 pkt</code> → <strong>1014</strong>
              </li>
              <li>
                <strong>{{ i18n.pick('Drużyna B (K=18):', 'Team B (K=18):') }}</strong>
                <code>18 × 1.5 × (0.0 − 0.50) = −14 pkt</code> → <strong>986</strong>
              </li>
            </ul>
          </div>
        </div>

        <div class="spoda-modal-footer">
          <button type="button" class="btn btn--primary btn--sm" (click)="closeOut.emit()">
            {{ i18n.pick('Rozumiem', 'Got it') }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .elo-help-body {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .elo-help-card {
        padding: 11px 13px;
        border-radius: 10px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);

        h4 {
          margin: 0 0 5px;
          font-size: 0.9rem;
          color: var(--heading-color);
        }

        p {
          margin: 0;
          font-size: 0.82rem;
          line-height: 1.48;
          color: var(--text-dark);
        }

        &--example {
          border-color: color-mix(in srgb, var(--beer-gold) 45%, var(--border-color));
          background: color-mix(in srgb, var(--beer-gold-soft) 45%, var(--surface-bg));
        }
      }

      .elo-k-list,
      .elo-example-steps {
        margin: 7px 0 0;
        padding-left: 18px;
        display: flex;
        flex-direction: column;
        gap: 4px;
        font-size: 0.81rem;
        line-height: 1.42;
        color: var(--text-dark);

        code {
          font-weight: 700;
          color: var(--heading-color);
        }
      }

      .elo-k-note {
        color: var(--text-muted);
        font-size: 0.77rem;
      }
    `,
  ],
})
export class EloHowToModalComponent {
  public readonly i18n = inject(I18nService);
  readonly closeOut = output<void>();

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeOut.emit();
  }
}
