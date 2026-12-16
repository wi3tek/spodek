import { LeagueMatchFormat } from './league.model';

export type CompetitionType = 'SEASON' | 'CUP';
export type CupBracketMode = 'CLUB_TEAMS' | 'PARTICIPANTS';
export type CupPlayerFormat = 'ONE_VS_ONE' | 'TWO_VS_TWO' | 'PARTICIPANTS';
export type CupBracketPairingMethod = 'RANDOM' | 'CLASSIC' | 'MANUAL';
export type CupStageStructure = 'BRACKET_ONLY' | 'GROUPS_PLUS_BRACKET' | 'SWISS_PLUS_BRACKET';
export type CupGroupTieBreaker = 'UEFA_H2H_FIRST' | 'FIFA_GD_FIRST';
export type CupCrossGroupRankingMethod = 'UEFA_DROP_LAST' | 'PPG';
export type CupPlayerTableSortBy = 'ELO' | 'WIN_RATIO' | 'POINTS';
export type SeasonTableSortBy = 'WIN_RATIO' | 'POINTS' | 'ELO';
export type CupDrawStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';

export interface CupDrawEventDto {
  entryId: string;
  displayName: string;
  teamId?: string | null;
  potNumber?: number | null;
  targetType?: 'GROUP' | 'BRACKET_SLOT' | string | null;
  targetId?: string | null;
  targetLabel?: string | null;
  targetSide?: 'HOME' | 'AWAY' | string | null;
  ballNumber: number;
  totalBalls: number;
  drawnAt?: string | null;
}

export interface CupEntry {
  entryId: string;
  teamId?: string | null;
  displayName: string;
  playerIds: string[];
  playerImageUrls?: string[];
  seed?: number | null;
  groupOrder?: number | null;
  sourceRank?: number | null;
  sourceWinRatio?: number | null;
  sourcePoints?: number | null;
}

export interface CupGroupConfig {
  groupId: string;
  name: string;
  maxSize: number;
  entries: CupEntry[];
}

export interface CupBracketSlot {
  slotId: string;
  round: string;
  slotIndex: number;
  homeEntryId?: string | null;
  awayEntryId?: string | null;
  homeTeamId?: string | null;
  awayTeamId?: string | null;
  homeName?: string | null;
  awayName?: string | null;
  homePlayerIds?: string[];
  awayPlayerIds?: string[];
  homeBye: boolean;
  awayBye: boolean;
  walkover: boolean;
  walkoverReason?: CupWalkoverReason | string | null;
  walkoverNote?: string | null;
  winnerEntryId?: string | null;
  tieId?: string | null;
  nextSlotId?: string | null;
  nextSlotSide?: 'HOME' | 'AWAY' | string | null;
  playedSeq?: number | null;
}

export interface CupConfig {
  presetId?: string | null;
  bracketMode: CupBracketMode;
  matchFormat?: LeagueMatchFormat;
  playerFormat: CupPlayerFormat;
  stageStructure: CupStageStructure;
  bracketPairingMethod?: CupBracketPairingMethod;
  knockoutTargetSize: number;
  swissRounds?: number;
  thirdPlaceMatch: boolean;
  twoLeggedKnockout: boolean;
  singleMatchFinal: boolean;
  groupTieBreaker: CupGroupTieBreaker;
  crossGroupRankingMethod: CupCrossGroupRankingMethod;
  eloEnabled: boolean;
  playerTableEnabled: boolean;
  playerTableSortBy: CupPlayerTableSortBy;
  potCount?: number | null;
  potByEntryId?: Record<string, number | null> | null;
  drawStatus?: CupDrawStatus | string | null;
  drawnPots?: number[];
  drawnEntryIds?: string[];
  lastDrawEvent?: CupDrawEventDto | null;
  cupGroups: CupGroupConfig[];
  groupFixtures?: CupGroupFixtureDto[];
  cupBracketSlots: CupBracketSlot[];
  entries: CupEntry[];
}

