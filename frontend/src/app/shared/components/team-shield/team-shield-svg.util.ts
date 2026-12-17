import {
  BadgeShape,
  BorderStyle,
  CenterElement,
  PatternType,
  TeamShieldStyle,
  TopElement,
} from '../../../core/models/team.model';

export const SHIELD_DEFAULT_COLOR_1 = '#B0B0B0';
export const SHIELD_DEFAULT_COLOR_2 = '#CCCCCC';
export const SHIELD_DEFAULT_COLOR_3 = '#1A1A1A';
export const SHIELD_DEFAULT_COLOR_4 = '#FFFFFF';
export const SHIELD_DEFAULT_COLOR_5 = '#FFD700';

export const SHIELD_VIEW_BOX = '-6 -30 112 150';

export const SHIELD_STAR_POINTS =
  '50,-19 53,-10.5 62,-10.5 54.8,-5.2 57.5,3.5 50,-1.8 42.5,3.5 45.2,-5.2 38,-10.5 47,-10.5';

// Skośna szarfa przechodząca przez środek (50, 58) z lewej-góry do prawego-dołu (np. Real Madryt)
export const SHIELD_SASH_POINTS = '-20,-23 120,117 120,139 -20,-1';

export const SHIELD_SHAPE_PATHS: Record<BadgeShape, string> = {
  SHIELD: 'M 10 14 Q 50 7 90 14 L 89 56 C 86 86 67 103 50 111 C 33 103 14 86 11 56 Z',
  OVAL_SHIELD: 'M 50 7 A 39 51 0 1 0 50 109 A 39 51 0 1 0 50 7 Z',
  CIRCLE: 'M 50 10 A 48 48 0 1 0 50 106 A 48 48 0 1 0 50 10 Z',
  DIAMOND: 'M 50 6 L 93 58 L 50 110 L 7 58 Z',
  BULGED_SHIELD:
    'M 16 14 L 84 14 C 95 36 96 74 80 94 C 70 106 58 110 50 112 C 42 110 30 106 20 94 C 4 74 5 36 16 14 Z',
  CREST_WITH_RIBBON:
    'M 10 10 L 90 10 L 88 62 C 88 74 84 80 96 86 L 98 97 Q 50 115 2 97 L 4 86 C 16 80 12 74 12 62 Z',
  SCALLOPED_SHIELD:
    'M 10 20 Q 26 8 36 18 Q 50 6 64 18 Q 74 8 90 20 L 88 58 C 84 86 67 103 50 111 C 33 103 16 86 12 58 Z',
  PENTAGON: 'M 50 8 L 92 38 L 76 105 L 24 105 L 8 38 Z',
  // Wsteczna kompatybilność i kształty specjalne (np. flaga klubowa, trójkąt podstawą w dół):
  SQUARE: 'M 10 14 Q 50 7 90 14 L 90 64 C 90 88 72 104 50 104 C 28 104 10 88 10 64 Z',
  TRIANGLE: 'M 14 12 L 86 12 L 50 108 Z',
  WIDE_TRIANGLE: 'M 50 18 L 96 98 L 4 98 Z',
  ELLIPSE: 'M 50 22 A 48 36 0 1 0 50 94 A 48 36 0 1 0 50 22 Z',
  FLAG: 'M 20 16 C 44 6 68 26 94 16 L 94 78 C 68 88 44 68 20 78 Z',
};

export const SHIELD_TOP_OFFSETS: Record<BadgeShape, string> = {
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
  WIDE_TRIANGLE: 'translate(0, 10)',
  ELLIPSE: 'translate(0, 11)',
  FLAG: 'translate(7, 4)',
};

export const SHIELD_CENTER_OFFSETS: Record<BadgeShape, string> = {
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
  WIDE_TRIANGLE: 'translate(0, 13)',
  ELLIPSE: 'translate(0, 0)',
  FLAG: 'translate(7, -11)',
};

