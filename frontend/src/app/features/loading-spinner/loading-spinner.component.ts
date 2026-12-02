import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LoadingService } from '../../core/services/loading.service';
import { SpodaLoaderComponent } from '../../shared/components/spoda-loader/spoda-loader.component';

@Component({
  selector: 'app-loading-spinner',
  standalone: true,
  imports: [CommonModule, SpodaLoaderComponent],
  template: `
    @if (loadingService.isLoading()) {
      <div class="spinner-overlay">
        <spoda-loader></spoda-loader>
      </div>
    }
  `,
  styles: [
    `
      .spinner-overlay {
        position: fixed;
        inset: 0;
        background: color-mix(in srgb, var(--app-bg) 74%, transparent);
        backdrop-filter: blur(6px);
        -webkit-backdrop-filter: blur(6px);
        display: flex;
        justify-content: center;
        align-items: center;
        z-index: 10050;
      }
    `,
  ],
})
export class LoadingSpinnerComponent {
  loadingService = inject(LoadingService);
}
