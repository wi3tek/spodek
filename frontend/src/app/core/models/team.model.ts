export type TeamContinent =
  | 'EUROPE'
  | 'SOUTH_AMERICA'
  | 'NORTH_AMERICA'
  | 'AFRICA'
  | 'ASIA'
  | 'OCEANIA'
  | 'OTHER';

export type TeamContinentFilter = 'ALL' | TeamContinent;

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
  continent?: TeamContinent | null;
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

export const TEAM_CONTINENT_ORDER: readonly TeamContinent[] = [
  'EUROPE',
  'SOUTH_AMERICA',
  'NORTH_AMERICA',
  'AFRICA',
  'ASIA',
  'OCEANIA',
  'OTHER',
];

export const TEAM_CONTINENT_LABELS: Record<TeamContinent, { pl: string; en: string }> = {
  EUROPE: { pl: 'Europa', en: 'Europe' },
  SOUTH_AMERICA: { pl: 'Ameryka Południowa', en: 'South America' },
  NORTH_AMERICA: { pl: 'Ameryka Północna', en: 'North America' },
  AFRICA: { pl: 'Afryka', en: 'Africa' },
  ASIA: { pl: 'Azja', en: 'Asia' },
  OCEANIA: { pl: 'Oceania', en: 'Oceania' },
  OTHER: { pl: 'Inne', en: 'Other' },
};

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
  continent?: TeamContinent;
  aliases?: string[];
}

export interface TeamCountryFilterOption {
  key: string;
  label: string;
  count: number;
}

export interface TeamContinentFilterOption {
  value: TeamContinent;
  label: string;
  count: number;
}

