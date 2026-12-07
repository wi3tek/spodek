import { CommonModule } from '@angular/common';
import { Component, HostListener, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { League, LeagueMatchFormat } from '../../../core/models/league.model';
import { CommonService } from '../../../core/services/common.service';
import { I18nService } from '../../../core/services/i18n.service';
import { LeagueService } from '../../../core/services/league.service';
import { SpodaIconComponent } from '../spoda-icon/spoda-icon.component';

@Component({
  selector: 'app-league-form-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, SpodaIconComponent],
  template: `
    <div class="spoda-modal-overlay" (click)="closeOut.emit()">
      <section
        class="spoda-modal-card spoda-modal-card--sm animate-in"
        role="dialog"
        aria-modal="true"
        aria-labelledby="leagueFormModalTitle"
        (click)="$event.stopPropagation()"
      >
        <div class="spoda-modal-header">
          <div>
            <h3 id="leagueFormModalTitle">
              <app-spoda-icon [name]="isEdit() ? 'settings' : 'stadium'" [size]="18" />
              {{ isEdit() ? i18n.pick('Edytuj ligę', 'Edit league') : i18n.pick('Nowa liga', 'New league') }}
            </h3>
            <p class="spoda-hint" style="margin: 2px 0 0;">
              {{
                isEdit()
                  ? i18n.pick('Zmień nazwę, logo, widoczność lub format rozgrywek', 'Update name, logo, visibility, or match format')
                  : i18n.pick('Utwórz przestrzeń dla swojej grupy lub turnieju', 'Create a space for your group or tournament')
              }}
            </p>
          </div>
          <button
            type="button"
            class="btn btn--icon"
            (click)="closeOut.emit()"
            [attr.aria-label]="i18n.t('common.close')"
          >
            <app-spoda-icon name="x" [size]="16" />
          </button>
        </div>

        <form (ngSubmit)="submit()">
          <div class="spoda-modal-body">
            @if (error()) {
              <div class="league-modal-error">{{ error() }}</div>
            }

            <div class="spoda-form-grid">
              <div class="spoda-field spoda-field--full">
                <label class="spoda-label" for="leagueNameInput">{{ i18n.pick('Nazwa ligi *', 'League name *') }}</label>
                <input
                  id="leagueNameInput"
                  type="text"
                  class="spoda-control"
                  name="leagueName"
                  [ngModel]="name()"
                  (ngModelChange)="name.set($event)"
                  [placeholder]="i18n.pick('np. Fifowa Śpoda', 'e.g. Friday League')"
                  minlength="3"
                  maxlength="80"
                  required
                  autofocus
                />
              </div>

              <div class="spoda-field">
                <label class="spoda-label" for="leagueVisibilitySelect">{{ i18n.pick('Widoczność', 'Visibility') }}</label>
                <select
                  id="leagueVisibilitySelect"
                  class="spoda-control"
                  name="leagueVisibility"
                  [ngModel]="visibility()"
                  (ngModelChange)="visibility.set($event)"
                >
                  <option value="PRIVATE">{{ i18n.pick('Prywatna (zaproszenie / kod)', 'Private (invite / code)') }}</option>
                  <option value="PUBLIC">{{ i18n.pick('Publiczna (dla wszystkich)', 'Public (everyone)') }}</option>
                </select>
              </div>

              <div class="spoda-field">
                <label class="spoda-label" for="leagueFormatSelect">{{ i18n.pick('Format rozgrywek', 'Match format') }}</label>
                <select
                  id="leagueFormatSelect"
                  class="spoda-control"
                  name="leagueMatchFormat"
                  [ngModel]="matchFormat()"
                  (ngModelChange)="matchFormat.set($event)"
                >
                  <option value="ONE_VS_ONE">1v1</option>
                  <option value="TWO_VS_TWO">2v2</option>
                  <option value="MIXED">{{ i18n.pick('Mieszany', 'Mixed') }}</option>
                </select>
              </div>

              <div class="spoda-field spoda-field--full">
                <label class="spoda-label" for="leagueLogoUrlInput">{{ i18n.pick('Logo ligi (URL)', 'League logo (URL)') }}</label>
                <input
                  id="leagueLogoUrlInput"
                  type="url"
                  class="spoda-control"
                  name="leagueLogoUrl"
                  [ngModel]="logoUrl()"
                  (ngModelChange)="logoUrl.set($event)"
                  [placeholder]="i18n.pick('https://... (opcjonalnie)', 'https://... (optional)')"
                  maxlength="1024"
                />
                @if (logoUrl().trim() && !isValidHttpLogoUrl()) {
                  <span class="league-modal-field-error">
                    {{ i18n.pick('Podaj prawidłowy adres URL zaczynający się od https:// lub http://', 'Enter a valid URL starting with https:// or http://') }}
                  </span>
                }
              </div>

              @if (isValidHttpLogoUrl()) {
                <div class="spoda-field spoda-field--full">
                  <div class="league-logo-preview">
                    <span class="spoda-hint">{{ i18n.pick('Podgląd loga:', 'Logo preview:') }}</span>
                    <div class="league-logo-preview__box">
                      <img [src]="logoUrl().trim()" (error)="commonService.onImageError($event)" alt="League logo preview" />
                    </div>
                  </div>
                </div>
              }

              <div class="spoda-field spoda-field--full">
                <label class="spoda-label" for="leagueDescInput">{{ i18n.pick('Opis (opcjonalnie)', 'Description (optional)') }}</label>
                <textarea
                  id="leagueDescInput"
                  class="spoda-control"
                  name="leagueDescription"
                  rows="2"
                  maxlength="500"
                  [ngModel]="description()"
                  (ngModelChange)="description.set($event)"
                  [placeholder]="i18n.pick('Krótki opis ligi lub zasad...', 'Short league description...')"
                ></textarea>
              </div>
            </div>
          </div>

          <div class="spoda-modal-footer">
            <button type="button" class="btn btn--secondary btn--sm" (click)="closeOut.emit()">
              {{ i18n.t('common.cancel') }}
            </button>
            <button
              type="submit"
              class="btn btn--primary btn--sm"
              [disabled]="saving() || name().trim().length < 3 || (!!logoUrl().trim() && !isValidHttpLogoUrl())"
            >
              <app-spoda-icon [name]="isEdit() ? 'check' : 'plus'" [size]="14" />
              {{
                saving()
                  ? i18n.pick('Zapisywanie...', 'Saving...')
                  : (isEdit() ? i18n.t('common.save') : i18n.pick('Utwórz ligę', 'Create league'))
              }}
            </button>
          </div>
        </form>
      </section>
    </div>
  `,
  styles: [`
    .league-modal-error {
      padding: 10px 12px;
      border-radius: 10px;
      background: rgba(220, 38, 38, 0.1);
      border: 1px solid rgba(220, 38, 38, 0.3);
      color: #dc2626;
      font-size: 0.85rem;
      font-weight: 600;
    }

    .league-modal-field-error {
      display: block;
      margin-top: 4px;
      color: #dc2626;
      font-size: 0.78rem;
      font-weight: 600;
    }

    .league-logo-preview {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .league-logo-preview__box {
      width: 48px;
      height: 48px;
      border-radius: 12px;
      border: 1px solid var(--border-color);
      background: var(--surface-bg);
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;

      img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }
    }
  `],
})
export class LeagueFormModalComponent implements OnInit {
  private leagueService = inject(LeagueService);
  public commonService = inject(CommonService);
  public i18n = inject(I18nService);

  league = input<League | null>(null);
  closeOut = output<void>();
  savedOut = output<League>();

  isEdit = computed(() => Boolean(this.league()?.id));

  name = signal('');
  description = signal('');
  logoUrl = signal('');
  visibility = signal<'PRIVATE' | 'PUBLIC'>('PRIVATE');
  matchFormat = signal<LeagueMatchFormat>('TWO_VS_TWO');
  saving = signal(false);
  error = signal<string | null>(null);

  isValidHttpLogoUrl = computed(() => {
    const trimmed = this.logoUrl().trim();
    if (!trimmed) return false;
    return /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(trimmed) && this.commonService.isSafeImageUrl(trimmed);
  });

  ngOnInit(): void {
    const current = this.league();
    if (current) {
      this.name.set(current.name ?? '');
      this.description.set(current.description ?? '');
      this.logoUrl.set(current.logoUrl ?? '');
      this.visibility.set(current.visibility === 'PUBLIC' ? 'PUBLIC' : 'PRIVATE');
      this.matchFormat.set(current.matchFormat ?? 'TWO_VS_TWO');
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeOut.emit();
  }

  submit(): void {
    const trimmedName = this.name().trim();
    if (trimmedName.length < 3) {
      this.error.set(this.i18n.pick('Nazwa ligi musi mieć co najmniej 3 znaki.', 'League name must be at least 3 characters.'));
      return;
    }

    const trimmedLogo = this.logoUrl().trim();
    if (trimmedLogo && !this.isValidHttpLogoUrl()) {
      this.error.set(this.i18n.pick('Nieprawidłowy adres URL loga ligi.', 'Invalid league logo URL.'));
      return;
    }

    this.error.set(null);
    this.saving.set(true);

    const payload: Partial<League> = {
      name: trimmedName,
      description: this.description().trim(),
      logoUrl: trimmedLogo,
      visibility: this.visibility(),
      matchFormat: this.matchFormat(),
    };

    const current = this.league();
    const request$ = current?.id
      ? this.leagueService.updateLeague(current.id, payload)
      : this.leagueService.createLeague(payload);

    request$.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.savedOut.emit(saved);
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(
          err?.error?.message ||
            (this.isEdit()
              ? this.i18n.pick('Nie udało się zapisać zmian ligi.', 'Failed to save league changes.')
              : this.i18n.pick('Nie udało się utworzyć ligi.', 'Failed to create league.')),
        );
      },
    });
  }
}
