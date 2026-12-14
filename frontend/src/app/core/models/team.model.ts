
export interface Team {
  id?: string;
  name: string;
  namePl?: string;
  nameEn?: string;
  alias: string;
  type?: number;
  country?: string | null;
  countryPl?: string | null;
  countryEn?: string | null;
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

export type TeamCategoryFilter = 'ALL' | '0' | '1' | '2' | '3';

export const TEAM_NO_COUNTRY_FILTER = '__NO_COUNTRY__';

export interface TeamCountryPair {
  en: string;
  pl: string;
  aliases?: string[];
}

export interface TeamCountryFilterOption {
  key: string;
  label: string;
  count: number;
}

export const TEAM_COUNTRY_CATALOG: TeamCountryPair[] = [
  { en: 'England', pl: 'Anglia' },
  { en: 'Scotland', pl: 'Szkocja' },
  { en: 'Wales', pl: 'Walia' },
  { en: 'Northern Ireland', pl: 'Irlandia Północna' },
  { en: 'Republic of Ireland', pl: 'Irlandia', aliases: ['Ireland'] },
  { en: 'Poland', pl: 'Polska' },
  { en: 'Germany', pl: 'Niemcy' },
  { en: 'Spain', pl: 'Hiszpania' },
  { en: 'France', pl: 'Francja' },
  { en: 'Italy', pl: 'Włochy' },
  { en: 'Portugal', pl: 'Portugalia' },
  { en: 'Netherlands', pl: 'Holandia', aliases: ['Holland'] },
  { en: 'Belgium', pl: 'Belgia' },
  { en: 'Croatia', pl: 'Chorwacja' },
  { en: 'Switzerland', pl: 'Szwajcaria' },
  { en: 'Austria', pl: 'Austria' },
  { en: 'Denmark', pl: 'Dania' },
  { en: 'Sweden', pl: 'Szwecja' },
  { en: 'Norway', pl: 'Norwegia' },
  { en: 'Finland', pl: 'Finlandia' },
  { en: 'Iceland', pl: 'Islandia' },
  { en: 'Czechia', pl: 'Czechy', aliases: ['Czech Republic'] },
  { en: 'Slovakia', pl: 'Słowacja' },
  { en: 'Hungary', pl: 'Węgry' },
  { en: 'Romania', pl: 'Rumunia' },
  { en: 'Bulgaria', pl: 'Bułgaria' },
  { en: 'Greece', pl: 'Grecja' },
  { en: 'Turkey', pl: 'Turcja', aliases: ['Türkiye', 'Turkiye'] },
  { en: 'Ukraine', pl: 'Ukraina' },
  { en: 'Russia', pl: 'Rosja' },
  { en: 'Serbia', pl: 'Serbia' },
  { en: 'Slovenia', pl: 'Słowenia' },
  { en: 'Bosnia and Herzegovina', pl: 'Bośnia i Hercegowina', aliases: ['Bosnia & Herzegovina'] },
  { en: 'Montenegro', pl: 'Czarnogóra' },
  { en: 'North Macedonia', pl: 'Macedonia Północna' },
  { en: 'Albania', pl: 'Albania' },
  { en: 'Kosovo', pl: 'Kosowo' },
  { en: 'Lithuania', pl: 'Litwa' },
  { en: 'Latvia', pl: 'Łotwa' },
  { en: 'Estonia', pl: 'Estonia' },
  { en: 'Georgia', pl: 'Gruzja' },
  { en: 'Armenia', pl: 'Armenia' },
  { en: 'Azerbaijan', pl: 'Azerbejdżan' },
  { en: 'Kazakhstan', pl: 'Kazachstan' },
  { en: 'Cyprus', pl: 'Cypr' },
  { en: 'Israel', pl: 'Izrael' },
  { en: 'Luxembourg', pl: 'Luksemburg' },
  { en: 'Malta', pl: 'Malta' },
  { en: 'Moldova', pl: 'Mołdawia' },
  { en: 'Belarus', pl: 'Białoruś' },
  { en: 'Andorra', pl: 'Andora' },
  { en: 'Liechtenstein', pl: 'Liechtenstein' },
  { en: 'San Marino', pl: 'San Marino' },
  { en: 'Gibraltar', pl: 'Gibraltar' },
  { en: 'Faroe Islands', pl: 'Wyspy Owcze' },
  { en: 'Brazil', pl: 'Brazylia' },
  { en: 'Argentina', pl: 'Argentyna' },
  { en: 'Uruguay', pl: 'Urugwaj' },
  { en: 'Colombia', pl: 'Kolumbia' },
  { en: 'Chile', pl: 'Chile' },
  { en: 'Ecuador', pl: 'Ekwador' },
  { en: 'Peru', pl: 'Peru' },
  { en: 'Paraguay', pl: 'Paragwaj' },
  { en: 'Venezuela', pl: 'Wenezuela' },
  { en: 'Bolivia', pl: 'Boliwia' },
  { en: 'United States', pl: 'Stany Zjednoczone', aliases: ['USA'] },
  { en: 'Mexico', pl: 'Meksyk' },
  { en: 'Canada', pl: 'Kanada' },
  { en: 'Costa Rica', pl: 'Kostaryka' },
  { en: 'Jamaica', pl: 'Jamajka' },
  { en: 'Panama', pl: 'Panama' },
  { en: 'Honduras', pl: 'Honduras' },
  { en: 'El Salvador', pl: 'Salwador' },
  { en: 'Guatemala', pl: 'Gwatemala' },
  { en: 'Trinidad and Tobago', pl: 'Trynidad i Tobago' },
  { en: 'Cuba', pl: 'Kuba' },
  { en: 'Haiti', pl: 'Haiti' },
  { en: 'Curaçao', pl: 'Curaçao', aliases: ['Curacao'] },
  { en: 'Suriname', pl: 'Surinam' },
  { en: 'Morocco', pl: 'Maroko' },
  { en: 'Senegal', pl: 'Senegal' },
  { en: 'Nigeria', pl: 'Nigeria' },
  { en: 'Egypt', pl: 'Egipt' },
  { en: 'Algeria', pl: 'Algieria' },
  { en: 'Tunisia', pl: 'Tunezja' },
  { en: 'Cameroon', pl: 'Kamerun' },
  { en: "Côte d'Ivoire", pl: 'Wybrzeże Kości Słoniowej', aliases: ['Ivory Coast', "Cote d'Ivoire"] },
  { en: 'Ghana', pl: 'Ghana' },
  { en: 'Mali', pl: 'Mali' },
  { en: 'Burkina Faso', pl: 'Burkina Faso' },
  { en: 'DR Congo', pl: 'Demokratyczna Republika Konga', aliases: ['Congo DR'] },
  { en: 'Congo', pl: 'Kongo' },
  { en: 'Guinea', pl: 'Gwinea' },
  { en: 'South Africa', pl: 'Republika Południowej Afryki', aliases: ['RPA'] },
  { en: 'Zambia', pl: 'Zambia' },
  { en: 'Zimbabwe', pl: 'Zimbabwe' },
  { en: 'Angola', pl: 'Angola' },
  { en: 'Gabon', pl: 'Gabon' },
  { en: 'Togo', pl: 'Togo' },
  { en: 'Benin', pl: 'Benin' },
  { en: 'Cape Verde', pl: 'Republika Zielonego Przylądka', aliases: ['Cabo Verde'] },
  { en: 'Kenya', pl: 'Kenia' },
  { en: 'Uganda', pl: 'Uganda' },
  { en: 'Tanzania', pl: 'Tanzania' },
  { en: 'Libya', pl: 'Libia' },
  { en: 'Sudan', pl: 'Sudan' },
  { en: 'Mozambique', pl: 'Mozambik' },
  { en: 'Madagascar', pl: 'Madagaskar' },
  { en: 'Comoros', pl: 'Komory' },
  { en: 'Equatorial Guinea', pl: 'Gwinea Równikowa' },
  { en: 'Mauritius', pl: 'Mauritius' },
  { en: 'Namibia', pl: 'Namibia' },
  { en: 'Botswana', pl: 'Botswana' },
  { en: 'Ethiopia', pl: 'Etiopia' },
  { en: 'Mauritania', pl: 'Mauretania' },
  { en: 'Gambia', pl: 'Gambia' },
  { en: 'Sierra Leone', pl: 'Sierra Leone' },
  { en: 'Niger', pl: 'Niger' },
  { en: 'Guinea-Bissau', pl: 'Gwinea Bissau' },
  { en: 'Burundi', pl: 'Burundi' },
  { en: 'Rwanda', pl: 'Rwanda' },
  { en: 'Malawi', pl: 'Malawi' },
  { en: 'Japan', pl: 'Japonia' },
  { en: 'Korea Republic', pl: 'Korea Południowa', aliases: ['South Korea'] },
  { en: 'Korea DPR', pl: 'Korea Północna', aliases: ['North Korea'] },
  { en: 'Australia', pl: 'Australia' },
  { en: 'Iran', pl: 'Iran' },
  { en: 'Saudi Arabia', pl: 'Arabia Saudyjska' },
  { en: 'Qatar', pl: 'Katar' },
  { en: 'United Arab Emirates', pl: 'Zjednoczone Emiraty Arabskie', aliases: ['UAE'] },
  { en: 'Iraq', pl: 'Irak' },
  { en: 'Uzbekistan', pl: 'Uzbekistan' },
  { en: 'China PR', pl: 'Chiny', aliases: ['China'] },
  { en: 'Thailand', pl: 'Tajlandia' },
  { en: 'Vietnam', pl: 'Wietnam' },
  { en: 'India', pl: 'Indie' },
  { en: 'Indonesia', pl: 'Indonezja' },
  { en: 'Malaysia', pl: 'Malezja' },
  { en: 'Jordan', pl: 'Jordania' },
  { en: 'Oman', pl: 'Oman' },
  { en: 'Bahrain', pl: 'Bahrajn' },
  { en: 'Kuwait', pl: 'Kuwejt' },
  { en: 'Syria', pl: 'Syria' },
  { en: 'Palestine', pl: 'Palestyna' },
  { en: 'Lebanon', pl: 'Liban' },
  { en: 'Kyrgyzstan', pl: 'Kirgistan' },
  { en: 'Tajikistan', pl: 'Tadżykistan' },
  { en: 'Philippines', pl: 'Filipiny' },
  { en: 'Singapore', pl: 'Singapur' },
  { en: 'Hong Kong', pl: 'Hongkong' },
  { en: 'Chinese Taipei', pl: 'Chińskie Tajpej', aliases: ['Taiwan'] },
  { en: 'New Zealand', pl: 'Nowa Zelandia' },
  { en: 'Fiji', pl: 'Fidżi' },
  { en: 'Papua New Guinea', pl: 'Papua-Nowa Gwinea' },
];

function normalizeCountryLookup(value: string | null | undefined): string {
  return (value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function findTeamCountryPair(raw: string | null | undefined): TeamCountryPair | null {
  const needle = normalizeCountryLookup(raw);
  if (!needle) return null;
  for (const pair of TEAM_COUNTRY_CATALOG) {
    if (
      normalizeCountryLookup(pair.en) === needle ||
      normalizeCountryLookup(pair.pl) === needle ||
      (pair.aliases ?? []).some((a) => normalizeCountryLookup(a) === needle)
    ) {
      return pair;
    }
  }
  return null;
}

export function getTeamCountryLabel(team: Partial<Team> | null | undefined, lang: 'pl' | 'en'): string {
  if (!team) return '';
  if (lang === 'en') {
    return (team.countryEn || team.country || team.countryPl || '').trim();
  }
  return (team.countryPl || team.countryEn || team.country || '').trim();
}

export function getTeamCountryKey(team: Partial<Team> | null | undefined): string {
  if (!team) return '';
  const canonical = (team.countryEn || team.country || team.countryPl || '').trim();
  return canonical.toLowerCase();
}

export const NATIONAL_FLAG_ASSET_ID_BY_COUNTRY_EN: Record<string, number> = {
  albania: 1319,
  andorra: 1320,
  argentina: 1369,
  armenia: 1321,
  australia: 1415,
  austria: 1322,
  azerbaijan: 1323,
  belarus: 1324,
  belgium: 1325,
  brazil: 1370,
  bulgaria: 1327,
  cameroon: 1395,
  canada: 111455,
  chile: 111459,
  'china pr': 1413,
  colombia: 111109,
  'costa rica': 1383,
  croatia: 1328,
  cyprus: 1329,
  czechia: 1330,
  denmark: 1331,
  ecuador: 111465,
  egypt: 111130,
  england: 1318,
  estonia: 1332,
  'faroe islands': 1333,
  finland: 1334,
  france: 1335,
  georgia: 1336,
  germany: 1337,
  ghana: 111462,
  greece: 1338,
  hungary: 1886,
  iceland: 1341,
  india: 111466,
  iran: 111115,
  iraq: 9999991,
  israel: 1342,
  italy: 1343,
  jamaica: 111481,
  japan: 1411,
  latvia: 1344,
  liechtenstein: 1345,
  lithuania: 1346,
  luxembourg: 111110,
  malta: 1349,
  mexico: 1386,
  moldova: 1350,
  morocco: 111111,
  netherlands: 105035,
  'new zealand': 111473,
  nigeria: 1393,
  'northern ireland': 110081,
  norway: 1352,
  paraguay: 1375,
  peru: 111108,
  poland: 1353,
  portugal: 1354,
  qatar: 111527,
  'republic of ireland': 1355,
  romania: 1356,
  russia: 1357,
  'saudi arabia': 111114,
  scotland: 1359,
  senegal: 1667,
  serbia: 110082,
  slovakia: 1360,
  slovenia: 1361,
  spain: 1362,
  sweden: 1363,
  switzerland: 1364,
  tunisia: 1391,
  turkey: 1365,
  ukraine: 1366,
  'united states': 1387,
  uruguay: 1377,
  wales: 1367,
};

export function getNationalTeamFlagAssetId(
  team: (Partial<Team> & { teamName?: string }) | null | undefined,
): number | null {
  if (!team) return null;
  const type = team.type ?? 0;
  if (type !== 1 && type !== 3) {
    return null;
  }
  const directCandidates = [team.countryEn, team.country, team.countryPl];
  for (const raw of directCandidates) {
    if (!raw) continue;
    const direct = NATIONAL_FLAG_ASSET_ID_BY_COUNTRY_EN[normalizeCountryLookup(raw)];
    if (direct) return direct;
    const pair = findTeamCountryPair(raw);
    if (pair) {
      const mapped = NATIONAL_FLAG_ASSET_ID_BY_COUNTRY_EN[normalizeCountryLookup(pair.en)];
      if (mapped) return mapped;
    }
  }
  const nameCandidates = [team.nameEn, team.namePl, team.name, team.teamName];
  for (const rawName of nameCandidates) {
    if (!rawName) continue;
    const cleaned = rawName
      .trim()
      .replace(/^(?:reprezentacja|national team)\s+/i, '')
      .replace(/(?:\s+(?:women's|women|ladies|kobiet|k\.|k|w|x)|\s*[\(\[](?:w|k|women)[\)\]])$/i, '')
      .trim();
    const pair = findTeamCountryPair(cleaned);
    if (pair) {
      const mapped = NATIONAL_FLAG_ASSET_ID_BY_COUNTRY_EN[normalizeCountryLookup(pair.en)];
      if (mapped) return mapped;
    }
  }
  return null;
}

export function getTeamCategoryFilterOptions(
  lang: 'pl' | 'en',
): { value: TeamCategoryFilter; label: string }[] {
  if (lang === 'en') {
    return [
      { value: 'ALL', label: 'All' },
      { value: '0', label: "Men's clubs" },
      { value: '1', label: "Men's national" },
      { value: '2', label: "Women's clubs" },
      { value: '3', label: "Women's national" },
    ];
  }
  return [
    { value: 'ALL', label: 'Wszystkie' },
    { value: '0', label: 'Kluby męskie' },
    { value: '1', label: 'Reprezentacje męskie' },
    { value: '2', label: 'Kluby kobiece' },
    { value: '3', label: 'Reprezentacje kobiece' },
  ];
}

export function extractTeamCountryFilterOptions(
  teams: Array<Partial<Team> | null | undefined>,
  lang: 'pl' | 'en',
  categoryFilter: TeamCategoryFilter = 'ALL',
): { countries: TeamCountryFilterOption[]; noCountryCount: number } {
  const byKey = new Map<string, TeamCountryFilterOption>();
  let noCountryCount = 0;

  for (const t of teams) {
    if (!t) continue;
    if (categoryFilter !== 'ALL' && (t.type ?? 0) !== Number(categoryFilter)) {
      continue;
    }
    const key = getTeamCountryKey(t);
    if (!key) {
      noCountryCount++;
      continue;
    }
    const label = getTeamCountryLabel(t, lang) || key;
    const existing = byKey.get(key);
    if (existing) {
      existing.count++;
    } else {
      byKey.set(key, { key, label, count: 1 });
    }
  }

  const countries = Array.from(byKey.values()).sort((a, b) =>
    a.label.localeCompare(b.label, lang, { sensitivity: 'base' }),
  );
  return { countries, noCountryCount };
}

export function matchesTeamFilters(
  team: Partial<Team> | null | undefined,
  categoryFilter: TeamCategoryFilter,
  countryFilter: string,
): boolean {
  if (!team) return false;
  if (categoryFilter !== 'ALL' && (team.type ?? 0) !== Number(categoryFilter)) {
    return false;
  }
  if (!countryFilter || countryFilter === 'ALL') {
    return true;
  }
  const key = getTeamCountryKey(team);
  if (countryFilter === TEAM_NO_COUNTRY_FILTER) {
    return !key;
  }
  return key === countryFilter;
}

export function matchesTeamSearch(
  team: (Partial<Team> & { teamName?: string }) | null | undefined,
  normalizedQuery: string,
  leagueAlias?: string | null,
): boolean {
  if (!team) return false;
  if (!normalizedQuery) return true;
  const fields = [
    leagueAlias,
    team.teamName,
    team.name,
    team.namePl,
    team.nameEn,
    team.alias,
    team.country,
    team.countryPl,
    team.countryEn,
  ];
  return fields.some((v) => typeof v === 'string' && v.toLowerCase().includes(normalizedQuery));
}
