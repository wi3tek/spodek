import { Component, HostListener, OnInit, inject, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AdminService } from '../../../core/services/admin.service';
import { CommonService } from '../../../core/services/common.service';
import { ToastService } from '../../../core/services/toast.service';
import { I18nService } from '../../../core/services/i18n.service';
import { TEAM_TYPE_OPTIONS } from '../../../core/models/team.model';

import { SpodaIconComponent } from '../spoda-icon/spoda-icon.component';
import { InfoTooltipComponent } from '../info-tooltip/info-tooltip.component';

@Component({
  selector: 'app-quick-team-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, SpodaIconComponent, InfoTooltipComponent],
  template: `
    <div class="spoda-modal-overlay">
      <div
        class="spoda-modal-card spoda-modal-card--sm animate-in"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="i18n.pick('Dodaj brakującą drużynę', 'Add missing team')"
      >
        <div class="spoda-modal-header">
          <h3><app-spoda-icon name="football" [size]="18" /> {{ i18n.pick('Dodaj brakującą drużynę', 'Add missing team') }}</h3>
          <button type="button" class="btn btn--icon" (click)="closeOut.emit()" [attr.aria-label]="i18n.t('common.close')">
            <app-spoda-icon name="x" [size]="16" />
          </button>
        </div>

        <div class="spoda-modal-body quick-team-body">
          @if (errorMsg()) {
            <div class="modal-error-banner">{{ errorMsg() }}</div>
          }

          <div class="spoda-form-grid">
            <div class="spoda-field spoda-field--full">
              <label class="spoda-label">{{ i18n.pick('Nazwa drużyny *', 'Team name *') }}</label>
              <input
                type="text"
                class="spoda-control"
                [class.spoda-control--error]="!!nameError()"
                [ngModel]="name()"
                (ngModelChange)="onNameChange($event)"
                placeholder="np. Wrexham AFC"
                maxlength="80"
              />
              @if (nameError()) {
                <span class="spoda-field-error">{{ nameError() }}</span>
              }
            </div>

            <div class="spoda-field">
              <label class="spoda-label">{{ i18n.pick('Kategoria', 'Category') }}</label>
              <select class="spoda-control" [ngModel]="type()" (ngModelChange)="type.set(+$event)">
                @for (opt of typeOptions; track opt.code) {
                  <option [ngValue]="opt.code">{{ opt.code === 1 || opt.code === 3 ? i18n.pick(opt.label, 'National team') : i18n.pick(opt.label, 'Club') }}</option>
                }
              </select>
            </div>

            <div class="spoda-field">
              <label class="spoda-label">{{ i18n.pick('Nazwa w lidze (opcjonalnie)', 'League name (optional)') }}</label>
              <input
                type="text"
                class="spoda-control"
                [ngModel]="alias()"
                (ngModelChange)="alias.set($event)"
                [placeholder]="i18n.pick('np. Smok z Walii', 'e.g. Red Dragons')"
                maxlength="50"
              />
            </div>

            @if (type() === 0 || type() === 2) {
              <div class="spoda-field spoda-field--full">
                <label class="spoda-label">{{ i18n.pick('Kraj klubu (opcjonalnie)', 'Club country (optional)') }}</label>
                <input
                  type="text"
                  class="spoda-control"
                  [ngModel]="country()"
                  (ngModelChange)="country.set($event)"
                  [placeholder]="i18n.pick('np. Anglia, Hiszpania, Polska...', 'e.g. England, Spain, Poland...')"
                  maxlength="80"
                />
              </div>
            }

            <div class="spoda-field spoda-field--full">
              <label class="spoda-label">{{ i18n.pick('Link do logo (URL, opcjonalnie)', 'Logo URL (optional)') }}</label>
              <input
                type="url"
                class="spoda-control"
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
                    alt="Logo preview"
                  />
                  <span>{{ i18n.pick('Podgląd herbu', 'Crest preview') }}</span>
                </div>
              }
            </div>
          </div>

          <div class="qt-sliders">
            <div class="qt-sliders-head">
              <strong class="qt-sliders-title">
                {{ i18n.pick('Oszacowana siła (skala 1–10)', 'Estimated rating (1–10 scale)') }}
                <app-info-tooltip
                  [text]="i18n.pick('Służy wyłącznie do podziału klubów na koszyki i rozstawienia w pucharze.', 'Used only to seed clubs into pots and cup brackets.')"
                  [size]="14"
                />
              </strong>
              <small>{{ i18n.pick('System automatycznie dobierze zakres do istniejących drużyn', 'System will scale attributes to match existing teams') }}</small>
            </div>

            <label class="slider-row">
              <span class="slider-label"><app-spoda-icon name="flame" [size]="14" /> {{ i18n.pick('Atak:', 'Attack:') }} <strong>{{ attackScale() }}/10</strong></span>
              <input
                type="range"
                min="1"
                max="10"
                [ngModel]="attackScale()"
                (ngModelChange)="attackScale.set(+$event)"
              />
            </label>

            <label class="slider-row">
              <span class="slider-label"><app-spoda-icon name="target" [size]="14" /> {{ i18n.pick('Pomoc:', 'Midfield:') }} <strong>{{ midfieldScale() }}/10</strong></span>
              <input
                type="range"
                min="1"
                max="10"
                [ngModel]="midfieldScale()"
                (ngModelChange)="midfieldScale.set(+$event)"
              />
            </label>

            <label class="slider-row">
              <span class="slider-label"><app-spoda-icon name="shield" [size]="14" /> {{ i18n.pick('Obrona:', 'Defense:') }} <strong>{{ defenseScale() }}/10</strong></span>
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

        <div class="spoda-modal-footer">
          <button type="button" class="btn btn--secondary btn--sm" (click)="closeOut.emit()">
            {{ i18n.t('common.cancel') }}
          </button>
          <button
            type="button"
            class="btn btn--primary btn--sm"
            [disabled]="saving()"
            (click)="submit()"
          >
            {{ saving() ? i18n.pick('Dodawanie...', 'Adding...') : i18n.pick('Dodaj i wybierz', 'Add & select') }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .quick-team-body {
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .qt-logo-preview {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-top: 4px;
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
        gap: 10px;
        padding: 12px;
        border-radius: 10px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        color: var(--text-dark);
      }
      .qt-sliders-head {
        display: flex;
        flex-direction: column;
        gap: 3px;
        font-size: 0.84rem;
      }
      .qt-sliders-title {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        color: var(--text-dark);
      }
      .qt-sliders-head small {
        font-size: 0.74rem;
        color: var(--text-muted);
      }
      .slider-row {
        display: flex;
        flex-direction: column;
        gap: 4px;
        font-size: 0.82rem;
        color: var(--text-dark);
      }
      .slider-label {
        display: inline-flex;
        align-items: center;
        gap: 6px;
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
  public i18n = inject(I18nService);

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
  nameError = signal<string | null>(null);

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

  onNameChange(value: string) {
    this.name.set(value);
    if (value.trim()) {
      this.nameError.set(null);
    }
  }

  submit() {
    const cleanName = this.name().trim();
    if (!cleanName) {
      this.nameError.set(this.i18n.pick('Podaj nazwę drużyny.', 'Enter team name.'));
      return;
    }

    this.nameError.set(null);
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
          this.toast.show(`${this.i18n.pick('Dodano drużynę:', 'Added team:')} ${created.name}`);
          this.createdOut.emit(created);
        },
        error: (err) => {
          this.saving.set(false);
          this.errorMsg.set(err?.error?.message || this.i18n.pick('Nie udało się dodać drużyny.', 'Failed to add team.'));
        },
      });
  }
}
