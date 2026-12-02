import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LoadingService } from '../../core/services/loading.service';

@Component({
  selector: 'app-loading-spinner',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (loadingService.isLoading()) {
      <div class="spoda-top-progress" aria-hidden="true">
        <div class="spoda-top-progress__bar"></div>
      </div>
    }
  `,
  styles: [
    `
      .spoda-top-progress {
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        height: 3px;
        z-index: 10050;
        pointer-events: none;
        overflow: hidden;
        background: transparent;
      }

      .spoda-top-progress__bar {
        width: 45%;
        height: 100%;
        background: linear-gradient(90deg, transparent, var(--beer-gold, #f59e0b), #fff3c4);
        border-radius: 0 3px 3px 0;
        box-shadow: 0 0 10px rgba(245, 158, 11, 0.55);
        animation: spodaTopProgress 1.1s ease-in-out infinite;
      }

      @keyframes spodaTopProgress {
        0% {
          transform: translateX(-110%);
        }
        100% {
          transform: translateX(320%);
        }
      }
    `,
  ],
})
export class LoadingSpinnerComponent {
  loadingService = inject(LoadingService);
}
