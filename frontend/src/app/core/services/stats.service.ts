import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { TeamShieldStyle } from '../models/team.model';

export type CompetitionTypeFilter = 'ALL' | 'SEASON' | 'CUP';
export type StatsMatchFormatFilter = 'ALL' | 'TWO_VS_TWO' | 'ONE_VS_ONE';
export type MatchFormatKey = 'TWO_VS_TWO' | 'ONE_VS_ONE';

export interface FunFactItem {
  label: string;
  value: string;
}

export interface FunFact {
  title: string;
  description: string;
  icon: string;
  items: FunFactItem[];
}

export interface PlayerForm {
  playerId: string;
  alias: string;
  lastMatches: string[];
  currentElo: number;
  maxElo: number;
  maxEloDate: string;
  minElo: number;
  minEloDate: string;
}

export interface Relation {
  opponentOrPartnerAlias: string;
  matches: number;
  wins: number;
  draws: number;
  losses: number;
  goalsScoredForTeam: number;
  goalsLostForTeam: number;
}

export interface EloPoint {
  date: string;
  elo: number;
}

export interface EloChartLine {
  alias: string;
  history: EloPoint[];
}

export interface LeaderboardEntry {
  alias: string;
  value: number;
}

export interface Leaderboards {
  topScorers: LeaderboardEntry[];
  topAssists: LeaderboardEntry[];
  yellowCards: LeaderboardEntry[];
  redCards: LeaderboardEntry[];
}

export interface FavoriteTeam {
  teamId?: string;
  teamName: string;
  assetId: number;
  logoUrl?: string | null;
  shield?: TeamShieldStyle | null;
  matches: number;
  wins: number;
  goalsScored: number;
  goalsConceded: number;
}

export interface PlayerRelations {
  playerId: string;
  alias: string;
  playedWith: Relation[];
  playedAgainst: Relation[];
  favoriteTeams: FavoriteTeam[];
}

export interface CompetitionTableEntry {
  rank: number;
  playerId: string;
  alias: string;
  imageUrl?: string | null;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  winPercentage: number;
}

export interface StreakMetric {
  current: number;
  best: number;
}

export interface PlayerFormatBreakdown {
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  teamGoalsScored: number;
  teamGoalsConceded: number;
  cleanSheets: number;
  winRatio: number;
  winPercentage: number;
  teamGoalsScoredPerMatch?: number | null;
  teamGoalsConcededPerMatch?: number | null;
  matchesSinceIndividualStats: number;
  matchesSinceOwnGoalsStats: number;
  goals: number;
  assists: number;
  ownGoals: number;
  yellowCards: number;
  redCards: number;
  hattricks: number;
  goalsPerMatch?: number | null;
  assistsPerMatch?: number | null;
  goalContribPerMatch?: number | null;
  ownGoalsPerMatch?: number | null;
  winStreak: StreakMetric;
  unbeatenStreak: StreakMetric;
  drawStreak: StreakMetric;
  lossStreak: StreakMetric;
  cleanSheetStreak: StreakMetric;
  scoringStreak: StreakMetric;
  braceStreak: StreakMetric;
}

export interface GlobalProfileStats {
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  goals: number;
  ownGoals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  hattricks: number;
  winStreak: StreakMetric;
  unbeatenStreak: StreakMetric;
  drawStreak: StreakMetric;
  lossStreak: StreakMetric;
  cleanSheetStreak: StreakMetric;
  scoringStreak: StreakMetric;
  braceStreak: StreakMetric;
  matchesSinceIndividualStats?: number;
  matchesSinceOwnGoalsStats?: number;
  teamGoalsScored?: number;
  teamGoalsConceded?: number;
  cleanSheets?: number;
  goalsPerMatch?: number | null;
  assistsPerMatch?: number | null;
  goalContribPerMatch?: number | null;
  ownGoalsPerMatch?: number | null;
  teamGoalsScoredPerMatch?: number | null;
  teamGoalsConcededPerMatch?: number | null;
  formatStats?: Record<string, PlayerFormatBreakdown>;
}

