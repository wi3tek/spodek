export type LeagueMatchFormat = 'ONE_VS_ONE' | 'TWO_VS_TWO' | 'MIXED';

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
  matchFormat?: LeagueMatchFormat;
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
}

export interface LeagueCandidateUser {
  userId: string;
  name: string;
  avatarUrl?: string | null;
  friend: boolean;
  hasPlayer: boolean;
  playerId?: string | null;
  playerAlias?: string | null;
  alreadyInLeague: boolean;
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