export const TEAM_COUNTRY_CATALOG: TeamCountryPair[] = [
  // Europa (UEFA)
  { en: 'England', pl: 'Anglia', continent: 'EUROPE' },
  { en: 'Scotland', pl: 'Szkocja', continent: 'EUROPE' },
  { en: 'Wales', pl: 'Walia', continent: 'EUROPE' },
  { en: 'Northern Ireland', pl: 'Irlandia Północna', continent: 'EUROPE' },
  { en: 'Republic of Ireland', pl: 'Irlandia', continent: 'EUROPE', aliases: ['Ireland'] },
  { en: 'Poland', pl: 'Polska', continent: 'EUROPE' },
  { en: 'Germany', pl: 'Niemcy', continent: 'EUROPE' },
  { en: 'Spain', pl: 'Hiszpania', continent: 'EUROPE' },
  { en: 'France', pl: 'Francja', continent: 'EUROPE' },
  { en: 'Italy', pl: 'Włochy', continent: 'EUROPE' },
  { en: 'Portugal', pl: 'Portugalia', continent: 'EUROPE' },
  { en: 'Netherlands', pl: 'Holandia', continent: 'EUROPE', aliases: ['Holland'] },
  { en: 'Belgium', pl: 'Belgia', continent: 'EUROPE' },
  { en: 'Croatia', pl: 'Chorwacja', continent: 'EUROPE' },
  { en: 'Switzerland', pl: 'Szwajcaria', continent: 'EUROPE' },
  { en: 'Austria', pl: 'Austria', continent: 'EUROPE' },
  { en: 'Denmark', pl: 'Dania', continent: 'EUROPE' },
  { en: 'Sweden', pl: 'Szwecja', continent: 'EUROPE' },
  { en: 'Norway', pl: 'Norwegia', continent: 'EUROPE' },
  { en: 'Finland', pl: 'Finlandia', continent: 'EUROPE' },
  { en: 'Iceland', pl: 'Islandia', continent: 'EUROPE' },
  { en: 'Czechia', pl: 'Czechy', continent: 'EUROPE', aliases: ['Czech Republic'] },
  { en: 'Slovakia', pl: 'Słowacja', continent: 'EUROPE' },
  { en: 'Hungary', pl: 'Węgry', continent: 'EUROPE' },
  { en: 'Romania', pl: 'Rumunia', continent: 'EUROPE' },
  { en: 'Bulgaria', pl: 'Bułgaria', continent: 'EUROPE' },
  { en: 'Greece', pl: 'Grecja', continent: 'EUROPE' },
  { en: 'Turkey', pl: 'Turcja', continent: 'EUROPE', aliases: ['Türkiye', 'Turkiye'] },
  { en: 'Ukraine', pl: 'Ukraina', continent: 'EUROPE' },
  { en: 'Russia', pl: 'Rosja', continent: 'EUROPE' },
  { en: 'Serbia', pl: 'Serbia', continent: 'EUROPE' },
  { en: 'Slovenia', pl: 'Słowenia', continent: 'EUROPE' },
  { en: 'Bosnia and Herzegovina', pl: 'Bośnia i Hercegowina', continent: 'EUROPE', aliases: ['Bosnia & Herzegovina'] },
  { en: 'Montenegro', pl: 'Czarnogóra', continent: 'EUROPE' },
  { en: 'North Macedonia', pl: 'Macedonia Północna', continent: 'EUROPE' },
  { en: 'Albania', pl: 'Albania', continent: 'EUROPE' },
  { en: 'Kosovo', pl: 'Kosowo', continent: 'EUROPE' },
  { en: 'Lithuania', pl: 'Litwa', continent: 'EUROPE' },
  { en: 'Latvia', pl: 'Łotwa', continent: 'EUROPE' },
  { en: 'Estonia', pl: 'Estonia', continent: 'EUROPE' },
  { en: 'Georgia', pl: 'Gruzja', continent: 'EUROPE' },
  { en: 'Armenia', pl: 'Armenia', continent: 'EUROPE' },
  { en: 'Azerbaijan', pl: 'Azerbejdżan', continent: 'EUROPE' },
  { en: 'Kazakhstan', pl: 'Kazachstan', continent: 'EUROPE' },
  { en: 'Cyprus', pl: 'Cypr', continent: 'EUROPE' },
  { en: 'Israel', pl: 'Izrael', continent: 'EUROPE' },
  { en: 'Luxembourg', pl: 'Luksemburg', continent: 'EUROPE' },
  { en: 'Malta', pl: 'Malta', continent: 'EUROPE' },
  { en: 'Moldova', pl: 'Mołdawia', continent: 'EUROPE' },
  { en: 'Belarus', pl: 'Białoruś', continent: 'EUROPE' },
  { en: 'Andorra', pl: 'Andora', continent: 'EUROPE' },
  { en: 'Liechtenstein', pl: 'Liechtenstein', continent: 'EUROPE' },
  { en: 'San Marino', pl: 'San Marino', continent: 'EUROPE' },
  { en: 'Gibraltar', pl: 'Gibraltar', continent: 'EUROPE' },
  { en: 'Faroe Islands', pl: 'Wyspy Owcze', continent: 'EUROPE' },
  // Ameryka Południowa
  { en: 'Brazil', pl: 'Brazylia', continent: 'SOUTH_AMERICA' },
  { en: 'Argentina', pl: 'Argentyna', continent: 'SOUTH_AMERICA' },
  { en: 'Uruguay', pl: 'Urugwaj', continent: 'SOUTH_AMERICA' },
  { en: 'Colombia', pl: 'Kolumbia', continent: 'SOUTH_AMERICA' },
  { en: 'Chile', pl: 'Chile', continent: 'SOUTH_AMERICA' },
  { en: 'Ecuador', pl: 'Ekwador', continent: 'SOUTH_AMERICA' },
  { en: 'Peru', pl: 'Peru', continent: 'SOUTH_AMERICA' },
  { en: 'Paraguay', pl: 'Paragwaj', continent: 'SOUTH_AMERICA' },
  { en: 'Venezuela', pl: 'Wenezuela', continent: 'SOUTH_AMERICA' },
  { en: 'Bolivia', pl: 'Boliwia', continent: 'SOUTH_AMERICA' },
  { en: 'Suriname', pl: 'Surinam', continent: 'SOUTH_AMERICA' },
  // Ameryka Północna, Środkowa i Karaiby
  { en: 'United States', pl: 'Stany Zjednoczone', continent: 'NORTH_AMERICA', aliases: ['USA'] },
  { en: 'Mexico', pl: 'Meksyk', continent: 'NORTH_AMERICA' },
  { en: 'Canada', pl: 'Kanada', continent: 'NORTH_AMERICA' },
  { en: 'Costa Rica', pl: 'Kostaryka', continent: 'NORTH_AMERICA' },
  { en: 'Jamaica', pl: 'Jamajka', continent: 'NORTH_AMERICA' },
  { en: 'Panama', pl: 'Panama', continent: 'NORTH_AMERICA' },
  { en: 'Honduras', pl: 'Honduras', continent: 'NORTH_AMERICA' },
  { en: 'El Salvador', pl: 'Salwador', continent: 'NORTH_AMERICA' },
  { en: 'Guatemala', pl: 'Gwatemala', continent: 'NORTH_AMERICA' },
  { en: 'Trinidad and Tobago', pl: 'Trynidad i Tobago', continent: 'NORTH_AMERICA' },
  { en: 'Cuba', pl: 'Kuba', continent: 'NORTH_AMERICA' },
  { en: 'Haiti', pl: 'Haiti', continent: 'NORTH_AMERICA' },
  { en: 'Curaçao', pl: 'Curaçao', continent: 'NORTH_AMERICA', aliases: ['Curacao'] },
  { en: 'Dominican Republic', pl: 'Dominikana', continent: 'NORTH_AMERICA' },
  { en: 'Nicaragua', pl: 'Nikaragua', continent: 'NORTH_AMERICA' },
  { en: 'Puerto Rico', pl: 'Portoryko', continent: 'NORTH_AMERICA' },
  { en: 'Bermuda', pl: 'Bermudy', continent: 'NORTH_AMERICA' },
  // Afryka
  { en: 'Morocco', pl: 'Maroko', continent: 'AFRICA' },
  { en: 'Senegal', pl: 'Senegal', continent: 'AFRICA' },
  { en: 'Nigeria', pl: 'Nigeria', continent: 'AFRICA' },
  { en: 'Egypt', pl: 'Egipt', continent: 'AFRICA' },
  { en: 'Algeria', pl: 'Algieria', continent: 'AFRICA' },
  { en: 'Tunisia', pl: 'Tunezja', continent: 'AFRICA' },
  { en: 'Cameroon', pl: 'Kamerun', continent: 'AFRICA' },
  { en: "Côte d'Ivoire", pl: 'Wybrzeże Kości Słoniowej', continent: 'AFRICA', aliases: ['Ivory Coast', "Cote d'Ivoire"] },
  { en: 'Ghana', pl: 'Ghana', continent: 'AFRICA' },
  { en: 'Mali', pl: 'Mali', continent: 'AFRICA' },
  { en: 'Burkina Faso', pl: 'Burkina Faso', continent: 'AFRICA' },
  { en: 'DR Congo', pl: 'Demokratyczna Republika Konga', continent: 'AFRICA', aliases: ['Congo DR'] },
  { en: 'Congo', pl: 'Kongo', continent: 'AFRICA' },
  { en: 'Guinea', pl: 'Gwinea', continent: 'AFRICA' },
  { en: 'South Africa', pl: 'Republika Południowej Afryki', continent: 'AFRICA', aliases: ['RPA'] },
  { en: 'Zambia', pl: 'Zambia', continent: 'AFRICA' },
  { en: 'Zimbabwe', pl: 'Zimbabwe', continent: 'AFRICA' },
  { en: 'Angola', pl: 'Angola', continent: 'AFRICA' },
  { en: 'Gabon', pl: 'Gabon', continent: 'AFRICA' },
  { en: 'Togo', pl: 'Togo', continent: 'AFRICA' },
  { en: 'Benin', pl: 'Benin', continent: 'AFRICA' },
  { en: 'Cape Verde', pl: 'Republika Zielonego Przylądka', continent: 'AFRICA', aliases: ['Cabo Verde'] },
  { en: 'Kenya', pl: 'Kenia', continent: 'AFRICA' },
  { en: 'Uganda', pl: 'Uganda', continent: 'AFRICA' },
  { en: 'Tanzania', pl: 'Tanzania', continent: 'AFRICA' },
  { en: 'Libya', pl: 'Libia', continent: 'AFRICA' },
  { en: 'Sudan', pl: 'Sudan', continent: 'AFRICA' },
  { en: 'Mozambique', pl: 'Mozambik', continent: 'AFRICA' },
  { en: 'Madagascar', pl: 'Madagaskar', continent: 'AFRICA' },
  { en: 'Comoros', pl: 'Komory', continent: 'AFRICA' },
  { en: 'Equatorial Guinea', pl: 'Gwinea Równikowa', continent: 'AFRICA' },
  { en: 'Mauritius', pl: 'Mauritius', continent: 'AFRICA' },
  { en: 'Namibia', pl: 'Namibia', continent: 'AFRICA' },
  { en: 'Botswana', pl: 'Botswana', continent: 'AFRICA' },
  { en: 'Ethiopia', pl: 'Etiopia', continent: 'AFRICA' },
  { en: 'Mauritania', pl: 'Mauretania', continent: 'AFRICA' },
  { en: 'Gambia', pl: 'Gambia', continent: 'AFRICA' },
  { en: 'Sierra Leone', pl: 'Sierra Leone', continent: 'AFRICA' },
  { en: 'Niger', pl: 'Niger', continent: 'AFRICA' },
  { en: 'Guinea-Bissau', pl: 'Gwinea Bissau', continent: 'AFRICA' },
  { en: 'Burundi', pl: 'Burundi', continent: 'AFRICA' },
  { en: 'Rwanda', pl: 'Rwanda', continent: 'AFRICA' },
  { en: 'Malawi', pl: 'Malawi', continent: 'AFRICA' },
  { en: 'Central African Republic', pl: 'Republika Środkowoafrykańska', continent: 'AFRICA' },
  { en: 'Liberia', pl: 'Liberia', continent: 'AFRICA' },
  // Azja
  { en: 'Japan', pl: 'Japonia', continent: 'ASIA' },
  { en: 'Korea Republic', pl: 'Korea Południowa', continent: 'ASIA', aliases: ['South Korea'] },
  { en: 'Korea DPR', pl: 'Korea Północna', continent: 'ASIA', aliases: ['North Korea'] },
  { en: 'Iran', pl: 'Iran', continent: 'ASIA' },
  { en: 'Saudi Arabia', pl: 'Arabia Saudyjska', continent: 'ASIA' },
  { en: 'Qatar', pl: 'Katar', continent: 'ASIA' },
  { en: 'United Arab Emirates', pl: 'Zjednoczone Emiraty Arabskie', continent: 'ASIA', aliases: ['UAE'] },
  { en: 'Iraq', pl: 'Irak', continent: 'ASIA' },
  { en: 'Uzbekistan', pl: 'Uzbekistan', continent: 'ASIA' },
  { en: 'China PR', pl: 'Chiny', continent: 'ASIA', aliases: ['China'] },
  { en: 'Thailand', pl: 'Tajlandia', continent: 'ASIA' },
  { en: 'Vietnam', pl: 'Wietnam', continent: 'ASIA' },
  { en: 'India', pl: 'Indie', continent: 'ASIA' },
  { en: 'Indonesia', pl: 'Indonezja', continent: 'ASIA' },
  { en: 'Malaysia', pl: 'Malezja', continent: 'ASIA' },
  { en: 'Jordan', pl: 'Jordania', continent: 'ASIA' },
  { en: 'Oman', pl: 'Oman', continent: 'ASIA' },
  { en: 'Bahrain', pl: 'Bahrajn', continent: 'ASIA' },
  { en: 'Kuwait', pl: 'Kuwejt', continent: 'ASIA' },
  { en: 'Syria', pl: 'Syria', continent: 'ASIA' },
  { en: 'Palestine', pl: 'Palestyna', continent: 'ASIA' },
  { en: 'Lebanon', pl: 'Liban', continent: 'ASIA' },
  { en: 'Kyrgyzstan', pl: 'Kirgistan', continent: 'ASIA' },
  { en: 'Tajikistan', pl: 'Tadżykistan', continent: 'ASIA' },
  { en: 'Philippines', pl: 'Filipiny', continent: 'ASIA' },
  { en: 'Singapore', pl: 'Singapur', continent: 'ASIA' },
  { en: 'Hong Kong', pl: 'Hongkong', continent: 'ASIA' },
  { en: 'Chinese Taipei', pl: 'Chińskie Tajpej', continent: 'ASIA', aliases: ['Taiwan'] },
  { en: 'Turkmenistan', pl: 'Turkmenistan', continent: 'ASIA' },
  { en: 'Yemen', pl: 'Jemen', continent: 'ASIA' },
  // Oceania
  { en: 'Australia', pl: 'Australia', continent: 'OCEANIA' },
  { en: 'New Zealand', pl: 'Nowa Zelandia', continent: 'OCEANIA' },
  { en: 'Fiji', pl: 'Fidżi', continent: 'OCEANIA' },
  { en: 'Papua New Guinea', pl: 'Papua-Nowa Gwinea', continent: 'OCEANIA' },
  { en: 'New Caledonia', pl: 'Nowa Kaledonia', continent: 'OCEANIA' },
  { en: 'Tahiti', pl: 'Tahiti', continent: 'OCEANIA' },
  // Specjalne / inne
  { en: 'Other', pl: 'Inne', continent: 'OTHER', aliases: ['Others'] },
];

