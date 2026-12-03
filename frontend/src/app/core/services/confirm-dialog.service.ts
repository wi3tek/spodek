import { Injectable, inject, signal } from '@angular/core';
import { I18nService } from './i18n.service';

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'primary';
}

interface PendingConfirm extends ConfirmDialogOptions {
  resolve: (accepted: boolean) => void;
}

@Injectable({ providedIn: 'root' })
export class ConfirmDialogService {
  private readonly i18n = inject(I18nService);
  readonly current = signal<PendingConfirm | null>(null);

  confirm(options: ConfirmDialogOptions): Promise<boolean> {
    const previous = this.current();
    if (previous) {
      previous.resolve(false);
    }

    return new Promise<boolean>((resolve) => {
      this.current.set({
        confirmText: this.i18n.pick('Potwierdź', 'Confirm'),
        cancelText: this.i18n.t('common.cancel'),
        variant: 'primary',
        ...options,
        resolve,
      });
    });
  }

  respond(accepted: boolean) {
    const active = this.current();
    if (!active) return;
    this.current.set(null);
    active.resolve(accepted);
  }
}
