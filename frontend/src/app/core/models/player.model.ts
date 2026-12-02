export interface Player {
  id?: string;
  name: string;
  alias: string;
  imageUrl?: string;
  leagueId?: string | null;
  userId?: string | null;
}

export interface MyPlayerLeagueBadge {
  leagueId: string;
  leagueName: string;
  matchesCount: number;
  currentElo: number;
}

export interface MyPlayer {
  id: string;
  name: string;
  alias: string;
  imageUrl?: string | null;
  matchesCount: number;
  wins: number;
  draws: number;
  losses: number;
  goals: number;
  assists: number;
  canDelete: boolean;
  leagues: MyPlayerLeagueBadge[];
}

export interface MyPlayersOverview {
  maxAllowed: number;
  unlimited: boolean;
  canCreateMore: boolean;
  plan: string;
  players: MyPlayer[];
}

export interface SelfPlayerUpsertRequest {
  name: string;
  alias: string;
  imageUrl?: string | null;
}
