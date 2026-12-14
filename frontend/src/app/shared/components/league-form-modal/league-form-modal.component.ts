import { CommonModule } from '@angular/common';
import { Component, HostListener, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { League } from '../../../core/models/league.model';
import { CommonService } from '../../../core/services/common.service';
import { I18nService } from '../../../core/services/i18n.service';
import { LeagueService } from '../../../core/services/league.service';
import { SpodaIconComponent } from '../spoda-icon/spoda-icon.component';

@Component({
  selector: 'app-league-form-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, SpodaIconComponent],
  template: `
    <div class="spoda-modal-overlay">
      <section
        class="spoda-modal-card spoda-modal-card--sm animate-in"
        role="dialog"
        aria-modal="true"
        aria-labelledby="leagueFormModalTitle"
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
                  ? i18n.pick('Zmień nazwę, logo lub widoczność ligi', 'Update name, logo, or league visibility')
                  : i18n.pick('Utwórz przestrzeń dla swojej grupy lub społeczności', 'Create a space for your group or community')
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

        <form (ngSubmit)="submit()" novalidate>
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
                  autocomplete="off"
                  autocorrect="off"
                  spellcheck="false"
                  class="spoda-control"
                  [class.spoda-control--error]="fieldErrors().name"
                  name="leagueName"
                  [ngModel]="name()"
                  (ngModelChange)="name.set($event); fieldErrors.update(e => ({ ...e, name: undefined }))"
                  [placeholder]="i18n.pick('np. Fifowa Śpoda', 'e.g. Friday League')"
                  maxlength="80"
                  autofocus
                />
                @if (fieldErrors().name) {
                  <span class="spoda-field-error">{{ fieldErrors().name }}</span>
                }
              </div>

              <div class="spoda-field spoda-field--full">
                <label class="spoda-label" for="leagueLogoUrlInput">{{ i18n.pick('Logo ligi (URL)', 'League logo (URL)') }}</label>
                <input
                  id="leagueLogoUrlInput"
                  type="url"
                  class="spoda-control"
                  [class.spoda-control--error]="fieldErrors().logoUrl"
                  name="leagueLogoUrl"
                  [ngModel]="logoUrl()"
                  (ngModelChange)="logoUrl.set($event); fieldErrors.update(e => ({ ...e, logoUrl: undefined }))"
                  [placeholder]="i18n.pick('https://... (opcjonalnie)', 'https://... (optional)')"
                  maxlength="1024"
                />
                @if (fieldErrors().logoUrl) {
                  <span class="spoda-field-error">{{ fieldErrors().logoUrl }}</span>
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

              <div class="spoda-field spoda-field--full">
                <span class="spoda-label">{{ i18n.pick('Widoczność', 'Visibility') }}</span>
                <div class="league-choice-cards">
                  <button
                    type="button"
                    class="league-choice-card"
                    [class.active]="visibility() === 'PRIVATE'"
                    (click)="visibility.set('PRIVATE')"
                  >
                    <div class="league-choice-card-head">
                      <app-spoda-icon name="lock" [size]="15" />
                      <strong>{{ i18n.pick('Prywatna', 'Private') }}</strong>
                    </div>
                    <span>{{ i18n.pick('Dostęp przez kod lub zaproszenie', 'Access via code or invite') }}</span>
                  </button>

                  <button
                    type="button"
                    class="league-choice-card"
                    [class.active]="visibility() === 'PUBLIC'"
                    (click)="visibility.set('PUBLIC')"
                  >
                    <div class="league-choice-card-head">
                      <app-spoda-icon name="globe" [size]="15" />
                      <strong>{{ i18n.pick('Publiczna', 'Public') }}</strong>
                    </div>
                    <span>{{ i18n.pick('Widoczna dla wszystkich', 'Visible to everyone') }}</span>
                  </button>
                </div>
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
              [disabled]="saving()"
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

    .league-choice-cards {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }

    .league-choice-card {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      justify-content: flex-start;
      gap: 4px;
      min-width: 0;
      padding: 9px 11px;
      border-radius: 11px;
      border: 1px solid var(--border-color);
      background: var(--surface-bg);
      color: var(--text-dark);
      text-align: left;
      cursor: pointer;
      transition: border-color 0.16s ease, background-color 0.16s ease, box-shadow 0.16s ease;

      span {
        font-size: 0.73rem;
        line-height: 1.32;
        color: var(--text-muted);
      }

      &:hover {
        border-color: color-mix(in srgb, var(--beer-gold) 55%, var(--border-color));
      }

      &.active {
        background: color-mix(in srgb, var(--beer-gold) 13%, var(--card-bg));
        border-color: var(--beer-gold);
        box-shadow: 0 0 0 1px var(--beer-gold);
      }

      @media (max-width: 420px) {
        padding: 8px 9px;

        span {
          font-size: 0.69rem;
        }
      }
    }

    .league-choice-card-head {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--heading-color);

      strong {
        font-size: 0.85rem;
        line-height: 1.25;
      }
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
  saving = signal(false);
  error = signal<string | null>(null);
  fieldErrors = signal<{ name?: string; logoUrl?: string }>({});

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
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeOut.emit();
  }

  submit(): void {
    if (this.saving()) return;

    const trimmedName = this.name().trim();
    const trimmedLogo = this.logoUrl().trim();
    const errors: { name?: string; logoUrl?: string } = {};

    if (trimmedName.length < 3) {
      errors.name = this.i18n.pick(
        'Nazwa ligi musi mieć co najmniej 3 znaki.',
        'League name must be at least 3 characters.',
      );
    }
    if (trimmedLogo && !this.isValidHttpLogoUrl()) {
      errors.logoUrl = this.i18n.pick(
        'Podaj prawidłowy adres URL zaczynający się od https:// lub http://',
        'Enter a valid URL starting with https:// or http://',
      );
    }

    this.fieldErrors.set(errors);
    if (Object.keys(errors).length > 0) {
      this.error.set(null);
      setTimeout(() => {
        document.querySelector('.spoda-modal-body .spoda-control--error')?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }, 20);
      return;
    }

    this.error.set(null);
    this.saving.set(true);

    const payload: Partial<League> = {
      name: trimmedName,
      description: this.description().trim(),
      logoUrl: trimmedLogo,
      visibility: this.visibility(),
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