export interface PlayerProfileStatsResponse {
  playerId: string;
  leagueId: string;
  leagueName?: string | null;
  alias: string;
  imageUrl?: string | null;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  goals: number;
  ownGoals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  hattricks: number;
  currentElo: number;
  lastMatchAt?: string | null;
  lastWinAt?: string | null;
  lastDrawAt?: string | null;
  lastLossAt?: string | null;
  lastGoalAt?: string | null;
  lastAssistAt?: string | null;
  lastHattrickAt?: string | null;
  winStreak: StreakMetric;
  unbeatenStreak: StreakMetric;
  drawStreak: StreakMetric;
  lossStreak: StreakMetric;
  cleanSheetStreak: StreakMetric;
  scoringStreak: StreakMetric;
  braceStreak: StreakMetric;
  global?: GlobalProfileStats | null;
  currentElo2v2?: number;
  currentElo1v1?: number;
  matchesInFormat2v2?: number;
  matchesInFormat1v1?: number;
  eloProvisional2v2?: boolean;
  eloProvisional1v1?: boolean;
  matchesSinceIndividualStats?: number;
  matchesSinceOwnGoalsStats?: number;
  teamGoalsScored?: number;
  teamGoalsConceded?: number;
  cleanSheets?: number;
  goalsPerMatch?: number | null;
  assistsPerMatch?: number | null;
  goalContribPerMatch?: number | null;
  ownGoalsPerMatch?: number | null;
  teamGoalsScoredPerMatch?: number | null;
  teamGoalsConcededPerMatch?: number | null;
  formatStats?: Record<string, PlayerFormatBreakdown>;
}

export interface StatsResponse {
  forms: PlayerForm[];
  eloChart: EloChartLine[];
  relations: PlayerRelations[];
  funFacts: FunFact[];
  leaderboards: Leaderboards;
  table?: CompetitionTableEntry[];
}

export interface PlayerRecentMatch {
  matchId: string;
  leagueId: string;
  leagueName: string;
  seasonId: string;
  seasonName: string;
  createdAt: string;
  playerTeamName: string;
  opponentTeamName: string;
  scoredGoals: number;
  concededGoals: number;
  result: 'W' | 'D' | 'L';
  goals: number;
  assists: number;
  ownGoals: number;
  yellowCards: number;
  redCards: number;
  eloAfter?: number | null;
  eloDelta?: number | null;
  teammateAliases?: string[];
  opponentAliases?: string[];
  matchFormat?: MatchFormatKey | string;
}

export interface PlayerSeasonCareerStats {
  seasonId: string;
  seasonName: string;
  competitionType?: 'SEASON' | 'CUP' | string;
  status: string;
  startDate?: string | null;
  endDate?: string | null;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  goals: number;
  assists: number;
  ownGoals: number;
  yellowCards: number;
  redCards: number;
  winRatio: number;
  winPercentage: number;
  endElo: number;
  rank?: number | null;
  qualified: boolean;
  minMatchesRequired: number;
  matchFormat?: MatchFormatKey | string;
  matchesSinceIndividualStats?: number;
  matchesSinceOwnGoalsStats?: number;
  teamGoalsScored?: number;
  teamGoalsConceded?: number;
  cleanSheets?: number;
  goalsPerMatch?: number | null;
  assistsPerMatch?: number | null;
  goalContribPerMatch?: number | null;
  ownGoalsPerMatch?: number | null;
  teamGoalsScoredPerMatch?: number | null;
  teamGoalsConcededPerMatch?: number | null;
}

export interface PlayerLeagueCareerStats {
  leagueId: string;
  leagueName: string;
  currentElo: number;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  goals: number;
  assists: number;
  ownGoals: number;
  yellowCards: number;
  redCards: number;
  winRatio: number;
  winPercentage: number;
  seasonTitlesCount: number;
  cupTitlesCount: number;
  seasons: PlayerSeasonCareerStats[];
  currentElo2v2?: number;
  currentElo1v1?: number;
  matchesInFormat2v2?: number;
  matchesInFormat1v1?: number;
  eloProvisional2v2?: boolean;
  eloProvisional1v1?: boolean;
  matchesSinceIndividualStats?: number;
  matchesSinceOwnGoalsStats?: number;
  teamGoalsScored?: number;
  teamGoalsConceded?: number;
  cleanSheets?: number;
  goalsPerMatch?: number | null;
  assistsPerMatch?: number | null;
  goalContribPerMatch?: number | null;
  ownGoalsPerMatch?: number | null;
  teamGoalsScoredPerMatch?: number | null;
  teamGoalsConcededPerMatch?: number | null;
  formatStats?: Record<string, PlayerFormatBreakdown>;
}

