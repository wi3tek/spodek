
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
  // Nowe pola kolorów i stylu herbu:
  primaryColor?: string;
  secondaryColor?: string;
  tertiaryColor?: string;
  quaternaryColor?: string;
  quinaryColor?: string;
  shapeType?: BadgeShape;
  patternType?: PatternType;
}

export const TEAM_TYPE_OPTIONS: { code: number; label: string; isNational: boolean }[] = [
  { code: 0, label: 'Klub męski', isNational: false },
  { code: 1, label: 'Reprezentacja męska', isNational: true },
  { code: 2, label: 'Klub kobiecy', isNational: false },
  { code: 3, label: 'Reprezentacja kobieca', isNational: true },
];

export type BadgeShape =
  | 'SHIELD'
  | 'SQUARE'
  | 'CIRCLE'
  | 'TRIANGLE'
  | 'WIDE_TRIANGLE'
  | 'DIAMOND'
  | 'FLAG'
  | 'CREST_WITH_RIBBON'
  | 'OVAL_SHIELD'
  | 'ELLIPSE';
export type PatternType = 'PLAIN' | 'SASH' | 'STRIPES_V' | 'STRIPES_H' | 'CHECKER';