// Rozszerzona siatka 10x11 zapewnia pełne pokrycie nawet po obrocie (np. romby na CIRCLE)
export const SHIELD_CHECKER_CELLS: ReadonlyArray<{ id: number; x: number; y: number }> = (() => {
  const cells: { id: number; x: number; y: number }[] = [];
  let id = 0;
  for (let row = -1; row < 10; row++) {
    for (let col = -1; col < 9; col++) {
      if ((row + col) & 1) {
        cells.push({ id: id++, x: col * 16 - 4, y: row * 16 - 4 });
      }
    }
  }
  return cells;
})();

export const VALID_SHIELD_SHAPES = new Set<string>(Object.keys(SHIELD_SHAPE_PATHS));

export const VALID_SHIELD_PATTERNS = new Set<string>([
  'PLAIN',
  'HALVES_V',
  'HALVES_H',
  'QUARTERS',
  'STRIPES_V',
  'STRIPES_H',
  'SASH',
  'CENTER_BAND',
  'CENTER_HOOP',
  'RING',
  'CROSS',
  'CHECKER',
]);

export const VALID_SHIELD_TOP_ELEMENTS = new Set<string>([
  'NONE',
  'STAR_1',
  'STAR_2',
  'STAR_3',
  'CROWN',
]);

export const VALID_SHIELD_CENTER_ELEMENTS = new Set<string>([
  'NONE',
  'BALL',
  'INITIAL',
  'MINI_SHIELD',
  'STRIPES_BADGE',
]);

export function isNationalTeamType(type: number | null | undefined): boolean {
  return type === 1 || type === 3;
}

export function normalizeShieldShape(value: BadgeShape | string | null | undefined): BadgeShape {
  const raw = (value || 'SHIELD').toUpperCase();
  return VALID_SHIELD_SHAPES.has(raw) ? (raw as BadgeShape) : 'SHIELD';
}

export function normalizeShieldPattern(
  value: PatternType | string | null | undefined,
): PatternType {
  const raw = (value || 'PLAIN').toUpperCase();
  return VALID_SHIELD_PATTERNS.has(raw) ? (raw as PatternType) : 'PLAIN';
}

export function normalizeShieldTopElement(
  value: TopElement | string | null | undefined,
): Exclude<TopElement, 'STAR'> {
  const raw = (value || 'NONE').toUpperCase();
  if (raw === 'STAR') return 'STAR_1';
  return VALID_SHIELD_TOP_ELEMENTS.has(raw) ? (raw as Exclude<TopElement, 'STAR'>) : 'NONE';
}

export function normalizeShieldCenterElement(
  value: CenterElement | string | null | undefined,
): CenterElement {
  const raw = (value || 'NONE').toUpperCase();
  return VALID_SHIELD_CENTER_ELEMENTS.has(raw) ? (raw as CenterElement) : 'NONE';
}

export function normalizeShieldBorderStyle(
  value: BorderStyle | string | null | undefined,
): BorderStyle {
  const raw = (value || 'DOUBLE').toUpperCase();
  if (raw === 'SINGLE' || raw === 'DOUBLE' || raw === 'GLOW') {
    return raw;
  }
  return 'DOUBLE';
}

export function getShieldShapeCenter(shape: BadgeShape): { cx: number; cy: number } {
  if (shape === 'FLAG') return { cx: 57, cy: 47 };
  if (shape === 'WIDE_TRIANGLE') return { cx: 50, cy: 71 };
  if (shape === 'TRIANGLE') return { cx: 50, cy: 44 };
  return { cx: 50, cy: 58 };
}

export function getShieldFrameScale(shape: BadgeShape): number {
  if (shape === 'CIRCLE') return 0.84;
  if (shape === 'OVAL_SHIELD') return 0.88;
  if (shape === 'WIDE_TRIANGLE') return 0.86;
  if (shape === 'FLAG') return 0.88;
  return 0.89;
}

