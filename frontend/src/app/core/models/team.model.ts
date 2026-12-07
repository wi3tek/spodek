
export interface Team {
  id?: string;
  name: string;
  namePl?: string;
  nameEn?: string;
  alias: string;
  type?: number;
  country?: string | null;
  logoUrl?: string | null;
  overallRating: number;
  attackRating: number;
  midfieldRating: number;
  defenseRating: number;
  assetId: string | number;
  // Pola kolorów i stylu herbu (v1 + v2):
  primaryColor?: string;
  secondaryColor?: string;
  tertiaryColor?: string;
  quaternaryColor?: string;
  quinaryColor?: string;
  shapeType?: BadgeShape;
  patternType?: PatternType;
  topElement?: TopElement;
  centerElement?: CenterElement;
  topElementColor?: string;
  centerElementColor?: string;
  centerText?: string | null;
  borderStyle?: BorderStyle;
  shieldVersion?: number;
}

export const TEAM_TYPE_OPTIONS: { code: number; label: string; isNational: boolean }[] = [
  { code: 0, label: 'Klub męski', isNational: false },
  { code: 1, label: 'Reprezentacja męska', isNational: true },
  { code: 2, label: 'Klub kobiecy', isNational: false },
  { code: 3, label: 'Reprezentacja kobieca', isNational: true },
];

export type BadgeShape =
  | 'SHIELD'
  | 'OVAL_SHIELD'
  | 'CIRCLE'
  | 'DIAMOND'
  | 'BULGED_SHIELD'
  | 'CREST_WITH_RIBBON'
  | 'SCALLOPED_SHIELD'
  | 'PENTAGON'
  // Wsteczna kompatybilność (v1):
  | 'SQUARE'
  | 'TRIANGLE'
  | 'WIDE_TRIANGLE'
  | 'FLAG'
  | 'ELLIPSE';

export type PatternType =
  | 'PLAIN'
  | 'HALVES_V'
  | 'HALVES_H'
  | 'QUARTERS'
  | 'STRIPES_V'
  | 'STRIPES_H'
  | 'SASH'
  | 'CENTER_BAND'
  | 'CENTER_HOOP'
  | 'RING'
  | 'CROSS'
  | 'CHECKER';

export type TopElement = 'NONE' | 'STAR' | 'STAR_1' | 'STAR_2' | 'STAR_3' | 'CROWN';

export type CenterElement = 'NONE' | 'BALL' | 'INITIAL' | 'MINI_SHIELD' | 'STRIPES_BADGE';

export type BorderStyle = 'SINGLE' | 'DOUBLE' | 'GLOW';

export interface TeamShieldStyle {
  primaryColor?: string | null;
  secondaryColor?: string | null;
  tertiaryColor?: string | null;
  quaternaryColor?: string | null;
  quinaryColor?: string | null;
  shapeType?: BadgeShape | string | null;
  patternType?: PatternType | string | null;
  topElement?: TopElement | string | null;
  centerElement?: CenterElement | string | null;
  topElementColor?: string | null;
  centerElementColor?: string | null;
  centerText?: string | null;
  borderStyle?: BorderStyle | string | null;
  shieldVersion?: number | null;
}