export interface Season {
  id?: string;
  name: string;
  leagueId: string;
  image: string | null;
  minPlayerMatchAmount: number;
  uniqueTeams: boolean;
  status: 'ACTIVE' | 'FINISHED' | string;
  startDate: string;
  endDate: string;
  lastMatchAt?: string | null;
  leagueSeasonCount: number;
  liveCode?: string | null;
  editorUserIds?: string[];
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
  logoUrl?: string;
  matchmakingMode?: 'FAIR_MIX' | 'SEASON_RESET' | 'ROTATION_ONLY' | 'BALANCED_ELO' | string;
  competitionType?: CompetitionType | string;
  cupConfig?: CupConfig | null;
  hasPlayedMatches?: boolean;
  cupChampionName?: string | null;
  cupPlayerChampionId?: string | null;
  cupPlayerChampionAlias?: string | null;
  matchFormat?: LeagueMatchFormat;
  tableSortBy?: SeasonTableSortBy | string;
  participating?: boolean;
}

export interface CupStandingRow {
  entryId: string;
  teamId?: string | null;
  assetId?: number | null;
  logoUrl?: string | null;
  shield?: any | null;
  displayName: string;
  playerIds: string[];
  playerImageUrls?: string[];
  seed?: number | null;
  position: number;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  ppg: number;
  gdPerMatch: number;
  gfPerMatch: number;
  qualificationStatus: 'DIRECT' | 'CROSS_GROUP_QUALIFIED' | 'PLAYOFF' | 'ELIMINATED' | 'NONE' | string;
  swissZone?: 'DIRECT_KNOCKOUT' | 'PLAYOFF' | 'ELIMINATED' | null | string;
  qualified: boolean;
}

export interface CupGroupStandings {
  groupId: string;
  name: string;
  maxSize: number;
  actualSize: number;
  directQualifiersCount: number;
  standings: CupStandingRow[];
}

export interface CupCrossGroupRow {
  position: number;
  groupId: string;
  groupName: string;
  groupRank: number;
  entryId: string;
  teamId?: string | null;
  assetId?: number | null;
  logoUrl?: string | null;
  shield?: any | null;
  displayName: string;
  playerIds: string[];
  playerImageUrls?: string[];
  seed?: number | null;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  ppg: number;
  gdPerMatch: number;
  gfPerMatch: number;
  qualified: boolean;
  adjustedByDropLast: boolean;
  droppedOpponentNames: string[];
}

export interface CupCrossGroupRanking {
  targetRank: number | null;
  qualifyingSlots: number;
  method: CupCrossGroupRankingMethod | string;
  mixedGroupSizes: boolean;
  minGroupSize: number;
  entries: CupCrossGroupRow[];
}

export interface CupTiedEntryDto {
  entryId: string;
  groupId: string;
  groupName: string;
  teamId?: string | null;
  assetId?: number | null;
  logoUrl?: string | null;
  shield?: any | null;
  displayName: string;
  playerIds: string[];
  points: number;
  goalDifference: number;
  goalsFor: number;
  played: number;
  tieContext: string;
  tieContextLabel: string;
  fromPosition: number;
  toPosition: number;
  qualifyingCutoff: number;
}

export interface CupStandingsResponse {
  seasonId: string;
  stageStructure: CupStageStructure | string;
  knockoutTargetSize: number;
  groupTieBreaker: CupGroupTieBreaker | string;
  crossGroupRankingMethod: CupCrossGroupRankingMethod | string;
  swissDirectLimit: number;
  swissPlayoffLimit: number;
  hasExistingBracket: boolean;
  groups: CupGroupStandings[];
  crossGroupRanking?: CupCrossGroupRanking | null;
  swissStandings: CupStandingRow[];
  suggestedSlots: CupBracketSlot[];
  requiresTieResolution?: boolean;
  tiedEntries?: CupTiedEntryDto[];
  pendingTieBreakEntries?: CupTiedEntryDto[];
}

export interface GenerateCupBracketRequest {
  slots: CupBracketSlot[];
  overwriteExisting: boolean;
}

export interface ResolveCupTieRequest {
  entryIds: string[];
  overwriteExisting?: boolean;
}

