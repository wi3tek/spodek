import { Component } from '@angular/core';

@Component({
  selector: 'spoda-loader',
  standalone: true,
  template: `
    <div class="spoda-loader-container">
      <div class="app-loader">
        <div class="xbox-glow"></div>
        <div class="xbox-ring"></div>
        <div class="logo-core">
          <img src="/logo.png" alt="Ładowanie..." class="loader-logo" width="44" height="44" />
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
        min-height: 110px;
        animation: fadeIn 0.18s ease-out;
      }

      .app-loader {
        position: relative;
        width: 82px;
        height: 82px;
        display: flex;
        justify-content: center;
        align-items: center;
      }

      .xbox-glow {
        position: absolute;
        inset: -8px;
        border-radius: 50%;
        background: radial-gradient(
          circle,
          rgba(245, 158, 11, 0.34) 0%,
          rgba(193, 68, 42, 0.18) 45%,
          transparent 72%
        );
        animation: glow-pulse 1.6s ease-in-out infinite alternate;
        pointer-events: none;
      }

      .xbox-ring {
        position: absolute;
        inset: 0;
        border-radius: 50%;
        background: conic-gradient(
          from 0deg,
          transparent 0deg 65deg,
          rgba(245, 158, 11, 0.35) 140deg,
          #fbbf24 250deg,
          #c1442a 330deg,
          #fde68a 360deg
        );
        -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 5px), #000 calc(100% - 4px));
        mask: radial-gradient(farthest-side, transparent calc(100% - 5px), #000 calc(100% - 4px));
        filter: drop-shadow(0 0 8px rgba(245, 158, 11, 0.55));
        animation: xbox-spin 1.05s linear infinite;
      }

      .logo-core {
        position: relative;
        width: 62px;
        height: 62px;
        border-radius: 50%;
        background: var(--card-bg, #ffffff);
        border: 1px solid color-mix(in srgb, var(--beer-gold, #f59e0b) 35%, transparent);
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.16);
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .loader-logo {
        width: 44px;
        height: 44px;
        object-fit: contain;
        animation: logo-pulse 1.5s ease-in-out infinite alternate;
      }

      @keyframes xbox-spin {
        0% {
          transform: rotate(0deg);
        }
        100% {
          transform: rotate(360deg);
        }
      }

      @keyframes logo-pulse {
        0% {
          transform: scale(0.92);
          opacity: 0.86;
        }
        100% {
          transform: scale(1.06);
          opacity: 1;
        }
      }

      @keyframes glow-pulse {
        0% {
          transform: scale(0.95);
          opacity: 0.6;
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
