import { Component, computed, input } from '@angular/core';
import {
  BadgeShape,
  BorderStyle,
  CenterElement,
  PatternType,
  TopElement,
} from '../../../core/models/team.model';
import {
  SHIELD_DEFAULT_COLOR_1 as DEFAULT_COLOR_1,
  SHIELD_DEFAULT_COLOR_2 as DEFAULT_COLOR_2,
  SHIELD_DEFAULT_COLOR_3 as DEFAULT_COLOR_3,
  SHIELD_DEFAULT_COLOR_4 as DEFAULT_COLOR_4,
  SHIELD_DEFAULT_COLOR_5 as DEFAULT_COLOR_5,
  SHIELD_SHAPE_PATHS as SHAPE_PATHS,
  VALID_SHIELD_CENTER_ELEMENTS as VALID_CENTER_ELEMENTS,
  VALID_SHIELD_PATTERNS as VALID_PATTERNS,
  VALID_SHIELD_SHAPES as VALID_SHAPES,
  VALID_SHIELD_TOP_ELEMENTS as VALID_TOP_ELEMENTS,
} from './team-shield-svg.util';

export type { BadgeShape, BorderStyle, CenterElement, PatternType, TopElement };

@Component({
  selector: 'app-team-shield',
  standalone: true,
  template: `
    <svg
      viewBox="-6 -26 112 146"
      class="shield-icon"
      [style.width]="styleSize()"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-hidden="true"
    >
      <defs>
        <clipPath [id]="uid() + '-clip'">
          <path [attr.d]="shapePath()" [attr.transform]="coreTransform()" />
        </clipPath>

        <linearGradient [id]="uid() + '-sheen'" x1="0%" y1="0%" x2="85%" y2="85%">
          <stop offset="0%" stop-color="#ffffff" [attr.stop-opacity]="normBorder() === 'GLOW' ? 0.3 : 0.16" />
          <stop offset="48%" stop-color="#ffffff" stop-opacity="0.03" />
          <stop offset="100%" stop-color="#000000" stop-opacity="0.1" />
        </linearGradient>

        <linearGradient [id]="uid() + '-glow-ring'" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.55" />
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0.05" />
        </linearGradient>
      </defs>

      <!-- 1. ZEWNĘTRZNA RAMA (C3) -->
      <path
        [attr.d]="shapePath()"
        [attr.fill]="c3()"
        [attr.stroke]="c3()"
        stroke-width="2"
        stroke-linejoin="round"
      />

      <!-- 2. DRUGI PIERŚCIEŃ RAMKI (C4) DLA DOUBLE / GLOW -->
      @if (normBorder() !== 'SINGLE') {
        <path
          [attr.d]="shapePath()"
          [attr.transform]="frameTransform()"
          [attr.fill]="c4()"
          stroke-linejoin="round"
        />
      }

      <!-- 3. WEWNĘTRZNY WZÓR KLIPOWANY DO KSZTAŁTU (C1 / C2) -->
      <g [attr.clip-path]="'url(#' + uid() + '-clip)'">
        <rect x="0" y="0" width="100" height="120" [attr.fill]="c1()" />

        @switch (normPattern()) {
          @case ('HALVES_V') {
            <rect x="50" y="0" width="50" height="120" [attr.fill]="c2()" />
          }
          @case ('HALVES_H') {
            <rect x="0" y="58" width="100" height="62" [attr.fill]="c2()" />
          }
          @case ('QUARTERS') {
            <rect x="50" y="0" width="50" height="58" [attr.fill]="c2()" />
            <rect x="0" y="58" width="50" height="62" [attr.fill]="c2()" />
          }
          @case ('STRIPES_V') {
            <rect x="15" y="0" width="14" height="120" [attr.fill]="c2()" />
            <rect x="43" y="0" width="14" height="120" [attr.fill]="c2()" />
            <rect x="71" y="0" width="14" height="120" [attr.fill]="c2()" />
          }
          @case ('STRIPES_H') {
            <rect x="0" y="23" width="100" height="14" [attr.fill]="c2()" />
            <rect x="0" y="51" width="100" height="14" [attr.fill]="c2()" />
            <rect x="0" y="79" width="100" height="14" [attr.fill]="c2()" />
          }
          @case ('SASH') {
            <polygon points="-12,102 92,-2 110,16 6,120" [attr.fill]="c2()" />
          }
          @case ('CENTER_BAND') {
            <rect x="36" y="0" width="28" height="120" [attr.fill]="c2()" />
          }
          @case ('CENTER_HOOP') {
            <rect x="0" y="45" width="100" height="26" [attr.fill]="c2()" />
          }
          @case ('RING') {
            <path
              [attr.d]="shapePath()"
              [attr.transform]="ringInnerTransform()"
              [attr.fill]="c2()"
              [attr.stroke]="c4()"
              stroke-width="3"
              stroke-linejoin="round"
            />
          }
          @case ('CROSS') {
            <rect x="41" y="0" width="18" height="120" [attr.fill]="c2()" />
            <rect x="0" y="49" width="100" height="18" [attr.fill]="c2()" />
          }
          @case ('CHECKER') {
            @for (cell of checkerCells; track cell.id) {
              <rect
                [attr.x]="cell.x"
                [attr.y]="cell.y"
                width="16"
                height="16"
                [attr.fill]="c2()"
              />
            }
          }
        }

        <!-- SUBTELNY POŁYSK / CIENIOWANIE WEKTOROWE -->
        @if (normBorder() !== 'SINGLE') {
          <rect x="0" y="0" width="100" height="120" [attr.fill]="'url(#' + uid() + '-sheen)'" />
        }
      </g>

      <!-- WEWNĘTRZNY OBRYS ODDZIELAJĄCY WZÓR -->
      <path
        [attr.d]="shapePath()"
        [attr.transform]="coreTransform()"
        fill="none"
        [attr.stroke]="normBorder() === 'GLOW' ? 'url(#' + uid() + '-glow-ring)' : c3()"
        [attr.stroke-width]="normBorder() === 'GLOW' ? 2 : 1.1"
        [attr.stroke-opacity]="normBorder() === 'GLOW' ? 0.9 : 0.35"
        stroke-linejoin="round"
      />

      <!-- WSTĘGA DOLNA DLA CREST_WITH_RIBBON -->
      @if (normShape() === 'CREST_WITH_RIBBON') {
        <path
          d="M 10 83 Q 50 96 90 83"
          fill="none"
          [attr.stroke]="c3()"
          stroke-width="2.4"
          stroke-linecap="round"
        />
        <path
          d="M 12 85.5 Q 50 98.5 88 85.5"
          fill="none"
          [attr.stroke]="c4()"
          stroke-width="1"
          stroke-opacity="0.7"
          stroke-linecap="round"
        />
      }

      <!-- MASZT DLA FLAGI (v1 compat) -->
      @if (normShape() === 'FLAG') {
        <g [attr.fill]="c3()">
          <rect x="13" y="-6" width="7" height="112" rx="3.5" />
          <circle cx="16.5" cy="-6" r="6" />
        </g>
      }

      <!-- ========================================== -->
      <!-- ELEMENTY GÓRNE (GWIAZDKI / KORONA)         -->
      <!-- ========================================== -->
      @if (normTop() !== 'NONE') {
        <g [attr.transform]="topTransform()">
          @if (normTop() === 'STAR_1') {
            <polygon
              points="50,-19 53,-10.5 62,-10.5 54.8,-5.2 57.5,3.5 50,-1.8 42.5,3.5 45.2,-5.2 38,-10.5 47,-10.5"
              [attr.fill]="cTop()"
              [attr.stroke]="c3()"
              stroke-width="1.2"
              stroke-linejoin="round"
            />
          }

          @if (normTop() === 'STAR_2') {
            <g transform="translate(36, -7) scale(0.84) translate(-50, 8)">
              <polygon
                points="50,-19 53,-10.5 62,-10.5 54.8,-5.2 57.5,3.5 50,-1.8 42.5,3.5 45.2,-5.2 38,-10.5 47,-10.5"
                [attr.fill]="cTop()"
                [attr.stroke]="c3()"
                stroke-width="1.2"
                stroke-linejoin="round"
              />
            </g>
            <g transform="translate(64, -7) scale(0.84) translate(-50, 8)">
              <polygon
                points="50,-19 53,-10.5 62,-10.5 54.8,-5.2 57.5,3.5 50,-1.8 42.5,3.5 45.2,-5.2 38,-10.5 47,-10.5"
                [attr.fill]="cTop()"
                [attr.stroke]="c3()"
                stroke-width="1.2"
                stroke-linejoin="round"
              />
            </g>
          }

          @if (normTop() === 'STAR_3') {
            <g transform="translate(26, -6) scale(0.76) translate(-50, 8)">
              <polygon
                points="50,-19 53,-10.5 62,-10.5 54.8,-5.2 57.5,3.5 50,-1.8 42.5,3.5 45.2,-5.2 38,-10.5 47,-10.5"
                [attr.fill]="cTop()"
                [attr.stroke]="c3()"
                stroke-width="1.3"
                stroke-linejoin="round"
              />
            </g>
            <g transform="translate(50, -10) scale(0.84) translate(-50, 8)">
              <polygon
                points="50,-19 53,-10.5 62,-10.5 54.8,-5.2 57.5,3.5 50,-1.8 42.5,3.5 45.2,-5.2 38,-10.5 47,-10.5"
                [attr.fill]="cTop()"
                [attr.stroke]="c3()"
                stroke-width="1.3"
                stroke-linejoin="round"
              />
            </g>
            <g transform="translate(74, -6) scale(0.76) translate(-50, 8)">
              <polygon
                points="50,-19 53,-10.5 62,-10.5 54.8,-5.2 57.5,3.5 50,-1.8 42.5,3.5 45.2,-5.2 38,-10.5 47,-10.5"
                [attr.fill]="cTop()"
                [attr.stroke]="c3()"
                stroke-width="1.3"
                stroke-linejoin="round"
              />
            </g>
          }

          @if (normTop() === 'CROWN') {
            <g transform="translate(0, 1)">
              <path
                d="M 24,4 L 20,-12 L 34,-5 L 50,-19 L 66,-5 L 80,-12 L 76,4 Z"
                [attr.fill]="cTop()"
                [attr.stroke]="c3()"
                stroke-width="1.6"
                stroke-linejoin="round"
              />
              <rect
                x="24"
                y="2"
                width="52"
                height="4.5"
                rx="1.5"
                [attr.fill]="cTop()"
                [attr.stroke]="c3()"
                stroke-width="1.3"
              />
              <circle cx="20" cy="-12" r="2.4" [attr.fill]="c4()" [attr.stroke]="c3()" stroke-width="0.9" />
              <circle cx="50" cy="-19" r="3" [attr.fill]="c4()" [attr.stroke]="c3()" stroke-width="0.9" />
              <circle cx="80" cy="-12" r="2.4" [attr.fill]="c4()" [attr.stroke]="c3()" stroke-width="0.9" />
              <circle cx="50" cy="-5" r="2" [attr.fill]="c4()" [attr.stroke]="c3()" stroke-width="0.7" />
            </g>
          }
        </g>
      }

      <!-- ========================================== -->
      <!-- ELEMENTY ŚRODKOWE                          -->
      <!-- ========================================== -->
      @if (normCenter() !== 'NONE') {
        <g [attr.transform]="centerTransform()">
          @if (normCenter() === 'BALL') {
            <g transform="translate(50, 58) scale(0.88) translate(-50, -58)">
              <circle
                cx="50"
                cy="58"
                r="16"
                [attr.fill]="cCenter()"
                [attr.stroke]="c3()"
                stroke-width="1.8"
              />
              <polygon points="50,49 57,54 54,62 46,62 43,54" [attr.fill]="c3()" />
              <line x1="50" y1="49" x2="50" y2="42" [attr.stroke]="c3()" stroke-width="1.6" />
              <line x1="43" y1="54" x2="35" y2="52" [attr.stroke]="c3()" stroke-width="1.6" />
              <line x1="57" y1="54" x2="65" y2="52" [attr.stroke]="c3()" stroke-width="1.6" />
              <line x1="46" y1="62" x2="41" y2="70" [attr.stroke]="c3()" stroke-width="1.6" />
              <line x1="54" y1="62" x2="59" y2="70" [attr.stroke]="c3()" stroke-width="1.6" />
            </g>
          }

          @if (normCenter() === 'INITIAL' && displayText()) {
            <text
              x="50"
              y="59"
              font-family="'Segoe UI', Arial, sans-serif"
              [attr.font-size]="initialFontSize()"
              font-weight="900"
              letter-spacing="-0.5"
              text-anchor="middle"
              dominant-baseline="central"
              [attr.fill]="cCenter()"
              [attr.stroke]="c3()"
              stroke-width="1.4"
              paint-order="stroke fill"
              style="filter: drop-shadow(0px 1px 2px rgba(0, 0, 0, 0.38));"
            >
              {{ displayText() }}
            </text>
          }

          @if (normCenter() === 'MINI_SHIELD') {
            <g>
              <path
                d="M 36 44 Q 50 41 64 44 L 63 59 C 62 69 55 74 50 77 C 45 74 38 69 37 59 Z"
                [attr.fill]="cCenter()"
                [attr.stroke]="c3()"
                stroke-width="2"
                stroke-linejoin="round"
              />
              <path
                d="M 50 43.5 L 50 76"
                [attr.stroke]="c3()"
                stroke-width="1.4"
                stroke-opacity="0.65"
              />
            </g>
          }

          @if (normCenter() === 'STRIPES_BADGE') {
            <g>
              <circle
                cx="50"
                cy="58"
                r="16"
                [attr.fill]="c4()"
                [attr.stroke]="c3()"
                stroke-width="2"
              />
              <rect x="40" y="45" width="5" height="26" rx="2" [attr.fill]="cCenter()" />
              <rect x="47.5" y="43" width="5" height="30" rx="2" [attr.fill]="c1()" />
              <rect x="55" y="45" width="5" height="26" rx="2" [attr.fill]="cCenter()" />
              <circle
                cx="50"
                cy="58"
                r="16"
                fill="none"
                [attr.stroke]="c3()"
                stroke-width="2"
              />
            </g>
          }
        </g>
      }
    </svg>
  `,
  styles: [
    `
      .shield-icon {
        height: auto;
        display: block;
        filter: drop-shadow(0px 3px 5px rgba(0, 0, 0, 0.16));
      }
    `,
  ],
})
export class TeamShieldComponent {
  private static nextInstanceId = 0;
  private readonly instanceSeq = ++TeamShieldComponent.nextInstanceId;

