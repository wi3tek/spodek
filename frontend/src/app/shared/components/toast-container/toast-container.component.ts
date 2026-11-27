import { Component, inject } from '@angular/core';
import { ToastService } from '../../../core/services/toast.service';

@Component({
  selector: 'app-toast-container',
  standalone: true,
  template: `
    <div class="toast-stack" aria-live="polite">
      @for (t of toastService.toasts(); track t.id) {
        <div
          class="toast-item"
          [class.toast-error]="t.type === 'error'"
          [class.toast-info]="t.type === 'info'"
          (click)="toastService.dismiss(t.id)"
        >
          <span>{{ t.text }}</span>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .toast-stack {
        position: fixed;
        top: 84px;
        right: 16px;
        z-index: 12000;
        display: flex;
        flex-direction: column;
        gap: 8px;
        max-width: min(360px, calc(100vw - 32px));
        pointer-events: none;
      }
      @media (max-width: 768px) {
        .toast-stack {
          top: auto;
          bottom: 76px;
          left: 16px;
          right: 16px;
          max-width: none;
        }
      }
      .toast-item {
        pointer-events: auto;
        background: var(--primary-brown, #4a3427);
        color: #fff;
        padding: 10px 14px;
        border-radius: 10px;
        font-size: 0.9rem;
        font-weight: 700;
        box-shadow: 0 8px 20px rgba(0, 0, 0, 0.2);
        cursor: pointer;
        border-left: 4px solid var(--beer-gold, #f59e0b);
      }
      .toast-item.toast-error {
        background: #991b1b;
        border-left-color: #fecaca;
      }
      .toast-item.toast-info {
        background: #1e293b;
        border-left-color: #38bdf8;
      }
    `,
  ],
})
export class ToastContainerComponent {
  public toastService = inject(ToastService);
}