export interface PlayerCareerTotals {
  leaguesCount: number;
  seasonsCount: number;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  goals: number;
  assists: number;
  ownGoals: number;
  yellowCards: number;
  redCards: number;
  winRatio: number;
  winPercentage: number;
  highestCurrentElo: number;
  seasonTitlesCount: number;
  cupTitlesCount: number;
  matchesSinceIndividualStats?: number;
  matchesSinceOwnGoalsStats?: number;
  teamGoalsScored?: number;
  teamGoalsConceded?: number;
  cleanSheets?: number;
  goalsPerMatch?: number | null;
  assistsPerMatch?: number | null;
  goalContribPerMatch?: number | null;
  ownGoalsPerMatch?: number | null;
  teamGoalsScoredPerMatch?: number | null;
  teamGoalsConcededPerMatch?: number | null;
}

export interface PlayerCareerStatsResponse {
  playerId: string;
  alias: string;
  imageUrl?: string | null;
  ownedByCurrentUser: boolean;
  lastMatchAt?: string | null;
  lastMatchLeagueName?: string | null;
  totals: PlayerCareerTotals;
  leagues: PlayerLeagueCareerStats[];
  recentMatches: PlayerRecentMatch[];
  funFacts: FunFact[];
  formatStats?: Record<string, PlayerFormatBreakdown>;
}

export type MilestoneCategory = 'MATCHES' | 'WINS' | 'GOALS' | 'ASSISTS';
export type DuoMilestoneCategory = 'MATCHES' | 'WINS' | 'TEAM_GOALS';
export type StreakType = 'WIN' | 'UNBEATEN' | 'SCORING';

export interface UpcomingMilestone {
  playerId: string;
  playerAlias: string;
  imageUrl?: string | null;
  category: MilestoneCategory;
  currentValue: number;
  nextThreshold: number;
  remaining: number;
  progressPercent: number;
}

export interface AchievedMilestone {
  playerId: string;
  playerAlias: string;
  imageUrl?: string | null;
  category: MilestoneCategory;
  threshold: number;
  achievedAt: string;
  matchId: string;
}

export interface UpcomingDuoMilestone {
  playerOneId: string;
  playerOneAlias: string;
  playerOneImageUrl?: string | null;
  playerTwoId: string;
  playerTwoAlias: string;
  playerTwoImageUrl?: string | null;
  category: DuoMilestoneCategory;
  currentValue: number;
  nextThreshold: number;
  remaining: number;
  progressPercent: number;
}

export interface AchievedDuoMilestone {
  playerOneId: string;
  playerOneAlias: string;
  playerOneImageUrl?: string | null;
  playerTwoId: string;
  playerTwoAlias: string;
  playerTwoImageUrl?: string | null;
  category: DuoMilestoneCategory;
  threshold: number;
  achievedAt: string;
  matchId: string;
}

export interface SeasonDebutant {
  playerId: string;
  playerAlias: string;
  imageUrl?: string | null;
  debutAt?: string | null;
  matchId?: string | null;
}

export interface SeasonComeback {
  playerId: string;
  playerAlias: string;
  imageUrl?: string | null;
  gapDays: number;
  previousMatchDate: string;
  returnDate: string;
  onCouchOnly: boolean;
}

export interface ActiveStreak {
  playerId: string;
  playerAlias: string;
  imageUrl?: string | null;
  type: StreakType;
  count: number;
  lastMatchAt?: string | null;
}

export interface LeagueAnniversary {
  playerId: string;
  playerAlias: string;
  imageUrl?: string | null;
  years: number;
  firstMatchDate: string;
  anniversaryDate: string;
  daysOffset: number;
  matchesPlayed: number;
}

export interface LeagueMilestonesResponse {
  upcoming: UpcomingMilestone[];
  achievedInSeason: AchievedMilestone[];
  activeStreaks: ActiveStreak[];
  anniversaries: LeagueAnniversary[];
  upcomingDuos?: UpcomingDuoMilestone[];
  achievedDuos?: AchievedDuoMilestone[];
  debutants?: SeasonDebutant[];
  comebacks?: SeasonComeback[];
  presentTodayPlayerIds?: string[];
  seasonPlayerIds: string[];
  seasonFinished?: boolean;
}

export interface MilestoneEvent {
  id: string;
  playerId: string;
  playerAlias: string;
  imageUrl?: string | null;
  category: MilestoneCategory | string;
  threshold: number;
  message: string;
  achievedAt: string;
}

