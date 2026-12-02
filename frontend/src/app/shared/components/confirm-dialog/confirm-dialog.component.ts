import { Component, HostListener, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { I18nService } from '../../../core/services/i18n.service';

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (dialog.current(); as req) {
      <div
        class="confirm-overlay"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="req.title"
        (click)="dialog.respond(false)"
      >
        <div class="confirm-card animate-in" (click)="$event.stopPropagation()">
          <div class="confirm-head">
            <h3>{{ req.title }}</h3>
            <button
              type="button"
              class="btn btn--icon"
              aria-label="Zamknij"
              (click)="dialog.respond(false)"
            >
              ✕
            </button>
          </div>
          <p class="confirm-msg">{{ req.message }}</p>
          <div class="confirm-actions">
            <button type="button" class="btn btn--secondary" (click)="dialog.respond(false)">
              {{ req.cancelText || i18n.t('common.cancel') }}
            </button>
            <button
              type="button"
              class="btn"
              [class.btn--danger]="req.variant === 'danger'"
              [class.btn--primary]="req.variant !== 'danger'"
              (click)="dialog.respond(true)"
            >
              {{ req.confirmText || i18n.pick('Potwierdź', 'Confirm') }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .confirm-overlay {
        position: fixed;
        inset: 0;
        background: rgba(15, 10, 6, 0.58);
        backdrop-filter: blur(4px);
        z-index: 12000;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
      }

      .confirm-card {
        width: min(440px, 100%);
        background: var(--card-bg);
        color: var(--text-dark);
        border: 1px solid var(--border-color);
        border-radius: var(--radius-lg);
        box-shadow: var(--shadow-lg);
        padding: 20px;
      }

      .confirm-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 10px;

        h3 {
          margin: 0;
          font-size: 1.05rem;
          color: var(--heading-color);
        }
      }

      .confirm-msg {
        margin: 0 0 18px;
        font-size: 0.92rem;
        line-height: 1.5;
        color: var(--text-muted);
      }

      .confirm-actions {
        display: flex;
        justify-content: flex-end;
        gap: 10px;
      }
    `,
  ],
})
export class ConfirmDialogComponent {
  readonly dialog = inject(ConfirmDialogService);
  readonly i18n = inject(I18nService);

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.dialog.current()) {
      this.dialog.respond(false);
    }
  }
}