const VALID_CONTINENTS = new Set<string>(TEAM_CONTINENT_ORDER);

function normalizeCountryLookup(value: string | null | undefined): string {
  return (value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function isNationalCategoryFilter(categoryFilter: TeamCategoryFilter): boolean {
  return categoryFilter === '1' || categoryFilter === '3';
}

export function getTeamContinentLabel(
  continent: TeamContinent | string | null | undefined,
  lang: 'pl' | 'en',
): string {
  if (!continent) return '';
  const key = continent.trim().toUpperCase() as TeamContinent;
  const entry = TEAM_CONTINENT_LABELS[key];
  if (!entry) return '';
  return lang === 'en' ? entry.en : entry.pl;
}

export function getTeamContinentValue(team: Partial<Team> | null | undefined): TeamContinent | null {
  if (!team) return null;
  if (typeof team.continent === 'string') {
    const upper = team.continent.trim().toUpperCase();
    if (VALID_CONTINENTS.has(upper)) {
      return upper as TeamContinent;
    }
  }
  const fallbackPair = findTeamCountryPair(team.countryEn || team.country || team.countryPl);
  return fallbackPair?.continent ?? null;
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

export function extractTeamContinentFilterOptions(
  teams: Array<Partial<Team> | null | undefined>,
  lang: 'pl' | 'en',
  categoryFilter: TeamCategoryFilter = 'ALL',
): TeamContinentFilterOption[] {
  const counts = new Map<TeamContinent, number>();

  for (const t of teams) {
    if (!t) continue;
    if (categoryFilter !== 'ALL' && (t.type ?? 0) !== Number(categoryFilter)) {
      continue;
    }
    const continent = getTeamContinentValue(t);
    if (!continent) continue;
    counts.set(continent, (counts.get(continent) ?? 0) + 1);
  }

  return TEAM_CONTINENT_ORDER.filter((c) => (counts.get(c) ?? 0) > 0).map((c) => ({
    value: c,
    label: getTeamContinentLabel(c, lang),
    count: counts.get(c) ?? 0,
  }));
}

export function extractTeamCountryFilterOptions(
  teams: Array<Partial<Team> | null | undefined>,
  lang: 'pl' | 'en',
  categoryFilter: TeamCategoryFilter = 'ALL',
  continentFilter: TeamContinentFilter = 'ALL',
): { countries: TeamCountryFilterOption[]; noCountryCount: number } {
  const byKey = new Map<string, TeamCountryFilterOption>();
  let noCountryCount = 0;

  for (const t of teams) {
    if (!t) continue;
    if (categoryFilter !== 'ALL' && (t.type ?? 0) !== Number(categoryFilter)) {
      continue;
    }
    if (continentFilter && continentFilter !== 'ALL' && getTeamContinentValue(t) !== continentFilter) {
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
  continentFilter: TeamContinentFilter = 'ALL',
): boolean {
  if (!team) return false;
  if (categoryFilter !== 'ALL' && (team.type ?? 0) !== Number(categoryFilter)) {
    return false;
  }
  if (continentFilter && continentFilter !== 'ALL') {
    if (getTeamContinentValue(team) !== continentFilter) {
      return false;
    }
  }
  if (!countryFilter || countryFilter === 'ALL' || isNationalCategoryFilter(categoryFilter)) {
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
  ];
  return fields.some((v) => typeof v === 'string' && v.toLowerCase().includes(normalizedQuery));
}