  readonly checkerCells: { id: number; x: number; y: number }[] = (() => {
    const cells: { id: number; x: number; y: number }[] = [];
    let id = 0;
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 7; col++) {
        if ((row + col) % 2 === 1) {
          cells.push({ id: id++, x: col * 16 - 4, y: row * 16 - 4 });
        }
      }
    }
    return cells;
  })();

  teamId = input.required<string>();
  shape = input<BadgeShape | string | null | undefined>('SHIELD');
  pattern = input<PatternType | string | null | undefined>('PLAIN');

  topElement = input<TopElement | string | null | undefined>('NONE');
  centerElement = input<CenterElement | string | null | undefined>('NONE');
  initial = input<string | null | undefined>(null);
  centerText = input<string | null | undefined>(null);
  borderStyle = input<BorderStyle | string | null | undefined>('DOUBLE');

  color1 = input<string | null | undefined>();
  color2 = input<string | null | undefined>();
  color3 = input<string | null | undefined>();
  color4 = input<string | null | undefined>();
  color5 = input<string | null | undefined>();

  topColor = input<string | null | undefined>(null);
  centerColor = input<string | null | undefined>(null);

  size = input<string | number>(45);

  uid = computed(() => {
    const clean = (this.teamId() || 'x').replace(/[^a-zA-Z0-9_-]/g, '');
    return `ts-${this.instanceSeq}-${clean}`;
  });

  normShape = computed<BadgeShape>(() => {
    const raw = (this.shape() || 'SHIELD').toUpperCase();
    return VALID_SHAPES.has(raw) ? (raw as BadgeShape) : 'SHIELD';
  });

  normPattern = computed<PatternType>(() => {
    const raw = (this.pattern() || 'PLAIN').toUpperCase();
    return VALID_PATTERNS.has(raw) ? (raw as PatternType) : 'PLAIN';
  });

  normTop = computed<Exclude<TopElement, 'STAR'>>(() => {
    const raw = (this.topElement() || 'NONE').toUpperCase();
    if (raw === 'STAR') return 'STAR_1';
    return VALID_TOP_ELEMENTS.has(raw) ? (raw as Exclude<TopElement, 'STAR'>) : 'NONE';
  });

  normCenter = computed<CenterElement>(() => {
    const raw = (this.centerElement() || 'NONE').toUpperCase();
    return VALID_CENTER_ELEMENTS.has(raw) ? (raw as CenterElement) : 'NONE';
  });

  normBorder = computed<BorderStyle>(() => {
    const raw = (this.borderStyle() || 'DOUBLE').toUpperCase();
    if (raw === 'SINGLE' || raw === 'DOUBLE' || raw === 'GLOW') {
      return raw;
    }
    return 'DOUBLE';
  });

  c1 = computed(() => this.color1() || DEFAULT_COLOR_1);
  c2 = computed(() => this.color2() || DEFAULT_COLOR_2);
  c3 = computed(() => this.color3() || DEFAULT_COLOR_3);
  c4 = computed(() => this.color4() || DEFAULT_COLOR_4);
  c5 = computed(() => this.color5() || DEFAULT_COLOR_5);

  cTop = computed(() => this.topColor() || this.c5());
  cCenter = computed(() => {
    if (this.centerColor()) return this.centerColor()!;
    return this.normCenter() === 'BALL' ? this.c4() : this.c5();
  });

  displayText = computed(() => {
    const text = (this.centerText() ?? '').trim() || (this.initial() ?? '').trim();
    return text.slice(0, 3).toUpperCase();
  });

  initialFontSize = computed(() => {
    const len = this.displayText().length;
    if (len <= 1) return 30;
    if (len === 2) return 23;
    return 17;
  });

  shapePath = computed(() => SHAPE_PATHS[this.normShape()]);

  private shapeCenter = computed(() =>
    this.normShape() === 'FLAG' ? { cx: 57, cy: 47 } : { cx: 50, cy: 58 },
  );

  frameTransform = computed(() => {
    const { cx, cy } = this.shapeCenter();
    return `translate(${cx}, ${cy}) scale(0.89) translate(${-cx}, ${-cy})`;
  });

  coreTransform = computed(() => {
    const { cx, cy } = this.shapeCenter();
    const s = this.normBorder() === 'SINGLE' ? 0.86 : 0.8;
    return `translate(${cx}, ${cy}) scale(${s}) translate(${-cx}, ${-cy})`;
  });

  ringInnerTransform = computed(() => {
    const { cx, cy } = this.shapeCenter();
    return `translate(${cx}, ${cy}) scale(0.56) translate(${-cx}, ${-cy})`;
  });

  topTransform = computed(() => {
    const offsets: Record<BadgeShape, string> = {
      SHIELD: 'translate(0, 1)',
      OVAL_SHIELD: 'translate(0, -3)',
      CIRCLE: 'translate(0, -1)',
      DIAMOND: 'translate(0, -5)',
      BULGED_SHIELD: 'translate(0, 3)',
      CREST_WITH_RIBBON: 'translate(0, 0)',
      SCALLOPED_SHIELD: 'translate(0, -1)',
      PENTAGON: 'translate(0, -4)',
      SQUARE: 'translate(0, 0)',
      TRIANGLE: 'translate(0, 0)',
      WIDE_TRIANGLE: 'translate(0, 2)',
      ELLIPSE: 'translate(0, 11)',
      FLAG: 'translate(7, 4)',
    };
    return offsets[this.normShape()] || 'translate(0, 0)';
  });

  centerTransform = computed(() => {
    const offsets: Record<BadgeShape, string> = {
      SHIELD: 'translate(0, -4)',
      OVAL_SHIELD: 'translate(0, 0)',
      CIRCLE: 'translate(0, 0)',
      DIAMOND: 'translate(0, 0)',
      BULGED_SHIELD: 'translate(0, -2)',
      CREST_WITH_RIBBON: 'translate(0, -8)',
      SCALLOPED_SHIELD: 'translate(0, -2)',
      PENTAGON: 'translate(0, 3)',
      SQUARE: 'translate(0, -1)',
      TRIANGLE: 'translate(0, -10)',
      WIDE_TRIANGLE: 'translate(0, -12)',
      ELLIPSE: 'translate(0, 0)',
      FLAG: 'translate(7, -11)',
    };
    return offsets[this.normShape()] || 'translate(0, 0)';
  });

  styleSize = computed(() => (typeof this.size() === 'number' ? `${this.size()}px` : this.size()));
}