export interface CupBracketMatchDto {
  matchId: string;
  legNumber?: number | null;
  finished: boolean;
  homeGoals: number;
  awayGoals: number;
  homeEntryId?: string | null;
  awayEntryId?: string | null;
  homeTeamId?: string | null;
  awayTeamId?: string | null;
  penaltyHomeGoals?: number | null;
  penaltyAwayGoals?: number | null;
  penaltyWinnerSide?: 'HOME' | 'AWAY' | string | null;
  createdAt?: string | null;
}

export type CupWalkoverReason = 'WALKOVER' | 'RESIGNATION' | 'DISQUALIFICATION';

export interface CupBracketSlotViewDto {
  slotId: string;
  round: string;
  slotIndex: number;
  tieId: string;
  nextSlotId?: string | null;
  nextSlotSide?: 'HOME' | 'AWAY' | string | null;
  twoLegged: boolean;
  homeEntryId?: string | null;
  awayEntryId?: string | null;
  homeTeamId?: string | null;
  awayTeamId?: string | null;
  homeAssetId?: number | null;
  awayAssetId?: number | null;
  homeLogoUrl?: string | null;
  awayLogoUrl?: string | null;
  homeShield?: any | null;
  awayShield?: any | null;
  homeName?: string | null;
  awayName?: string | null;
  homePlayerIds: string[];
  awayPlayerIds: string[];
  homePlayerImageUrls?: string[];
  awayPlayerImageUrls?: string[];
  homeBye: boolean;
  awayBye: boolean;
  walkover: boolean;
  walkoverReason?: CupWalkoverReason | string | null;
  walkoverNote?: string | null;
  winnerEntryId?: string | null;
  winnerSide?: 'HOME' | 'AWAY' | string | null;
  aggregateHomeGoals?: number | null;
  aggregateAwayGoals?: number | null;
  tieResolved: boolean;
  penaltiesRequired: boolean;
  playedSeq?: number | null;
  matches: CupBracketMatchDto[];
}

export interface CupBracketRoundDto {
  round: string;
  roundOrder: number;
  twoLegged: boolean;
  slots: CupBracketSlotViewDto[];
}

export interface CupBracketResponse {
  seasonId: string;
  stageStructure: CupStageStructure | string;
  bracketMode: CupBracketMode | string;
  twoLeggedKnockout: boolean;
  singleMatchFinal: boolean;
  thirdPlaceMatch: boolean;
  eloEnabled: boolean;
  hasBracket: boolean;
  championEntryId?: string | null;
  championName?: string | null;
  cupPlayerChampionId?: string | null;
  cupPlayerChampionAlias?: string | null;
  thirdPlaceEntryId?: string | null;
  thirdPlaceName?: string | null;
  rounds: CupBracketRoundDto[];
  requiresTieResolution?: boolean;
  tiedEntries?: CupTiedEntryDto[];
  pendingTieBreakEntries?: CupTiedEntryDto[];
}

export interface CupWalkoverRequest {
  winnerSide?: 'HOME' | 'AWAY' | string | null;
  winnerEntryId?: string | null;
  reason?: CupWalkoverReason | string | null;
  note?: string | null;
  clearExisting?: boolean;
}

export interface SwapCupBracketSlotsRequest {
  sourceSlotId: string;
  sourceSide: 'HOME' | 'AWAY';
  targetSlotId: string;
  targetSide: 'HOME' | 'AWAY';
}

export interface UpdateCupSlotPairingRequest {
  homeEntryId?: string | null;
  awayEntryId?: string | null;
  homeBye?: boolean;
  awayBye?: boolean;
}

export interface CupMatchLaunchContext {
  fixtureId?: string | null;
  stage?: string | null;
  groupId?: string | null;
  tieId?: string | null;
  legNumber?: 1 | 2 | null;
  twoLegged?: boolean;
  homeEntry?: CupScheduleEntryDto | null;
  awayEntry?: CupScheduleEntryDto | null;
  existingMatchId?: string | null;
  slot?: CupBracketSlotViewDto | null;
  cupStage?: string | null;
  cupGroupId?: string | null;
  cupTieId?: string | null;
}

