import { Component, HostListener, OnInit, inject, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AdminService } from '../../../core/services/admin.service';
import { CommonService } from '../../../core/services/common.service';
import { ToastService } from '../../../core/services/toast.service';
import { TEAM_TYPE_OPTIONS } from '../../../core/models/team.model';

@Component({
  selector: 'app-quick-team-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="modal-overlay" (click)="closeOut.emit()">
      <div
        class="modal-content modal-sm quick-team-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Dodaj brakującą drużynę"
        (click)="$event.stopPropagation()"
      >
        <div class="modal-header">
          <h3>⚽ Dodaj brakującą drużynę</h3>
          <button type="button" class="btn btn--icon" (click)="closeOut.emit()" aria-label="Zamknij">
            ✕
          </button>
        </div>

        <div class="modal-body quick-team-body">
          @if (errorMsg()) {
            <div class="modal-error-banner">{{ errorMsg() }}</div>
          }

          <div class="qt-field">
            <label>Nazwa drużyny *</label>
            <input
              type="text"
              [ngModel]="name()"
              (ngModelChange)="name.set($event)"
              placeholder="np. Wrexham AFC"
              maxlength="80"
            />
          </div>

          <div class="qt-row">
            <div class="qt-field">
              <label>Kategoria</label>
              <select [ngModel]="type()" (ngModelChange)="type.set(+$event)">
                @for (opt of typeOptions; track opt.code) {
                  <option [ngValue]="opt.code">{{ opt.label }}</option>
                }
              </select>
            </div>

            <div class="qt-field">
              <label>Alias w tej lidze (opcjonalnie)</label>
              <input
                type="text"
                [ngModel]="alias()"
                (ngModelChange)="alias.set($event)"
                placeholder="np. Smok z Walii"
                maxlength="50"
              />
            </div>
          </div>

          @if (type() === 0 || type() === 2) {
            <div class="qt-field">
              <label>Kraj klubu (opcjonalnie)</label>
              <input
                type="text"
                [ngModel]="country()"
                (ngModelChange)="country.set($event)"
                placeholder="np. Anglia, Hiszpania, Polska..."
                maxlength="80"
              />
            </div>
          }

          <div class="qt-field">
            <label>Link do logo (URL, opcjonalnie)</label>
            <input
              type="url"
              [ngModel]="logoUrl()"
              (ngModelChange)="logoUrl.set($event)"
              placeholder="https://..."
              maxlength="1024"
            />
            @if (commonService.isSafeImageUrl(logoUrl())) {
              <div class="qt-logo-preview">
                <img
                  [src]="logoUrl()"
                  (error)="commonService.onImageError($event)"
                  alt="Podgląd logo"
                />
                <span>Podgląd herbu</span>
              </div>
            }
          </div>

          <div class="qt-sliders">
            <div class="qt-sliders-head">
              <strong>Oszacowana siła (skala 1–10)</strong>
              <small>System automatycznie dobierze zakres do istniejących drużyn</small>
            </div>

            <label class="slider-row">
              <span>⚔️ Atak: <strong>{{ attackScale() }}/10</strong></span>
              <input
                type="range"
                min="1"
                max="10"
                [ngModel]="attackScale()"
                (ngModelChange)="attackScale.set(+$event)"
              />
            </label>

            <label class="slider-row">
              <span>🎯 Pomoc: <strong>{{ midfieldScale() }}/10</strong></span>
              <input
                type="range"
                min="1"
                max="10"
                [ngModel]="midfieldScale()"
                (ngModelChange)="midfieldScale.set(+$event)"
              />
            </label>

            <label class="slider-row">
              <span>🛡️ Obrona: <strong>{{ defenseScale() }}/10</strong></span>
              <input
                type="range"
                min="1"
                max="10"
                [ngModel]="defenseScale()"
                (ngModelChange)="defenseScale.set(+$event)"
              />
            </label>
          </div>
        </div>

        <div class="modal-actions" style="display: flex; justify-content: flex-end; gap: 10px; padding-top: 10px;">
          <button type="button" class="btn btn--secondary btn--sm" (click)="closeOut.emit()">
            Anuluj
          </button>
          <button
            type="button"
            class="btn btn--primary btn--sm"
            [disabled]="saving() || !name().trim()"
            (click)="submit()"
          >
            {{ saving() ? 'Dodawanie...' : 'Dodaj i wybierz' }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .quick-team-modal {
        max-width: 500px;
        width: 94%;
        max-height: 90vh;
        overflow-y: auto;
      }
      .quick-team-body {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .qt-row {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
        gap: 10px;
      }
      .qt-field {
        display: flex;
        flex-direction: column;
        gap: 5px;
      }
      .qt-field label {
        font-size: 0.8rem;
        font-weight: 700;
        color: var(--text-muted);
      }
      .qt-field input,
      .qt-field select {
        width: 100%;
        box-sizing: border-box;
        padding: 9px 11px;
        border-radius: 8px;
        border: 1px solid var(--border-color);
        background: var(--surface-bg);
        color: var(--text-dark);
        font-size: 0.9rem;
      }
      .qt-logo-preview {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 6px 10px;
        border-radius: 8px;
        background: var(--surface-bg);
        border: 1px dashed var(--border-color);
        font-size: 0.8rem;
        color: var(--text-muted);
      }
      .qt-logo-preview img {
        width: 34px;
        height: 34px;
        object-fit: contain;
        background: #fff;
        border-radius: 6px;
        padding: 2px;
      }
      .qt-sliders {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 12px;
        border-radius: 10px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
      }
      .qt-sliders-head {
        display: flex;
        flex-direction: column;
        gap: 2px;
        font-size: 0.84rem;
      }
      .qt-sliders-head small {
        font-size: 0.74rem;
        color: var(--text-muted);
      }
      .slider-row {
        display: flex;
        flex-direction: column;
        gap: 3px;
        font-size: 0.82rem;
      }
      .slider-row input[type='range'] {
        width: 100%;
        accent-color: var(--beer-gold);
      }
    `,
  ],
})
export class QuickTeamModalComponent implements OnInit {
  private adminService = inject(AdminService);
  private toast = inject(ToastService);
  public commonService = inject(CommonService);

  leagueId = input.required<string>();
  initialName = input<string>('');

  closeOut = output<void>();
  createdOut = output<any>();

  readonly typeOptions = TEAM_TYPE_OPTIONS;

  name = signal('');
  alias = signal('');
  type = signal<number>(0);
  country = signal('');
  logoUrl = signal('');
  attackScale = signal(7);
  midfieldScale = signal(7);
  defenseScale = signal(7);
  saving = signal(false);
  errorMsg = signal<string | null>(null);

  @HostListener('document:keydown.escape')
  onEscape() {
    this.closeOut.emit();
  }

  ngOnInit() {
    const initial = this.initialName().trim();
    if (initial) {
      this.name.set(initial);
    }
  }

  submit() {
    const cleanName = this.name().trim();
    if (!cleanName) {
      this.errorMsg.set('Podaj nazwę drużyny.');
      return;
    }

    this.errorMsg.set(null);
    this.saving.set(true);
    this.adminService
      .quickCreateTeamForLeague(this.leagueId(), {
        name: cleanName,
        alias: this.alias().trim() || null,
        type: this.type(),
        country: this.type() === 1 || this.type() === 3 ? null : this.country().trim() || null,
        logoUrl: this.logoUrl().trim() || null,
        attackScale: this.attackScale(),
        midfieldScale: this.midfieldScale(),
        defenseScale: this.defenseScale(),
      })
      .subscribe({
        next: (created) => {
          this.saving.set(false);
          this.toast.show(`Dodano drużynę: ${created.name}`);
          this.createdOut.emit(created);
        },
        error: (err) => {
          this.saving.set(false);
          this.errorMsg.set(err?.error?.message || 'Nie udało się dodać drużyny.');
        },
      });
  }
}
