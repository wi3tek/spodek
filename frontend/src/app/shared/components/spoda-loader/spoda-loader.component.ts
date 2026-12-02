import { Component } from '@angular/core';

@Component({
  selector: 'spoda-loader',
  standalone: true,
  template: `
    <div class="spoda-loader-container">
      <div class="app-loader">
        <div class="xbox-glow"></div>
        <svg class="xbox-ring-svg" viewBox="0 0 84 84" aria-hidden="true">
          <defs>
            <linearGradient id="spodaRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#fde68a" />
              <stop offset="50%" stop-color="#f59e0b" />
              <stop offset="100%" stop-color="#c1442a" />
            </linearGradient>
          </defs>
          <circle
            cx="42"
            cy="42"
            r="38"
            fill="none"
            stroke="rgba(245, 158, 11, 0.16)"
            stroke-width="3.5"
          />
          <circle
            class="xbox-ring-arc"
            cx="42"
            cy="42"
            r="38"
            fill="none"
            stroke="url(#spodaRingGrad)"
            stroke-width="4"
            stroke-linecap="round"
            stroke-dasharray="155 240"
          />
        </svg>
        <div class="logo-core">
          <img src="/logo.png" alt="Ładowanie..." class="loader-logo" width="66" height="66" />
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: flex;
        width: 100%;
        flex: 1;
        justify-content: center;
      }

      .spoda-loader-container {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        min-height: 112px;
        animation: fadeIn 0.18s ease-out;
      }

      .app-loader {
        position: relative;
        width: 84px;
        height: 84px;
        flex-shrink: 0;
        filter: drop-shadow(0 0 8px rgba(245, 158, 11, 0.35));
      }

      .xbox-glow {
        position: absolute;
        inset: -6px;
        border-radius: 50%;
        background: radial-gradient(
          circle,
          rgba(245, 158, 11, 0.3) 0%,
          rgba(193, 68, 42, 0.14) 50%,
          transparent 74%
        );
        animation: glow-pulse 1.6s ease-in-out infinite alternate;
        pointer-events: none;
      }

      .xbox-ring-svg {
        position: absolute;
        inset: 0;
        width: 84px;
        height: 84px;
        display: block;
        pointer-events: none;
      }

      .xbox-ring-arc {
        transform-box: view-box;
        transform-origin: 42px 42px;
        animation: xbox-spin 1s linear infinite;
      }

      .logo-core {
        position: absolute;
        inset: 9px;
        box-sizing: border-box;
        border-radius: 50%;
        overflow: hidden;
        background: var(--card-bg, #ffffff);
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.16);
      }

      .loader-logo {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: cover;
        border-radius: 50%;
        transform: scale(1.03);
      }

      @keyframes xbox-spin {
        from {
          transform: rotate(0deg);
        }
        to {
          transform: rotate(360deg);
        }
      }

      @keyframes glow-pulse {
        0% {
          transform: scale(0.95);
          opacity: 0.65;
        }
        100% {
          transform: scale(1.08);
          opacity: 1;
        }
      }

      @keyframes fadeIn {
        from {
          opacity: 0;
        }
        to {
          opacity: 1;
        }
      }
    `,
  ],
})
export class SpodaLoaderComponent {}