export interface CupScheduleEntryDto {
  entryId: string;
  teamId?: string | null;
  assetId?: number | null;
  logoUrl?: string | null;
  shield?: any | null;
  displayName: string;
  playerIds: string[];
  playerImageUrls?: string[];
}

export interface CupGroupFixtureDto {
  fixtureId: string;
  order: number;
  groupId: string;
  groupName: string;
  matchday: number;
  homeEntryId?: string | null;
  awayEntryId?: string | null;
  homeEntry?: CupScheduleEntryDto | null;
  awayEntry?: CupScheduleEntryDto | null;
  status: 'SCHEDULED' | 'PLAYED' | 'WALKOVER' | string;
  matchId?: string | null;
  homeGoals?: number | null;
  awayGoals?: number | null;
  walkoverReason?: string | null;
  walkoverNote?: string | null;
  playedSeq?: number | null;
}

export interface CupBracketFixtureDto {
  fixtureKey: string;
  slotId: string;
  round: string;
  roundOrder: number;
  slotIndex: number;
  tieId?: string | null;
  legNumber?: number | null;
  twoLegged: boolean;
  projected: boolean;
  homeEntryId?: string | null;
  awayEntryId?: string | null;
  homeEntry?: CupScheduleEntryDto | null;
  awayEntry?: CupScheduleEntryDto | null;
  homeBye: boolean;
  awayBye: boolean;
  walkover: boolean;
  walkoverReason?: CupWalkoverReason | string | null;
  walkoverNote?: string | null;
  status: 'SCHEDULED' | 'PLAYED' | 'WALKOVER' | 'BYE' | 'PENDING' | string;
  matchId?: string | null;
  homeGoals?: number | null;
  awayGoals?: number | null;
  penaltyHomeGoals?: number | null;
  penaltyAwayGoals?: number | null;
  penaltyWinnerSide?: 'HOME' | 'AWAY' | string | null;
  playedSeq?: number | null;
}

export interface CupNextFixtureDto {
  phase: 'GROUPS' | 'KNOCKOUT' | string;
  fixtureId?: string | null;
  groupId?: string | null;
  groupName?: string | null;
  matchday?: number | null;
  stage: string;
  slotId?: string | null;
  tieId?: string | null;
  legNumber?: number | null;
  twoLegged: boolean;
  homeEntryId?: string | null;
  awayEntryId?: string | null;
  homeEntry?: CupScheduleEntryDto | null;
  awayEntry?: CupScheduleEntryDto | null;
}

export interface CupScheduleResponse {
  seasonId: string;
  stageStructure: CupStageStructure | string;
  bracketMode: CupBracketMode | string;
  phase: 'GROUPS' | 'KNOCKOUT' | string;
  projected: boolean;
  groupFixtures: CupGroupFixtureDto[];
  bracketFixtures: CupBracketFixtureDto[];
  nextFixture?: CupNextFixtureDto | null;
  requiresTieResolution: boolean;
  tiedEntries: CupTiedEntryDto[];
  pendingTieBreakEntries?: CupTiedEntryDto[];
}

const KNOCKOUT_STAGE_SET = new Set([
  'ROUND_OF_64',
  'PLAYOFF_32',
  'ROUND_OF_32',
  'PLAYOFF_16',
  'ROUND_OF_16',
  'PLAYOFF_8',
  'QUARTER_FINAL',
  'PLAYOFF_4',
  'SEMI_FINAL',
  'PLAYOFF_2',
  'THIRD_PLACE',
  'FINAL',
]);

export function isCupKnockoutStage(stage?: string | null): boolean {
  return !!stage && KNOCKOUT_STAGE_SET.has(stage.trim().toUpperCase());
}

