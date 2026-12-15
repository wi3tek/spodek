export type LeagueMatchFormat = 'ONE_VS_ONE' | 'TWO_VS_TWO';

export interface League {
  id?: string;
  name: string;
  country?: string;
  status: 'ACTIVE' | 'ARCHIVED';
  description?: string;
  logoUrl?: string;
  ownerId?: string;
  visibility?: 'PUBLIC' | 'PRIVATE';
  shareCode?: string;
  watched?: boolean;
  owner?: boolean;
  member?: boolean;
  editor?: boolean;
  canManage?: boolean;
  canDelete?: boolean;
  createdAt?: string;
  lastMatchAt?: string;
  sportType?: string;
  maxPlayersPerSide?: number;
  activeSeasonsCount?: number;
  totalSeasonsCount?: number;
  playerEloEnabled?: boolean;
  rosterCount?: number;
  maxLeagueRoster?: number;
  maxSeasonsPerLeague?: number;
  maxEditorsPerSeason?: number;
  maxMatchesPerDay?: number;
  todayMatchesCount?: number;
  hidden?: boolean;
  canLeave?: boolean;
}

export interface LeaguePlayerEntry {
  id: string;
  alias: string;
  imageUrl?: string;
  leagueId?: string | null;
  userId?: string | null;
  global: boolean;
  matchesCount: number;
  lastMatchAt?: string | null;
  friendshipStatus?: 'ACCEPTED' | 'PENDING_SENT' | 'PENDING_RECEIVED' | null;
  friendshipId?: string | null;
  canInviteFriend?: boolean;
  leagueAlias?: string | null;
  canEditLeagueAlias?: boolean;
  verifiedAccount?: boolean;
  managedByAlias?: string | null;
  inheritedGuest?: boolean;
  globalAlias?: string | null;
}

export interface MyLeagueAliasInfo {
  playerId: string;
  globalAlias: string;
  leagueAlias?: string | null;
  effectiveAlias: string;
}

export interface LeagueAddablePlayer {
  type: 'USER' | 'GUEST';
  playerId?: string | null;
  userId?: string | null;
  name: string;
  leagueAlias?: string | null;
  managedByAlias?: string | null;
  alreadyInLeague: boolean;
  nameConflictInLeague?: boolean;
}

export interface PagedResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface SharedLeaguePreview {
  id: string;
  name: string;
  description?: string;
  logoUrl?: string;
  visibility: 'PUBLIC' | 'PRIVATE';
  shareCode: string;
  lastMatchAt?: string | null;
}

export interface GlobalTableEntry {
  playerId: string;
  alias: string;
  imageUrl?: string | null;
  verifiedAccount: boolean;
  guest: boolean;
  managedByAlias?: string | null;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  individualGoals: number;
  assists: number;
  ownGoals: number;
  goalsScored: number;
  goalsLost: number;
  goalDifference: number;
  yellowCards: number;
  redCards: number;
  points: number;
  winRatio: number;
  currentElo: number;
  eloDifference: number;
  matchesInFormat?: number;
  eloProvisional?: boolean;
  matchesSinceIndividualStats?: number;
  matchesSinceOwnGoalsStats?: number;
}

export interface GlobalLeagueTableResponse {
  availableCompetitionTypes: ('SEASON' | 'CUP' | 'ALL')[];
  formatsByCompetitionType: Record<string, string[]>;
  livePlayerIds: string[];
  playerEloEnabled: boolean;
  tables: Record<string, GlobalTableEntry[]>;
}
