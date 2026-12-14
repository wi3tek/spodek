export interface Player {
  id?: string;
  alias: string;
  imageUrl?: string;
  leagueId?: string | null;
  userId?: string | null;
  verifiedAccount?: boolean;
  managedByUserId?: string | null;
  managedByAlias?: string | null;
  inheritedGuest?: boolean;
}

export interface MyPlayerLeagueBadge {
  leagueId: string;
  leagueName: string;
  matchesCount: number;
  currentElo: number;
  currentElo2v2?: number;
  currentElo1v1?: number;
  matchesInFormat2v2?: number;
  matchesInFormat1v1?: number;
  eloProvisional2v2?: boolean;
  eloProvisional1v1?: boolean;
}

export interface MyPlayer {
  id: string;
  alias: string;
  imageUrl?: string | null;
  matchesCount: number;
  wins: number;
  draws: number;
  losses: number;
  goals: number;
  assists: number;
  leagues: MyPlayerLeagueBadge[];
  currentElo2v2?: number;
  currentElo1v1?: number;
}

export interface MyPlayersOverview {
  maxAllowed: number;
  unlimited: boolean;
  canCreateMore: boolean;
  plan: string;
  maxManagedGuests: number;
  managedGuestsCount: number;
  inheritedGuestsCount: number;
  players: MyPlayer[];
}

export interface SelfPlayerUpsertRequest {
  alias: string;
  imageUrl?: string | null;
}