export function formatCupStageLabel(
  stage: string | null | undefined,
  isPolish: boolean,
  options?: {
    groupName?: string | null;
    legNumber?: number | null;
    twoLegged?: boolean;
  },
): string {
  const s = (stage || '').trim().toUpperCase();
  if (!s) return '';
  if (s === 'GROUP_STAGE') {
    if (options?.groupName) return options.groupName;
    return isPolish ? 'Faza grupowa' : 'Group Stage';
  }
  if (s === 'SWISS') {
    return isPolish ? 'Faza ligowa' : 'League Phase';
  }

  let base: string;
  switch (s) {
    case 'ROUND_OF_64':
      base = isPolish ? '1/32 Finału' : 'Round of 64';
      break;
    case 'PLAYOFF_32':
      base = isPolish ? 'Baraż 1/32' : 'Play-off R64';
      break;
    case 'ROUND_OF_32':
      base = isPolish ? '1/16 Finału' : 'Round of 32';
      break;
    case 'PLAYOFF_16':
      base = isPolish ? 'Baraż 1/16' : 'Play-off R16';
      break;
    case 'ROUND_OF_16':
      base = isPolish ? '1/8 Finału' : 'Round of 16';
      break;
    case 'PLAYOFF_8':
      base = isPolish ? 'Baraż 1/8' : 'Play-off R8';
      break;
    case 'QUARTER_FINAL':
      base = isPolish ? '1/4 Finału' : 'Quarter-final';
      break;
    case 'PLAYOFF_4':
      base = isPolish ? 'Baraż 1/4' : 'Play-off QF';
      break;
    case 'SEMI_FINAL':
      base = isPolish ? '1/2 Finału' : 'Semi-final';
      break;
    case 'PLAYOFF_2':
      base = isPolish ? 'Baraż o finał' : 'Final Play-off';
      break;
    case 'THIRD_PLACE':
      base = isPolish ? 'Mecz o 3. miejsce' : '3rd Place Match';
      break;
    case 'FINAL':
      base = isPolish ? 'Finał' : 'Final';
      break;
    default:
      base = stage || '';
  }

  if (options?.legNumber === 2) {
    return `${base} • ${isPolish ? 'Rewanż' : '2nd Leg'}`;
  }
  if (options?.legNumber === 1 && options?.twoLegged) {
    return `${base} • ${isPolish ? '1. mecz' : '1st Leg'}`;
  }
  return base;
}

export interface CupDrawBallDto {
  entryId: string;
  teamId?: string | null;
  assetId?: number | null;
  logoUrl?: string | null;
  shield?: any | null;
  displayName: string;
  playerIds: string[];
  potNumber?: number | null;
  drawn: boolean;
  targetType?: 'GROUP' | 'BRACKET_SLOT' | string | null;
  targetId?: string | null;
  targetLabel?: string | null;
  targetSide?: 'HOME' | 'AWAY' | string | null;
}

export interface CupDrawPotDto {
  potNumber: number;
  drawn: boolean;
  current: boolean;
  totalCount: number;
  remainingCount: number;
  balls: CupDrawBallDto[];
}

export interface CupDrawGroupDto {
  groupId: string;
  name: string;
  maxSize: number;
  entries: CupDrawBallDto[];
}

export interface CupDrawSlotDto {
  slotId: string;
  round: string;
  slotIndex: number;
  home?: CupDrawBallDto | null;
  away?: CupDrawBallDto | null;
  homeBye: boolean;
  awayBye: boolean;
}

export interface CupDrawLastBallDto {
  entryId: string;
  teamId?: string | null;
  assetId?: number | null;
  logoUrl?: string | null;
  shield?: any | null;
  displayName: string;
  potNumber?: number | null;
  targetType?: 'GROUP' | 'BRACKET_SLOT' | string | null;
  targetId?: string | null;
  targetLabel?: string | null;
  targetSide?: 'HOME' | 'AWAY' | string | null;
  ballNumber: number;
  totalBalls: number;
  drawnAt?: string | null;
}

export interface CupDrawStateDto {
  seasonId: string;
  drawStatus: CupDrawStatus | string;
  stageStructure: CupStageStructure | string;
  bracketMode: CupBracketMode | string;
  potCount: number;
  drawnPots: number[];
  drawnEntryIds: string[];
  currentPotNumber?: number | null;
  totalBalls: number;
  drawnBalls: number;
  lastDrawnBall?: CupDrawLastBallDto | null;
  pots: CupDrawPotDto[];
  groups: CupDrawGroupDto[];
  bracketSlots: CupDrawSlotDto[];
}