export interface EloTimelineSeason {
  seasonId: string;
  name: string;
  competitionType: 'SEASON' | 'CUP' | string;
  status: string;
  firstMatchAt?: string | null;
}

export interface EloTimelinePoint {
  date: string;
  elo: number;
  eloBefore?: number | null;
  seasonId?: string | null;
  matchId?: string | null;
}

export interface EloTimelineLine {
  playerId: string;
  alias: string;
  imageUrl?: string | null;
  points: EloTimelinePoint[];
}

export interface EloTimelineResponse {
  leagueId: string;
  competitionType: string;
  matchFormat: string;
  seasons: EloTimelineSeason[];
  lines: EloTimelineLine[];
}

@Injectable({ providedIn: 'root' })
export class StatsService {
  private http = inject(HttpClient);

  getStats(
    leagueId: string,
    seasonId: string,
    isReadOnly: boolean,
    scope: string,
    seasonCode?: string | null,
    competitionType: CompetitionTypeFilter = 'ALL',
    matchFormat: StatsMatchFormatFilter = 'ALL',
  ): Observable<StatsResponse> {
    const encodedType = encodeURIComponent(competitionType);
    if (isReadOnly && seasonCode) {
      return this.http.get<StatsResponse>(
        `${environment.apiUrl}/public/live/stats/code/${encodeURIComponent(seasonCode)}?scope=${encodeURIComponent(scope)}&competitionType=${encodedType}`,
      );
    }
    const seasonParam = seasonId ? `seasonId=${encodeURIComponent(seasonId)}&` : '';
    const formatParam = matchFormat && matchFormat !== 'ALL' ? `&matchFormat=${encodeURIComponent(matchFormat)}` : '';
    return this.http.get<StatsResponse>(
      `${environment.apiUrl}/stats/${encodeURIComponent(leagueId)}?${seasonParam}scope=${encodeURIComponent(scope)}&competitionType=${encodedType}${formatParam}`,
    );
  }

  getPlayerProfileStats(leagueId: string, playerId: string): Observable<PlayerProfileStatsResponse> {
    return this.http.get<PlayerProfileStatsResponse>(
      `${environment.apiUrl}/stats/${encodeURIComponent(leagueId)}/players/${encodeURIComponent(playerId)}`,
    );
  }

  getPlayerCareerStats(playerId: string): Observable<PlayerCareerStatsResponse> {
    return this.http.get<PlayerCareerStatsResponse>(
      `${environment.apiUrl}/stats/player/${encodeURIComponent(playerId)}/career`,
    );
  }

  getLeagueMilestones(
    leagueId: string,
    seasonId?: string | null,
    isReadOnly = false,
    seasonCode?: string | null,
  ): Observable<LeagueMilestonesResponse> {
    if (isReadOnly && seasonCode) {
      return this.http.get<LeagueMilestonesResponse>(
        `${environment.apiUrl}/public/live/milestones/code/${encodeURIComponent(seasonCode)}`,
      );
    }
    const query = seasonId ? `?seasonId=${encodeURIComponent(seasonId)}` : '';
    return this.http.get<LeagueMilestonesResponse>(
      `${environment.apiUrl}/stats/league/${encodeURIComponent(leagueId)}/milestones${query}`,
    );
  }

  getEloTimeline(
    leagueId: string,
    competitionType: 'SEASON' | 'CUP' | 'ALL',
    matchFormat: string,
  ): Observable<EloTimelineResponse> {
    return this.http.get<EloTimelineResponse>(
      `${environment.apiUrl}/stats/${encodeURIComponent(leagueId)}/elo-timeline?competitionType=${encodeURIComponent(competitionType)}&matchFormat=${encodeURIComponent(matchFormat)}`,
    );
  }
}

export function calendarDaysSince(dateStr: string | null | undefined): number | null {
  if (!dateStr) return null;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return null;
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetStart = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()).getTime();
  return Math.max(0, Math.round((todayStart - targetStart) / 86_400_000));
}

export function formatDaysSince(
  dateStr: string | null | undefined,
  lang: string = 'pl',
): string | null {
  const days = calendarDaysSince(dateStr);
  if (days === null) return null;
  const isEn = lang === 'en';
  if (days === 0) return isEn ? 'Today' : 'Dziś';
  if (days === 1) return isEn ? 'Yesterday' : 'Wczoraj';
  return isEn ? `${days} days ago` : `${days} dni temu`;
}
