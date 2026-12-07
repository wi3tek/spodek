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
  // Wsteczna kompatybilność (v1):
  SQUARE: 'M 10 14 Q 50 7 90 14 L 90 64 C 90 88 72 104 50 104 C 28 104 10 88 10 64 Z',
  TRIANGLE: 'M 16 12 L 84 12 L 50 108 Z',
  WIDE_TRIANGLE: 'M 2 14 L 98 14 L 50 98 Z',
  ELLIPSE: 'M 50 22 A 48 36 0 1 0 50 94 A 48 36 0 1 0 50 22 Z',
  FLAG: 'M 20 16 C 44 6 68 26 94 16 L 94 78 C 68 88 44 68 20 78 Z',
};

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

export function extractTeamShield(source: any): TeamShieldStyle | null {
  if (!source) return null;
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

function safeColor(value: string | null | undefined, fallback: string): string {
  const trimmed = (value || '').trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(trimmed) ? trimmed : fallback;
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
  const rawShape = (shield.shapeType || 'SHIELD').toUpperCase();
  const shape: BadgeShape = VALID_SHIELD_SHAPES.has(rawShape)
    ? (rawShape as BadgeShape)
    : 'SHIELD';
  const rawPattern = (shield.patternType || 'PLAIN').toUpperCase();
  const pattern: PatternType = VALID_SHIELD_PATTERNS.has(rawPattern)
    ? (rawPattern as PatternType)
    : 'PLAIN';
  const rawBorder = (shield.borderStyle || 'DOUBLE').toUpperCase();
  const border: BorderStyle =
    rawBorder === 'SINGLE' || rawBorder === 'DOUBLE' || rawBorder === 'GLOW'
      ? rawBorder
      : 'DOUBLE';

  const c1 = safeColor(shield.primaryColor, SHIELD_DEFAULT_COLOR_1);
  const c2 = safeColor(shield.secondaryColor, SHIELD_DEFAULT_COLOR_2);
  const c3 = safeColor(shield.tertiaryColor, SHIELD_DEFAULT_COLOR_3);
  const c4 = safeColor(shield.quaternaryColor, SHIELD_DEFAULT_COLOR_4);
  const c5 = safeColor(shield.quinaryColor, SHIELD_DEFAULT_COLOR_5);
  const shapePath = SHIELD_SHAPE_PATHS[shape];
  const { cx, cy } = shape === 'FLAG' ? { cx: 57, cy: 47 } : { cx: 50, cy: 58 };
  const coreScale = border === 'SINGLE' ? 0.86 : 0.8;
  const frameTransform = `translate(${cx}, ${cy}) scale(0.89) translate(${-cx}, ${-cy})`;
  const coreTransform = `translate(${cx}, ${cy}) scale(${coreScale}) translate(${-cx}, ${-cy})`;
  const ringTransform = `translate(${cx}, ${cy}) scale(0.56) translate(${-cx}, ${-cy})`;
  const safeUid = escapeAttr(uid.replace(/[^a-zA-Z0-9_-]/g, ''));

  let patternSvg = '';
  switch (pattern) {
    case 'HALVES_V':
      patternSvg = `<rect x="50" y="0" width="50" height="120" fill="${c2}" />`;
      break;
    case 'HALVES_H':
      patternSvg = `<rect x="0" y="58" width="100" height="62" fill="${c2}" />`;
      break;
    case 'QUARTERS':
      patternSvg = `<rect x="50" y="0" width="50" height="58" fill="${c2}" /><rect x="0" y="58" width="50" height="62" fill="${c2}" />`;
      break;
    case 'STRIPES_V':
      patternSvg = `<rect x="15" y="0" width="14" height="120" fill="${c2}" /><rect x="43" y="0" width="14" height="120" fill="${c2}" /><rect x="71" y="0" width="14" height="120" fill="${c2}" />`;
      break;
    case 'STRIPES_H':
      patternSvg = `<rect x="0" y="23" width="100" height="14" fill="${c2}" /><rect x="0" y="51" width="100" height="14" fill="${c2}" /><rect x="0" y="79" width="100" height="14" fill="${c2}" />`;
      break;
    case 'SASH':
      patternSvg = `<polygon points="-12,102 92,-2 110,16 6,120" fill="${c2}" />`;
      break;
    case 'CENTER_BAND':
      patternSvg = `<rect x="36" y="0" width="28" height="120" fill="${c2}" />`;
      break;
    case 'CENTER_HOOP':
      patternSvg = `<rect x="0" y="45" width="100" height="26" fill="${c2}" />`;
      break;
    case 'RING':
      patternSvg = `<path d="${shapePath}" transform="${ringTransform}" fill="${c2}" stroke="${c4}" stroke-width="3" stroke-linejoin="round" />`;
      break;
    case 'CROSS':
      patternSvg = `<rect x="41" y="0" width="18" height="120" fill="${c2}" /><rect x="0" y="49" width="100" height="18" fill="${c2}" />`;
      break;
    case 'CHECKER': {
      const cells: string[] = [];
      for (let r = 0; r < 8; r++) {
        for (let col = 0; col < 7; col++) {
          if ((r + col) % 2 === 1) {
            cells.push(`<rect x="${col * 16 - 4}" y="${r * 16 - 4}" width="16" height="16" fill="${c2}" />`);
          }
        }
      }
      patternSvg = cells.join('');
      break;
    }
    default:
      break;
  }

  const rawCenter = (shield.centerElement || 'NONE').toUpperCase();
  const centerEl: CenterElement = VALID_SHIELD_CENTER_ELEMENTS.has(rawCenter)
    ? (rawCenter as CenterElement)
    : 'NONE';
  const cCenter = safeColor(shield.centerElementColor, centerEl === 'BALL' ? c4 : c5);
  const label = ((shield.centerText || '').trim() || (fallbackName || '').trim().charAt(0))
    .slice(0, 3)
    .toUpperCase();

  let centerSvg = '';
  if (centerEl === 'INITIAL' && label) {
    const fs = label.length <= 1 ? 30 : label.length === 2 ? 23 : 17;
    centerSvg = `<text x="50" y="59" font-family="'Segoe UI', Arial, sans-serif" font-size="${fs}" font-weight="900" text-anchor="middle" dominant-baseline="central" fill="${cCenter}" stroke="${c3}" stroke-width="1.4" paint-order="stroke fill">${escapeAttr(label)}</text>`;
  } else if (centerEl === 'BALL') {
    centerSvg = `<circle cx="50" cy="58" r="14" fill="${cCenter}" stroke="${c3}" stroke-width="2" />`;
  } else if (centerEl === 'MINI_SHIELD') {
    centerSvg = `<path d="M 36 44 Q 50 41 64 44 L 63 59 C 62 69 55 74 50 77 C 45 74 38 69 37 59 Z" fill="${cCenter}" stroke="${c3}" stroke-width="2" stroke-linejoin="round" />`;
  } else if (centerEl === 'STRIPES_BADGE') {
    centerSvg = `<circle cx="50" cy="58" r="15" fill="${c4}" stroke="${c3}" stroke-width="2" /><rect x="42" y="46" width="4" height="24" rx="1.5" fill="${cCenter}" /><rect x="48" y="44" width="4" height="28" rx="1.5" fill="${c1}" /><rect x="54" y="46" width="4" height="24" rx="1.5" fill="${cCenter}" />`;
  }

  return `<svg viewBox="-6 -26 112 146" width="${widthPx}" style="height:auto;display:block;" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs><clipPath id="${safeUid}-clip"><path d="${shapePath}" transform="${coreTransform}" /></clipPath></defs>
    <path d="${shapePath}" fill="${c3}" stroke="${c3}" stroke-width="2" stroke-linejoin="round" />
    ${border !== 'SINGLE' ? `<path d="${shapePath}" transform="${frameTransform}" fill="${c4}" stroke-linejoin="round" />` : ''}
    <g clip-path="url(#${safeUid}-clip)"><rect x="0" y="0" width="100" height="120" fill="${c1}" />${patternSvg}</g>
    ${centerSvg}
  </svg>`;
}