export function getShieldCoreScale(shape: BadgeShape, border: BorderStyle): number {
  if (shape === 'CIRCLE') {
    return border === 'SINGLE' ? 0.84 : 0.77;
  }
  if (shape === 'WIDE_TRIANGLE') {
    return border === 'SINGLE' ? 0.85 : 0.76;
  }
  if (shape === 'FLAG') {
    return border === 'SINGLE' ? 0.88 : 0.81;
  }
  return border === 'SINGLE' ? 0.86 : 0.8;
}

export function getShieldRingInnerScale(shape: BadgeShape): number {
  return shape === 'CIRCLE' ? 0.58 : 0.56;
}

export function getShieldPatternTransform(shape: BadgeShape, pattern: PatternType): string | null {
  if (shape === 'FLAG') {
    return 'translate(7, -11)';
  }
  if (shape === 'CIRCLE' && pattern === 'CHECKER') {
    // Ukośne romby bawarskie (np. Bayern) zamiast prostych kwadratów
    return 'translate(50, 58) scale(0.72, 0.90) rotate(35) translate(-50, -58)';
  }
  return null;
}

export function normalizeHexColor(value: string | null | undefined, fallback: string): string {
  const trimmed = (value || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  if (/^#[0-9a-fA-F]{8}$/.test(trimmed)) {
    return trimmed.slice(0, 7).toUpperCase();
  }
  return fallback;
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = normalizeHexColor(hex, '#808080');
  return [
    parseInt(clean.substring(1, 3), 16),
    parseInt(clean.substring(3, 5), 16),
    parseInt(clean.substring(5, 7), 16),
  ];
}

export function getShieldColorLuminance(hex: string): number {
  const [r, g, b] = hexToRgbTuple(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

export function shouldDrawDarkOuterRim(c3: string, c4: string, border: BorderStyle): boolean {
  if (border === 'SINGLE') return false;
  if (getShieldColorLuminance(c3) >= 48) return false;
  const [r1, g1, b1] = hexToRgbTuple(c3);
  const [r2, g2, b2] = hexToRgbTuple(c4);
  const dist = Math.hypot(r1 - r2, g1 - g2, b1 - b2);
  return dist >= 65;
}

export function extractTeamShield(source: any): TeamShieldStyle | null {
  if (!source || typeof source !== 'object') return null;
  const candidate = source.shield ?? source;
  if (candidate?.primaryColor && candidate?.shapeType) {
    return candidate as TeamShieldStyle;
  }
  return null;
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Renderuje lekki znacznik SVG herbu jako tekst HTML (np. dla markerów mapy Leaflet).
 */
export function buildTeamShieldSvgHtml(
  shield: TeamShieldStyle,
  fallbackName: string | null | undefined,
  widthPx: number,
  uid: string,
): string {
  const shape = normalizeShieldShape(shield.shapeType);
  const pattern = normalizeShieldPattern(shield.patternType);
  const border = normalizeShieldBorderStyle(shield.borderStyle);
  const topEl = normalizeShieldTopElement(shield.topElement);
  const centerEl = normalizeShieldCenterElement(shield.centerElement);

  const c1 = normalizeHexColor(shield.primaryColor, SHIELD_DEFAULT_COLOR_1);
  const c2 = normalizeHexColor(shield.secondaryColor, SHIELD_DEFAULT_COLOR_2);
  const c3 = normalizeHexColor(shield.tertiaryColor, SHIELD_DEFAULT_COLOR_3);
  const c4 = normalizeHexColor(shield.quaternaryColor, SHIELD_DEFAULT_COLOR_4);
  const c5 = normalizeHexColor(shield.quinaryColor, SHIELD_DEFAULT_COLOR_5);
  const cTop = normalizeHexColor(shield.topElementColor, c5);
  const cCenter = normalizeHexColor(shield.centerElementColor, centerEl === 'BALL' ? c4 : c5);

  const shapePath = SHIELD_SHAPE_PATHS[shape];
  const { cx, cy } = getShieldShapeCenter(shape);
  const frameScale = getShieldFrameScale(shape);
  const coreScale = getShieldCoreScale(shape, border);
  const ringScale = getShieldRingInnerScale(shape);
  const frameTransform = `translate(${cx}, ${cy}) scale(${frameScale}) translate(${-cx}, ${-cy})`;
  const coreTransform = `translate(${cx}, ${cy}) scale(${coreScale}) translate(${-cx}, ${-cy})`;
  const ringTransform = `translate(${cx}, ${cy}) scale(${ringScale}) translate(${-cx}, ${-cy})`;
  const patternTransformVal = getShieldPatternTransform(shape, pattern);
  const patternOffset = patternTransformVal ? ` transform="${patternTransformVal}"` : '';
  const drawDarkRim = shouldDrawDarkOuterRim(c3, c4, border);
  const safeUid = escapeAttr(uid.replace(/[^a-zA-Z0-9_-]/g, ''));

  let patternSvg = '';
  switch (pattern) {
    case 'HALVES_V':
      patternSvg = `<g${patternOffset}><rect x="50" y="-20" width="90" height="160" fill="${c2}" /></g>`;
      break;
    case 'HALVES_H':
      patternSvg = `<g${patternOffset}><rect x="-20" y="58" width="140" height="82" fill="${c2}" /></g>`;
      break;
    case 'QUARTERS':
      patternSvg = `<g${patternOffset}><rect x="50" y="-20" width="90" height="78" fill="${c2}" /><rect x="-20" y="58" width="70" height="82" fill="${c2}" /></g>`;
      break;
    case 'STRIPES_V':
      patternSvg = `<g${patternOffset}><rect x="15" y="-20" width="14" height="160" fill="${c2}" /><rect x="43" y="-20" width="14" height="160" fill="${c2}" /><rect x="71" y="-20" width="14" height="160" fill="${c2}" /></g>`;
      break;
    case 'STRIPES_H':
      patternSvg = `<g${patternOffset}><rect x="-20" y="23" width="140" height="14" fill="${c2}" /><rect x="-20" y="51" width="140" height="14" fill="${c2}" /><rect x="-20" y="79" width="140" height="14" fill="${c2}" /></g>`;
      break;
    case 'SASH':
      patternSvg = `<g${patternOffset}><polygon points="${SHIELD_SASH_POINTS}" fill="${c2}" /></g>`;
      break;
    case 'CENTER_BAND':
      patternSvg = `<g${patternOffset}><rect x="36" y="-20" width="28" height="160" fill="${c2}" /></g>`;
      break;
    case 'CENTER_HOOP':
      patternSvg = `<g${patternOffset}><rect x="-20" y="45" width="140" height="26" fill="${c2}" /></g>`;
      break;
    case 'RING':
      patternSvg = `<path d="${shapePath}" transform="${ringTransform}" fill="${c2}" stroke="${c4}" stroke-width="3" stroke-linejoin="round" />`;
      break;
    case 'CROSS':
      patternSvg = `<g${patternOffset}><rect x="41" y="-20" width="18" height="160" fill="${c2}" /><rect x="-20" y="49" width="140" height="18" fill="${c2}" /></g>`;
      break;
    case 'CHECKER':
      patternSvg = `<g${patternOffset}>${SHIELD_CHECKER_CELLS.map(
        (cell) => `<rect x="${cell.x}" y="${cell.y}" width="16" height="16" fill="${c2}" />`,
      ).join('')}</g>`;
      break;
    default:
      break;
  }

  let ribbonSvg = '';
  if (shape === 'CREST_WITH_RIBBON') {
    ribbonSvg =
      `<path d="M 10 83 Q 50 96 90 83" fill="none" stroke="${c3}" stroke-width="2.4" stroke-linecap="round" />` +
      `<path d="M 12 85.5 Q 50 98.5 88 85.5" fill="none" stroke="${c4}" stroke-width="1" stroke-opacity="0.7" stroke-linecap="round" />`;
  } else if (shape === 'FLAG') {
    ribbonSvg = `<g fill="${c3}"><rect x="13" y="-6" width="7" height="112" rx="3.5" /><circle cx="16.5" cy="-6" r="6" /></g>`;
  }

  let topSvg = '';
  if (topEl !== 'NONE') {
    const tOffset = SHIELD_TOP_OFFSETS[shape] || 'translate(0, 0)';
    let innerTop = '';
    if (topEl === 'STAR_1') {
      innerTop = `<polygon points="${SHIELD_STAR_POINTS}" fill="${cTop}" stroke="${c3}" stroke-width="1.2" stroke-linejoin="round" />`;
    } else if (topEl === 'STAR_2') {
      innerTop =
        `<g transform="translate(36, -7) scale(0.84) translate(-50, 8)"><polygon points="${SHIELD_STAR_POINTS}" fill="${cTop}" stroke="${c3}" stroke-width="1.2" stroke-linejoin="round" /></g>` +
        `<g transform="translate(64, -7) scale(0.84) translate(-50, 8)"><polygon points="${SHIELD_STAR_POINTS}" fill="${cTop}" stroke="${c3}" stroke-width="1.2" stroke-linejoin="round" /></g>`;
    } else if (topEl === 'STAR_3') {
      innerTop =
        `<g transform="translate(26, -6) scale(0.76) translate(-50, 8)"><polygon points="${SHIELD_STAR_POINTS}" fill="${cTop}" stroke="${c3}" stroke-width="1.3" stroke-linejoin="round" /></g>` +
        `<g transform="translate(50, -10) scale(0.84) translate(-50, 8)"><polygon points="${SHIELD_STAR_POINTS}" fill="${cTop}" stroke="${c3}" stroke-width="1.3" stroke-linejoin="round" /></g>` +
        `<g transform="translate(74, -6) scale(0.76) translate(-50, 8)"><polygon points="${SHIELD_STAR_POINTS}" fill="${cTop}" stroke="${c3}" stroke-width="1.3" stroke-linejoin="round" /></g>`;
    } else if (topEl === 'CROWN') {
      innerTop =
        `<g transform="translate(0, 1)">` +
        `<path d="M 24,4 L 20,-12 L 34,-5 L 50,-19 L 66,-5 L 80,-12 L 76,4 Z" fill="${cTop}" stroke="${c3}" stroke-width="1.6" stroke-linejoin="round" />` +
        `<rect x="24" y="2" width="52" height="4.5" rx="1.5" fill="${cTop}" stroke="${c3}" stroke-width="1.3" />` +
        `<circle cx="20" cy="-12" r="2.4" fill="${c4}" stroke="${c3}" stroke-width="0.9" />` +
        `<circle cx="50" cy="-19" r="3" fill="${c4}" stroke="${c3}" stroke-width="0.9" />` +
        `<circle cx="80" cy="-12" r="2.4" fill="${c4}" stroke="${c3}" stroke-width="0.9" />` +
        `<circle cx="50" cy="-5" r="2" fill="${c4}" stroke="${c3}" stroke-width="0.7" />` +
        `</g>`;
    }
    topSvg = `<g transform="${tOffset}">${innerTop}</g>`;
  }

  const label = ((shield.centerText || '').trim() || (fallbackName || '').trim().charAt(0))
    .slice(0, 3)
    .toUpperCase();

  let centerSvg = '';
  if (centerEl !== 'NONE') {
    const cOffset = SHIELD_CENTER_OFFSETS[shape] || 'translate(0, 0)';
    let innerCenter = '';
    if (centerEl === 'INITIAL' && label) {
      const fs = label.length <= 1 ? 30 : label.length === 2 ? 23 : 17;
      innerCenter = `<text x="50" y="59" font-family="'Segoe UI', Arial, sans-serif" font-size="${fs}" font-weight="900" letter-spacing="-0.5" text-anchor="middle" dominant-baseline="central" fill="${cCenter}" stroke="${c3}" stroke-width="1.4" paint-order="stroke fill">${escapeAttr(label)}</text>`;
    } else if (centerEl === 'BALL') {
      innerCenter =
        `<g transform="translate(50, 58) scale(0.88) translate(-50, -58)">` +
        `<circle cx="50" cy="58" r="16" fill="${cCenter}" stroke="${c3}" stroke-width="1.8" />` +
        `<polygon points="50,49 57,54 54,62 46,62 43,54" fill="${c3}" />` +
        `<line x1="50" y1="49" x2="50" y2="42" stroke="${c3}" stroke-width="1.6" />` +
        `<line x1="43" y1="54" x2="35" y2="52" stroke="${c3}" stroke-width="1.6" />` +
        `<line x1="57" y1="54" x2="65" y2="52" stroke="${c3}" stroke-width="1.6" />` +
        `<line x1="46" y1="62" x2="41" y2="70" stroke="${c3}" stroke-width="1.6" />` +
        `<line x1="54" y1="62" x2="59" y2="70" stroke="${c3}" stroke-width="1.6" />` +
        `</g>`;
    } else if (centerEl === 'MINI_SHIELD') {
      innerCenter =
        `<path d="M 36 44 Q 50 41 64 44 L 63 59 C 62 69 55 74 50 77 C 45 74 38 69 37 59 Z" fill="${cCenter}" stroke="${c3}" stroke-width="2" stroke-linejoin="round" />` +
        `<path d="M 50 43.5 L 50 76" stroke="${c3}" stroke-width="1.4" stroke-opacity="0.65" />`;
    } else if (centerEl === 'STRIPES_BADGE') {
      innerCenter =
        `<circle cx="50" cy="58" r="16" fill="${c4}" stroke="${c3}" stroke-width="2" />` +
        `<rect x="40" y="45" width="5" height="26" rx="2" fill="${cCenter}" />` +
        `<rect x="47.5" y="43" width="5" height="30" rx="2" fill="${c1}" />` +
        `<rect x="55" y="45" width="5" height="26" rx="2" fill="${cCenter}" />` +
        `<circle cx="50" cy="58" r="16" fill="none" stroke="${c3}" stroke-width="2" />`;
    }
    if (innerCenter) {
      centerSvg = `<g transform="${cOffset}">${innerCenter}</g>`;
    }
  }

  return `<svg viewBox="${SHIELD_VIEW_BOX}" width="${widthPx}" style="height:auto;display:block;overflow:visible;" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs><clipPath id="${safeUid}-clip"><path d="${shapePath}" transform="${coreTransform}" /></clipPath></defs>
    ${drawDarkRim ? `<path d="${shapePath}" fill="none" stroke="${c4}" stroke-width="5.6" stroke-linejoin="round" />` : ''}
    <path d="${shapePath}" fill="${c3}" stroke="${c3}" stroke-width="2" stroke-linejoin="round" />
    ${border !== 'SINGLE' ? `<path d="${shapePath}" transform="${frameTransform}" fill="${c4}" stroke-linejoin="round" />` : ''}
    <g clip-path="url(#${safeUid}-clip)"><rect x="-20" y="-20" width="140" height="160" fill="${c1}" />${patternSvg}</g>
    <path d="${shapePath}" transform="${coreTransform}" fill="none" stroke="${c3}" stroke-width="1.1" stroke-opacity="0.35" stroke-linejoin="round" />
    ${ribbonSvg}
    ${topSvg}
    ${centerSvg}
  </svg>`;
}
