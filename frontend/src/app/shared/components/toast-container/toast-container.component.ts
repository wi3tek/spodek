import { Component, inject } from '@angular/core';
import { ToastService } from '../../../core/services/toast.service';
import { SpodaIconComponent } from '../spoda-icon/spoda-icon.component';

@Component({
  selector: 'app-toast-container',
  standalone: true,
  imports: [SpodaIconComponent],
  template: `
    <div class="toast-stack" aria-live="polite">
      @for (t of toastService.toasts(); track t.id) {
        <div
          class="toast-item"
          [class.toast-error]="t.type === 'error'"
          [class.toast-info]="t.type === 'info'"
          role="status"
          (click)="toastService.dismiss(t.id)"
        >
          <span class="toast-badge-icon" aria-hidden="true">
            <app-spoda-icon
              [name]="t.type === 'error' ? 'alert' : (t.type === 'info' ? 'info' : 'check')"
              [size]="14"
            />
          </span>
          <span class="toast-text">{{ t.text }}</span>
          <button
            type="button"
            class="toast-close-btn"
            (click)="$event.stopPropagation(); toastService.dismiss(t.id)"
            aria-label="Zamknij powiadomienie"
          >
            <app-spoda-icon name="x" [size]="12" />
          </button>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .toast-stack {
        position: fixed;
        top: 74px;
        right: 16px;
        z-index: 12000;
        display: flex;
        flex-direction: column;
        gap: 8px;
        max-width: min(380px, calc(100vw - 24px));
        pointer-events: none;
      }

      @media (max-width: 768px) {
        .toast-stack {
          top: calc(env(safe-area-inset-top, 0px) + 64px);
          left: 12px;
          right: 12px;
          max-width: none;
          align-items: center;
        }
      }

      .toast-item {
        pointer-events: auto;
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        background: color-mix(in srgb, var(--card-bg, #14221a) 94%, #000000);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        color: var(--heading-color, #f8fafc);
        padding: 10px 12px;
        border-radius: 12px;
        font-size: 0.84rem;
        font-weight: 700;
        line-height: 1.35;
        border: 1px solid color-mix(in srgb, var(--beer-gold, #f59e0b) 42%, var(--border-color, rgba(255, 255, 255, 0.14)));
        border-left: 3.5px solid var(--beer-gold, #f59e0b);
        box-shadow: 0 10px 26px rgba(0, 0, 0, 0.32), 0 2px 6px rgba(0, 0, 0, 0.18);
        cursor: pointer;
        animation: toastSlideDown 0.2s cubic-bezier(0.22, 1, 0.36, 1);
        transition: transform 0.14s ease, border-color 0.14s ease;

        &:hover {
          transform: translateY(-1px);
        }
      }

      .toast-badge-icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 24px;
        height: 24px;
        border-radius: 8px;
        flex-shrink: 0;
        background: color-mix(in srgb, var(--beer-gold, #f59e0b) 18%, transparent);
        color: var(--beer-gold, #f59e0b);
      }

      .toast-text {
        flex: 1;
        min-width: 0;
        word-break: break-word;
      }

      .toast-close-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 22px;
        height: 22px;
        padding: 0;
        border: none;
        border-radius: 6px;
        background: transparent;
        color: var(--text-muted, #94a3b8);
        flex-shrink: 0;
        cursor: pointer;

        &:hover {
          background: color-mix(in srgb, var(--text-muted, #94a3b8) 16%, transparent);
          color: var(--heading-color, #f8fafc);
        }
      }

      .toast-item.toast-error {
        border-color: rgba(239, 68, 68, 0.45);
        border-left-color: #ef4444;

        .toast-badge-icon {
          background: rgba(239, 68, 68, 0.18);
          color: #f87171;
        }
      }

      .toast-item.toast-info {
        border-color: rgba(56, 189, 248, 0.42);
        border-left-color: #38bdf8;

        .toast-badge-icon {
          background: rgba(56, 189, 248, 0.16);
          color: #38bdf8;
        }
      }

      @keyframes toastSlideDown {
        from {
          opacity: 0;
          transform: translateY(-10px) scale(0.98);
        }
        to {
          opacity: 1;
          transform: translateY(0) scale(1);
        }
      }
    `,
  ],
})
export class ToastContainerComponent {
  public toastService = inject(ToastService);
}
