import { Injectable, signal } from '@angular/core';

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
  readonly current = signal<PendingConfirm | null>(null);

  confirm(options: ConfirmDialogOptions): Promise<boolean> {
    const previous = this.current();
    if (previous) {
      previous.resolve(false);
    }

    return new Promise<boolean>((resolve) => {
      this.current.set({
        confirmText: 'Potwierdź',
        cancelText: 'Anuluj',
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
