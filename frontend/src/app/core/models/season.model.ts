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
}
