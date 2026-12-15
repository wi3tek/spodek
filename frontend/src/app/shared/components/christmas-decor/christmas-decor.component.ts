import { Component } from '@angular/core';

interface SnowflakeSpec {
  left: string;
  size: string;
  duration: string;
  delay: string;
  drift: string;
  opacity: number;
}

const SNOWFLAKES: SnowflakeSpec[] = [
  { left: '4%', size: '5px', duration: '14s', delay: '-2s', drift: '18px', opacity: 0.48 },
  { left: '10%', size: '4px', duration: '18s', delay: '-7s', drift: '-14px', opacity: 0.36 },
  { left: '16%', size: '6px', duration: '16s', delay: '-4s', drift: '22px', opacity: 0.42 },
  { left: '23%', size: '4px', duration: '20s', delay: '-11s', drift: '-18px', opacity: 0.34 },
  { left: '30%', size: '5px', duration: '15s', delay: '-6s', drift: '14px', opacity: 0.45 },
  { left: '37%', size: '3px', duration: '22s', delay: '-9s', drift: '-12px', opacity: 0.32 },
  { left: '44%', size: '6px', duration: '17s', delay: '-3s', drift: '20px', opacity: 0.4 },
  { left: '51%', size: '4px', duration: '19s', delay: '-13s', drift: '-16px', opacity: 0.35 },
  { left: '58%', size: '5px', duration: '15s', delay: '-5s', drift: '16px', opacity: 0.46 },
  { left: '65%', size: '4px', duration: '21s', delay: '-10s', drift: '-20px', opacity: 0.34 },
  { left: '72%', size: '6px', duration: '16s', delay: '-1s', drift: '18px', opacity: 0.42 },
  { left: '79%', size: '3px', duration: '23s', delay: '-15s', drift: '-14px', opacity: 0.3 },
  { left: '85%', size: '5px', duration: '17s', delay: '-8s', drift: '15px', opacity: 0.44 },
  { left: '91%', size: '4px', duration: '19s', delay: '-12s', drift: '-16px', opacity: 0.38 },
  { left: '96%', size: '5px', duration: '15s', delay: '-4s', drift: '-12px', opacity: 0.42 },
];

@Component({
  selector: 'app-christmas-decor',
  standalone: true,
  template: `
    <div class="christmas-backdrop" aria-hidden="true">
      <img
        src="/christmas/christmas-tree.svg"
        alt=""
        class="christmas-tree-bg"
        loading="lazy"
        decoding="async"
      />
      <img
        src="/christmas/nativity.svg"
        alt=""
        class="christmas-nativity-bg"
        loading="lazy"
        decoding="async"
      />
    </div>
    <div class="christmas-snow" aria-hidden="true">
      @for (flake of flakes; track $index) {
        <span
          class="snowflake"
          [style.left]="flake.left"
          [style.width]="flake.size"
          [style.height]="flake.size"
          [style.--snow-duration]="flake.duration"
          [style.--snow-delay]="flake.delay"
          [style.--snow-drift]="flake.drift"
          [style.--snow-opacity]="flake.opacity"
        ></span>
      }
    </div>
  `,
  styles: `
    .christmas-backdrop {
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: 0;
      overflow: hidden;
      user-select: none;
    }

    .christmas-tree-bg {
      position: fixed;
      left: max(-24px, -1.5vw);
      bottom: -14px;
      width: clamp(160px, 18vw, 270px);
      height: auto;
      opacity: 0.14;
      filter: drop-shadow(0 8px 20px rgba(22, 101, 52, 0.14));
      transition: opacity 0.3s ease;
    }

    .christmas-nativity-bg {
      position: fixed;
      right: max(-36px, -2vw);
      bottom: -24px;
      width: clamp(180px, 21vw, 310px);
      height: auto;
      opacity: 0.08;
      filter: blur(2.5px);
      transition: opacity 0.3s ease, filter 0.3s ease;
    }

    :host-context(body.theme-dark) .christmas-tree-bg {
      opacity: 0.13;
      filter: drop-shadow(0 8px 24px rgba(0, 0, 0, 0.45));
    }

    :host-context(body.theme-dark) .christmas-nativity-bg {
      opacity: 0.07;
      filter: blur(2.5px) invert(0.92) sepia(0.22);
    }

    @media (max-width: 1100px) {
      .christmas-tree-bg,
      .christmas-nativity-bg {
        opacity: 0.07;
        width: clamp(120px, 15vw, 180px);
      }

      :host-context(body.theme-dark) .christmas-nativity-bg {
        opacity: 0.05;
      }
    }

    @media (max-width: 768px) {
      .christmas-tree-bg,
      .christmas-nativity-bg {
        display: none;
      }
    }

    .christmas-snow {
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: 900;
      overflow: hidden;
    }

    .snowflake {
      position: absolute;
      top: -12px;
      border-radius: 50%;
      background: radial-gradient(circle, rgba(255, 255, 255, 0.96) 0%, rgba(226, 238, 252, 0.72) 100%);
      box-shadow: 0 0 6px rgba(255, 255, 255, 0.5);
      opacity: var(--snow-opacity, 0.4);
      will-change: transform;
      animation: spodaSnowfall var(--snow-duration, 16s) linear var(--snow-delay, 0s) infinite;
    }

    :host-context(body:not(.theme-dark)) .snowflake {
      background: radial-gradient(circle, rgba(255, 255, 255, 0.98) 0%, rgba(203, 213, 225, 0.85) 100%);
      box-shadow: 0 0 4px rgba(148, 163, 184, 0.45);
    }

    @keyframes spodaSnowfall {
      0% {
        transform: translate3d(0, -10px, 0);
      }
      50% {
        transform: translate3d(var(--snow-drift, 16px), 52vh, 0);
      }
      100% {
        transform: translate3d(0, 105vh, 0);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .christmas-snow {
        display: none;
      }
    }
  `,
})
export class ChristmasDecorComponent {
  readonly flakes = SNOWFLAKES;
}
